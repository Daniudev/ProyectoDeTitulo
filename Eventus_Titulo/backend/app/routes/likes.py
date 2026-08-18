"""
Endpoints de la API para Likes
Sistema completo de likes con toggle y estadísticas
"""
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.services.like_service import LikeService
from app.schemas.like import (
    LikeToggle, LikeResponse, LikeToggleResponse, 
    EventLikeCount, UserLikeStats
)
from app.routes.users import get_current_user

# Crear router
router = APIRouter(prefix="/api/likes", tags=["likes"])

@router.post("/toggle", response_model=LikeToggleResponse)
async def toggle_like(
    like_data: LikeToggle,
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Toggle like: dar o quitar like a un evento
    Si ya le dio like -> lo quita
    Si no le dio like -> lo da
    """
    action, total_likes, user_liked = LikeService.toggle_like(
        db, like_data.event_id, current_user.id
    )
    
    message_map = {
        "liked": "¡Like agregado exitosamente!",
        "unliked": "Like removido exitosamente"
    }
    
    return LikeToggleResponse(
        success=True,
        action=action,
        event_id=like_data.event_id,
        total_likes=total_likes,
        user_liked=user_liked,
        message=message_map[action]
    )

@router.get("/event/{event_id}", response_model=EventLikeCount)
async def get_event_likes(
    event_id: int,
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Obtener información de likes de un evento específico
    Incluye si el usuario actual le dio like
    """
    total_likes = LikeService.get_event_like_count(db, event_id)
    user_liked = LikeService.check_user_liked_event(db, event_id, current_user.id)
    
    return EventLikeCount(
        event_id=event_id,
        total_likes=total_likes,
        user_liked=user_liked
    )

@router.get("/event/{event_id}/users", response_model=List[LikeResponse])
async def get_event_like_users(
    event_id: int,
    skip: int = Query(0, ge=0, description="Número de likes a omitir"),
    limit: int = Query(20, ge=1, le=100, description="Número máximo de likes"),
    db: Session = Depends(get_db)
):
    """
    Obtener usuarios que dieron like a un evento específico
    """
    return LikeService.get_event_likes_with_users(db, event_id, skip, limit)

@router.get("/my/stats", response_model=UserLikeStats)
async def get_my_like_stats(
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Obtener mis estadísticas de likes
    """
    return LikeService.get_user_like_stats(db, current_user.id)

@router.get("/my/events", response_model=List[LikeResponse])
async def get_my_liked_events(
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Obtener eventos que me gustan
    """
    return LikeService.get_user_liked_events(db, current_user.id, skip, limit)

@router.get("/popular/events")
async def get_most_liked_events(
    limit: int = Query(10, ge=1, le=50, description="Número de eventos populares"),
    db: Session = Depends(get_db)
):
    """
    Obtener eventos más populares (con más likes)
    Endpoint público - no requiere autenticación
    """
    return LikeService.get_most_liked_events(db, limit)

@router.delete("/event/{event_id}")
async def remove_like_from_event(
    event_id: int,
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Remover like de un evento específico
    Alternativa al toggle cuando solo quieres quitar
    """
    LikeService.remove_like(db, event_id, current_user.id)
    return {"message": "Like removido exitosamente"}

@router.post("/seed")
async def seed_likes(
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Crear likes de ejemplo para testing
    """
    # Verificar que hay eventos disponibles
    from app.services.event_service import EventService
    from app.schemas.event import EventFilters
    
    filters = EventFilters(limit=100)
    events, _ = EventService.get_events_with_filters(db, filters)
    
    if not events:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Primero debes crear eventos con /api/events/seed"
        )
    
    # Dar like a algunos eventos aleatorios
    import random
    
    created_likes = []
    # Like a la mitad de los eventos disponibles
    events_to_like = random.sample(events, min(len(events) // 2 + 1, len(events)))
    
    for event in events_to_like:
        try:
            action, total_likes, user_liked = LikeService.toggle_like(
                db, event.id, current_user.id
            )
            if action == "liked":
                created_likes.append({
                    "event_id": event.id,
                    "event_name": event.name,
                    "action": action
                })
        except Exception:
            # Si ya le dio like, continúa
            continue
    
    return {
        "message": f"Se dieron {len(created_likes)} likes de ejemplo",
        "likes": created_likes
    }

# Endpoint adicional: verificar si user le dio like a evento (útil para frontend)
@router.get("/check/{event_id}")
async def check_user_liked_event(
    event_id: int,
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Verificar si el usuario actual le dio like a un evento específico
    Útil para mostrar el estado del botón de like en el frontend
    """
    user_liked = LikeService.check_user_liked_event(db, event_id, current_user.id)
    total_likes = LikeService.get_event_like_count(db, event_id)
    
    return {
        "event_id": event_id,
        "user_liked": user_liked,
        "total_likes": total_likes
    }