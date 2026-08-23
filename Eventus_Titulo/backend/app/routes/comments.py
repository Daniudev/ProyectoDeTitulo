"""
Endpoints de la API para Comentarios
Sistema completo de comentarios en eventos
"""
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.services.comment_service import CommentService
from app.schemas.comment import (
    CommentCreate, CommentUpdate, CommentResponse, 
    CommentResponseSimple, CommentFilters
)
from app.routes.users import get_current_user

# Crear router
router = APIRouter(prefix="/api/comments", tags=["comentarios"])

@router.post("/", response_model=CommentResponse, status_code=status.HTTP_201_CREATED)
async def create_comment(
    comment_data: CommentCreate,
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Crear nuevo comentario en un evento
    Requiere autenticación
    """
    return CommentService.create_comment(db, comment_data, current_user.id)

@router.get("/event/{event_id}", response_model=List[CommentResponse])
async def get_comments_by_event(
    event_id: int,
    skip: int = Query(0, ge=0, description="Número de comentarios a omitir"),
    limit: int = Query(10, ge=1, le=50, description="Número máximo de comentarios"),
    db: Session = Depends(get_db)
):
    """
    Obtener comentarios de un evento específico
    Incluye información del usuario que comentó
    """
    return CommentService.get_comments_by_event(db, event_id, skip, limit, include_user=True)

@router.get("/event/{event_id}/count")
async def get_comment_count(
    event_id: int,
    db: Session = Depends(get_db)
):
    """
    Obtener número total de comentarios de un evento
    """
    count = CommentService.get_comment_count_by_event(db, event_id)
    return {"event_id": event_id, "comment_count": count}

@router.get("/my/comments", response_model=List[CommentResponseSimple])
async def get_my_comments(
    skip: int = Query(0, ge=0),
    limit: int = Query(10, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Obtener mis comentarios
    """
    return CommentService.get_comments_by_user(db, current_user.id, skip, limit)

@router.get("/{comment_id}", response_model=CommentResponse)
async def get_comment(
    comment_id: int,
    db: Session = Depends(get_db)
):
    """
    Obtener comentario específico con todas las relaciones
    """
    comment = CommentService.get_comment_by_id(db, comment_id, include_relations=True)
    if not comment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Comentario no encontrado"
        )
    return comment

@router.put("/{comment_id}", response_model=CommentResponse)
async def update_comment(
    comment_id: int,
    comment_update: CommentUpdate,
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Actualizar comentario
    Solo el autor del comentario puede actualizarlo
    """
    return CommentService.update_comment(db, comment_id, comment_update, current_user.id)

@router.delete("/{comment_id}")
async def delete_comment(
    comment_id: int,
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Eliminar comentario
    Solo el autor del comentario puede eliminarlo
    """
    CommentService.delete_comment(db, comment_id, current_user.id)
    return {"message": "Comentario eliminado exitosamente"}
