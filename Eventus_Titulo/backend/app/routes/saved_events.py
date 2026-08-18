"""
Endpoints de la API para Eventos Guardados
Sistema completo de favoritos/eventos guardados
"""
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.services.saved_event_service import SavedEventService
from app.schemas.saved_event import (
    SaveEventToggle, SavedEventResponse, SaveEventToggleResponse,
    SavedEventStats, UserSavedCount
)
from app.routes.users import get_current_user

# Crear router
router = APIRouter(prefix="/api/saved", tags=["favoritos"])

@router.post("/toggle", response_model=SaveEventToggleResponse)
async def toggle_save_event(
    save_data: SaveEventToggle,
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Toggle evento guardado: agregar o quitar de favoritos
    Si ya está guardado -> lo quita
    Si no está guardado -> lo guarda
    """
    action, user_saved = SavedEventService.toggle_save_event(
        db, save_data.event_id, current_user.id
    )
    
    message_map = {
        "saved": "¡Evento agregado a favoritos exitosamente!",
        "unsaved": "Evento removido de favoritos"
    }
    
    return SaveEventToggleResponse(
        success=True,
        action=action,
        event_id=save_data.event_id,
        user_saved=user_saved,
        message=message_map[action]
    )

@router.get("/my/events", response_model=List[SavedEventResponse])
async def get_my_saved_events(
    skip: int = Query(0, ge=0, description="Número de eventos a omitir"),
    limit: int = Query(20, ge=1, le=100, description="Número máximo de eventos"),
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Obtener mis eventos guardados/favoritos
    Incluye detalles completos de cada evento
    """
    return SavedEventService.get_user_saved_events(
        db, current_user.id, skip, limit, include_event_details=True
    )

@router.get("/my/stats", response_model=SavedEventStats)
async def get_my_saved_stats(
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Obtener mis estadísticas de eventos guardados
    """
    return SavedEventService.get_user_saved_stats(db, current_user.id)

@router.get("/my/count", response_model=UserSavedCount)
async def get_my_saved_count(
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Obtener número total de eventos que tengo guardados
    """
    total_saved = SavedEventService.get_user_saved_count(db, current_user.id)
    return UserSavedCount(user_id=current_user.id, total_saved=total_saved)

@router.get("/my/by-category")
async def get_my_saved_by_category(
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Obtener mis eventos guardados agrupados por categoría
    Útil para organizar favoritos
    """
    return SavedEventService.get_saved_events_by_category(db, current_user.id)

@router.get("/event/{event_id}/count")
async def get_event_save_count(
    event_id: int,
    db: Session = Depends(get_db)
):
    """
    Obtener número de usuarios que guardaron un evento específico
    """
    count = SavedEventService.get_event_save_count(db, event_id)
    return {"event_id": event_id, "save_count": count}

@router.get("/check/{event_id}")
async def check_event_saved(
    event_id: int,
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Verificar si el usuario actual guardó un evento específico
    Útil para mostrar el estado del botón de favoritos en el frontend
    """
    user_saved = SavedEventService.check_user_saved_event(db, event_id, current_user.id)
    save_count = SavedEventService.get_event_save_count(db, event_id)
    
    return {
        "event_id": event_id,
        "user_saved": user_saved,
        "save_count": save_count
    }

@router.get("/popular/events")
async def get_most_saved_events(
    limit: int = Query(10, ge=1, le=50, description="Número de eventos más guardados"),
    db: Session = Depends(get_db)
):
    """
    Obtener eventos más guardados (más populares en favoritos)
    Endpoint público - no requiere autenticación
    """
    return SavedEventService.get_most_saved_events(db, limit)

@router.delete("/event/{event_id}")
async def remove_saved_event(
    event_id: int,
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Remover evento específico de favoritos
    Alternativa al toggle cuando solo quieres quitar
    """
    SavedEventService.remove_saved_event(db, event_id, current_user.id)
    return {"message": "Evento removido de favoritos exitosamente"}

@router.post("/seed")
async def seed_saved_events(
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Crear eventos guardados de ejemplo para testing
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
    
    # Guardar algunos eventos aleatorios
    import random
    
    created_saves = []
    # Guardar un tercio de los eventos disponibles
    events_to_save = random.sample(events, min(len(events) // 3 + 1, len(events)))
    
    for event in events_to_save:
        try:
            action, user_saved = SavedEventService.toggle_save_event(
                db, event.id, current_user.id
            )
            if action == "saved":
                created_saves.append({
                    "event_id": event.id,
                    "event_name": event.name,
                    "action": action
                })
        except Exception:
            # Si ya lo guardó, continúa
            continue
    
    return {
        "message": f"Se guardaron {len(created_saves)} eventos en favoritos",
        "saved_events": created_saves
    }

# Endpoint adicional: obtener eventos similares a los guardados
@router.get("/recommendations")
async def get_recommended_events(
    limit: int = Query(5, ge=1, le=20),
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Obtener recomendaciones basadas en eventos guardados
    Sugiere eventos de categorías similares a las que el usuario guarda
    """
    # Obtener categorías de eventos guardados
    saved_events = SavedEventService.get_user_saved_events(db, current_user.id, 0, 100, True)
    
    if not saved_events:
        return {"message": "Guarda algunos eventos para recibir recomendaciones", "recommendations": []}
    
    # Extraer categorías más frecuentes
    category_counts = {}
    for save in saved_events:
        if save.event and save.event.category:
            cat_id = save.event.category_id
            category_counts[cat_id] = category_counts.get(cat_id, 0) + 1
    
    # Buscar eventos de esas categorías que no haya guardado
    if category_counts:
        from app.services.event_service import EventService
        from app.schemas.event import EventFilters
        
        # Usar la categoría más frecuente
        most_common_category = max(category_counts.keys(), key=lambda k: category_counts[k])
        
        filters = EventFilters(category_id=most_common_category, limit=limit * 2)
        potential_events, _ = EventService.get_events_with_filters(db, filters)
        
        # Filtrar eventos ya guardados
        saved_event_ids = {save.event_id for save in saved_events}
        recommendations = [
            event for event in potential_events 
            if event.id not in saved_event_ids
        ][:limit]
        
        return {
            "message": f"Recomendaciones basadas en tus eventos guardados",
            "recommendations": recommendations
        }
    
    return {"message": "No hay suficientes datos para recomendaciones", "recommendations": []}