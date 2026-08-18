"""
Servicios CRUD para Eventos Guardados
Lógica de negocio para sistema de favoritos
"""
from sqlalchemy.orm import Session, joinedload
from sqlalchemy.exc import IntegrityError
from fastapi import HTTPException, status
from typing import List, Optional, Tuple

from app.models.saved_event import SavedEvent
from app.models.event import Event
from app.models.category import Category
from app.models.user import User

class SavedEventService:
    """
    Servicios para operaciones de eventos guardados
    """
    
    @staticmethod
    def toggle_save_event(db: Session, event_id: int, user_id: int) -> Tuple[str, bool]:
        """
        Toggle evento guardado: guardar o quitar de favoritos
        Retorna: (acción, user_saved)
        """
        # Verificar que el evento existe
        event = db.query(Event).filter(Event.id == event_id).first()
        if not event:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Evento no encontrado"
            )
        
        # Verificar si el usuario ya guardó el evento
        existing_save = db.query(SavedEvent).filter(
            SavedEvent.user_id == user_id,
            SavedEvent.event_id == event_id
        ).first()
        
        if existing_save:
            # Ya lo guardó -> quitar de favoritos
            db.delete(existing_save)
            action = "unsaved"
            user_saved = False
        else:
            # No lo guardó -> agregar a favoritos
            new_save = SavedEvent(
                user_id=user_id,
                event_id=event_id
            )
            db.add(new_save)
            action = "saved"
            user_saved = True
        
        db.commit()
        return action, user_saved
    
    @staticmethod
    def check_user_saved_event(db: Session, event_id: int, user_id: int) -> bool:
        """
        Verificar si un usuario guardó un evento
        """
        saved = db.query(SavedEvent).filter(
            SavedEvent.user_id == user_id,
            SavedEvent.event_id == event_id
        ).first()
        return saved is not None
    
    @staticmethod
    def get_user_saved_events(
        db: Session, 
        user_id: int, 
        skip: int = 0, 
        limit: int = 50,
        include_event_details: bool = True
    ) -> List[SavedEvent]:
        """
        Obtener eventos guardados por un usuario
        """
        query = db.query(SavedEvent).filter(SavedEvent.user_id == user_id)
        
        if include_event_details:
            query = query.options(
                joinedload(SavedEvent.event).joinedload(Event.category),
                joinedload(SavedEvent.event).joinedload(Event.organizer)
            )
        
        return query.order_by(SavedEvent.saved_at.desc()).offset(skip).limit(limit).all()
    
    @staticmethod
    def get_event_save_count(db: Session, event_id: int) -> int:
        """
        Contar cuántos usuarios guardaron un evento
        """
        return db.query(SavedEvent).filter(SavedEvent.event_id == event_id).count()
    
    @staticmethod
    def get_user_saved_count(db: Session, user_id: int) -> int:
        """
        Contar cuántos eventos guardó un usuario
        """
        return db.query(SavedEvent).filter(SavedEvent.user_id == user_id).count()
    
    @staticmethod
    def get_user_saved_stats(db: Session, user_id: int) -> dict:
        """
        Obtener estadísticas de eventos guardados por usuario
        """
        total_saved = SavedEventService.get_user_saved_count(db, user_id)
        
        # Eventos guardados recientemente (últimos 5)
        recent_saves = SavedEventService.get_user_saved_events(db, user_id, 0, 5, True)
        recent_events = []
        
        for save in recent_saves:
            if save.event:
                recent_events.append({
                    "event_id": save.event.id,
                    "event_name": save.event.name,
                    "saved_at": save.saved_at,
                    "event_date": save.event.date
                })
        
        return {
            "user_id": user_id,
            "total_saved_events": total_saved,
            "recent_saved_events": recent_events
        }
    
    @staticmethod
    def get_most_saved_events(db: Session, limit: int = 10) -> List[dict]:
        """
        Obtener eventos más guardados
        """
        from sqlalchemy import func, desc
        
        # Query para contar saves por evento
        subquery = db.query(
            SavedEvent.event_id,
            func.count(SavedEvent.id).label('save_count')
        ).group_by(SavedEvent.event_id).subquery()
        
        # Join con eventos para obtener información completa
        results = db.query(
            Event,
            subquery.c.save_count
        ).join(
            subquery, Event.id == subquery.c.event_id
        ).order_by(desc(subquery.c.save_count)).limit(limit).all()
        
        most_saved = []
        for event, save_count in results:
            most_saved.append({
                "event_id": event.id,
                "event_name": event.name,
                "total_saves": save_count,
                "event_date": event.date
            })
        
        return most_saved
    
    @staticmethod
    def remove_saved_event(db: Session, event_id: int, user_id: int) -> bool:
        """
        Remover evento de favoritos (alternativa a toggle)
        """
        saved = db.query(SavedEvent).filter(
            SavedEvent.user_id == user_id,
            SavedEvent.event_id == event_id
        ).first()
        
        if not saved:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Evento no está en favoritos"
            )
        
        db.delete(saved)
        db.commit()
        return True
    
    @staticmethod
    def get_saved_events_by_category(db: Session, user_id: int) -> dict:
        """
        Obtener eventos guardados agrupados por categoría
        """
        saved_events = SavedEventService.get_user_saved_events(db, user_id, 0, 1000, True)
        
        by_category = {}
        for save in saved_events:
            if save.event and save.event.category:
                category_name = save.event.category.name
                if category_name not in by_category:
                    by_category[category_name] = []
                by_category[category_name].append({
                    "event_id": save.event.id,
                    "event_name": save.event.name,
                    "saved_at": save.saved_at
                })
        
        return by_category