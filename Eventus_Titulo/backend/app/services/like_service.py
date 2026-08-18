"""
Servicios CRUD para Likes
Lógica de negocio para sistema de likes con toggle
"""
from sqlalchemy.orm import Session, joinedload
from sqlalchemy.exc import IntegrityError
from fastapi import HTTPException, status
from typing import List, Optional, Tuple

from app.models.like import EventLike
from app.models.event import Event
from app.models.user import User

class LikeService:
    """
    Servicios para operaciones de likes
    """
    
    @staticmethod
    def toggle_like(db: Session, event_id: int, user_id: int) -> Tuple[str, int, bool]:
        """
        Toggle like: dar o quitar like
        Retorna: (acción, total_likes, user_liked)
        """
        # Verificar que el evento existe
        event = db.query(Event).filter(Event.id == event_id).first()
        if not event:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Evento no encontrado"
            )
        
        # Verificar si el usuario ya le dio like
        existing_like = db.query(EventLike).filter(
            EventLike.user_id == user_id,
            EventLike.event_id == event_id
        ).first()
        
        if existing_like:
            # Ya le dio like -> quitar like
            db.delete(existing_like)
            action = "unliked"
            user_liked = False
        else:
            # No le dio like -> dar like
            new_like = EventLike(
                user_id=user_id,
                event_id=event_id
            )
            db.add(new_like)
            action = "liked"
            user_liked = True
        
        db.commit()
        
        # Contar total de likes del evento
        total_likes = LikeService.get_event_like_count(db, event_id)
        
        return action, total_likes, user_liked
    
    @staticmethod
    def get_event_like_count(db: Session, event_id: int) -> int:
        """
        Contar total de likes de un evento
        """
        return db.query(EventLike).filter(EventLike.event_id == event_id).count()
    
    @staticmethod
    def check_user_liked_event(db: Session, event_id: int, user_id: int) -> bool:
        """
        Verificar si un usuario le dio like a un evento
        """
        like = db.query(EventLike).filter(
            EventLike.user_id == user_id,
            EventLike.event_id == event_id
        ).first()
        return like is not None
    
    @staticmethod
    def get_event_likes_with_users(
        db: Session, 
        event_id: int, 
        skip: int = 0, 
        limit: int = 50
    ) -> List[EventLike]:
        """
        Obtener likes de un evento con información de usuarios
        """
        return db.query(EventLike).filter(
            EventLike.event_id == event_id
        ).options(
            joinedload(EventLike.user)
        ).order_by(EventLike.created_at.desc()).offset(skip).limit(limit).all()
    
    @staticmethod
    def get_user_liked_events(
        db: Session, 
        user_id: int, 
        skip: int = 0, 
        limit: int = 50
    ) -> List[EventLike]:
        """
        Obtener eventos que le gustan a un usuario
        """
        return db.query(EventLike).filter(
            EventLike.user_id == user_id
        ).options(
            joinedload(EventLike.event)
        ).order_by(EventLike.created_at.desc()).offset(skip).limit(limit).all()
    
    @staticmethod
    def get_user_like_stats(db: Session, user_id: int) -> dict:
        """
        Obtener estadísticas de likes de un usuario
        """
        total_likes_given = db.query(EventLike).filter(EventLike.user_id == user_id).count()
        
        # Eventos recientes que le gustaron (últimos 5)
        recent_likes = LikeService.get_user_liked_events(db, user_id, 0, 5)
        recent_events = []
        for like in recent_likes:
            if like.event:
                recent_events.append({
                    "event_id": like.event.id,
                    "event_name": like.event.name,
                    "liked_at": like.created_at
                })
        
        return {
            "user_id": user_id,
            "total_likes_given": total_likes_given,
            "recent_liked_events": recent_events
        }
    
    @staticmethod
    def get_most_liked_events(db: Session, limit: int = 10) -> List[dict]:
        """
        Obtener eventos con más likes
        """
        from sqlalchemy import func, desc
        
        # Query para contar likes por evento
        subquery = db.query(
            EventLike.event_id,
            func.count(EventLike.id).label('like_count')
        ).group_by(EventLike.event_id).subquery()
        
        # Join con eventos para obtener información completa
        results = db.query(
            Event,
            subquery.c.like_count
        ).join(
            subquery, Event.id == subquery.c.event_id
        ).order_by(desc(subquery.c.like_count)).limit(limit).all()
        
        most_liked = []
        for event, like_count in results:
            most_liked.append({
                "event_id": event.id,
                "event_name": event.name,
                "like_count": like_count,
                "event_date": event.date
            })
        
        return most_liked
    
    @staticmethod
    def remove_like(db: Session, event_id: int, user_id: int) -> bool:
        """
        Remover like específico (alternativa a toggle)
        """
        like = db.query(EventLike).filter(
            EventLike.user_id == user_id,
            EventLike.event_id == event_id
        ).first()
        
        if not like:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Like no encontrado"
            )
        
        db.delete(like)
        db.commit()
        return True