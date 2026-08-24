"""
Servicios CRUD para Eventos
Lógica de negocio compleja: búsquedas, filtros, geolocalización
"""
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import and_, or_, desc, asc
from fastapi import HTTPException, status
from typing import List, Optional, Tuple

from app.core.time import utcnow
from app.models.event import Event
from app.models.category import Category
from app.models.user import User
from app.schemas.event import EventCreate, EventUpdate, EventFilters

class EventService:
    """
    Servicios para operaciones CRUD de eventos
    """
    
    @staticmethod
    def create_event(db: Session, event_data: EventCreate, organizer_id: int) -> Event:
        """
        Crear nuevo evento
        """
        # La categoría es obligatoria, así que la comprobación ya no es condicional
        category = db.query(Category).filter(Category.id == event_data.category_id).first()
        if not category:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Categoría no encontrada"
            )
        
        # Crear el evento
        db_event = Event(
            name=event_data.name,
            description=event_data.description,
            date=event_data.date,
            location=event_data.location,
            latitude=event_data.latitude,
            longitude=event_data.longitude,
            max_attendees=event_data.max_attendees,
            category_id=event_data.category_id,
            image_url=event_data.image_url,
            organizer_id=organizer_id
        )
        
        db.add(db_event)
        db.commit()
        db.refresh(db_event)
        return db_event
    
    @staticmethod
    def _consulta_base(db: Session, incluir_borrados: bool = False):
        """
        Consulta base de eventos, y el único sitio donde se decide qué es visible.

        Existe para que el filtro de borrado suave no se pueda olvidar: cualquier
        consulta nueva que salga de aquí ya lo trae. Un `db.query(Event)` suelto
        en este archivo es un error — devolvería eventos dados de baja.
        """
        consulta = db.query(Event)
        if not incluir_borrados:
            consulta = consulta.filter(Event.deleted_at.is_(None))
        return consulta

    @staticmethod
    def get_event_by_id(
        db: Session,
        event_id: int,
        include_relations: bool = True,
        incluir_borrados: bool = False,
    ) -> Optional[Event]:
        """
        Obtener evento por ID con opción de incluir relaciones.

        `incluir_borrados` es para el análisis histórico y el pipeline de ML, que
        sí necesitan ver los eventos dados de baja. La API nunca lo activa.
        """
        query = EventService._consulta_base(db, incluir_borrados)
        if include_relations:
            query = query.options(
                joinedload(Event.category),
                joinedload(Event.organizer)
            )
        return query.filter(Event.id == event_id).first()
    
    @staticmethod
    def get_events_with_filters(
        db: Session, 
        filters: EventFilters,
        include_relations: bool = False
    ) -> Tuple[List[Event], int]:
        """
        Obtener eventos con filtros y búsqueda
        Retorna: (eventos, total_count)
        """
        query = EventService._consulta_base(db)
        
        # Incluir relaciones si se solicita
        if include_relations:
            query = query.options(
                joinedload(Event.category),
                joinedload(Event.organizer)
            )
        
        # Filtros de búsqueda
        conditions = []
        
        # Búsqueda por texto en nombre, descripción o ubicación
        if filters.search:
            search_term = f"%{filters.search}%"
            conditions.append(
                or_(
                    Event.name.ilike(search_term),
                    Event.description.ilike(search_term),
                    Event.location.ilike(search_term)
                )
            )
        
        # Filtro por categoría
        if filters.category_id:
            conditions.append(Event.category_id == filters.category_id)
        
        # Filtro por ubicación
        if filters.location:
            location_term = f"%{filters.location}%"
            conditions.append(Event.location.ilike(location_term))
        
        # Filtro por rango de fechas
        if filters.date_from:
            conditions.append(Event.date >= filters.date_from)
        
        if filters.date_to:
            conditions.append(Event.date <= filters.date_to)
        
        # Filtro por organizador
        if filters.organizer_id:
            conditions.append(Event.organizer_id == filters.organizer_id)
        
        # Aplicar condiciones
        if conditions:
            query = query.filter(and_(*conditions))
        
        # Contar total (antes de paginación)
        total_count = query.count()
        
        # Ordenar por fecha (más recientes primero)
        query = query.order_by(desc(Event.date))
        
        # Paginación
        events = query.offset(filters.skip).limit(filters.limit).all()
        
        return events, total_count
    
    @staticmethod
    def get_upcoming_events(db: Session, limit: int = 10) -> List[Event]:
        """
        Obtener próximos eventos (no pasados)
        """
        return EventService._consulta_base(db).filter(
            Event.date > utcnow()
        ).order_by(asc(Event.date)).limit(limit).all()
    
    @staticmethod
    def get_events_by_organizer(
        db: Session, 
        organizer_id: int, 
        skip: int = 0, 
        limit: int = 100
    ) -> List[Event]:
        """
        Obtener eventos de un organizador específico
        """
        return EventService._consulta_base(db).filter(
            Event.organizer_id == organizer_id
        ).order_by(desc(Event.created_at)).offset(skip).limit(limit).all()
    
    @staticmethod
    def update_event(
        db: Session, 
        event_id: int, 
        event_update: EventUpdate, 
        current_user_id: int
    ) -> Event:
        """
        Actualizar evento (solo el organizador puede actualizar)
        """
        event = EventService.get_event_by_id(db, event_id, include_relations=False)
        if not event:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Evento no encontrado"
            )
        
        # Verificar que el usuario es el organizador
        if event.organizer_id != current_user_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Solo el organizador puede actualizar este evento"
            )
        
        # Verificar categoría si se actualiza
        if event_update.category_id:
            category = db.query(Category).filter(Category.id == event_update.category_id).first()
            if not category:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Categoría no encontrada"
                )
        
        # Actualizar campos
        update_data = event_update.dict(exclude_unset=True)
        for field, value in update_data.items():
            setattr(event, field, value)
        
        db.commit()
        db.refresh(event)
        return event
    
    @staticmethod
    def delete_event(db: Session, event_id: int, current_user_id: int) -> bool:
        """
        Eliminar evento (solo el organizador puede eliminar)
        """
        event = EventService.get_event_by_id(db, event_id, include_relations=False)
        if not event:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Evento no encontrado"
            )
        
        # Verificar que el usuario es el organizador
        if event.organizer_id != current_user_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Solo el organizador puede eliminar este evento"
            )
        
        # Baja lógica, no borrado. Antes esto hacía `db.delete(event)`, que
        # devolvía un 500 en cuanto el evento tenía un solo me gusta, comentario
        # o guardado: SQLAlchemy intentaba poner `event_id = NULL` en las filas
        # hijas y esa columna es obligatoria. Solo se podía borrar un evento que
        # nadie hubiera tocado nunca.
        event.deleted_at = utcnow()
        db.commit()
        return True
    
    @staticmethod
    def get_event_stats(db: Session) -> dict:
        """
        Obtener estadísticas generales de eventos
        """
        total_events = EventService._consulta_base(db).count()
        upcoming_events = EventService._consulta_base(db).filter(Event.date > utcnow()).count()
        past_events = total_events - upcoming_events
        
        # Eventos por categoría
        events_by_category = {}
        categories = db.query(Category).all()
        for category in categories:
            count = EventService._consulta_base(db).filter(Event.category_id == category.id).count()
            if count > 0:
                events_by_category[category.name] = count
        
        return {
            "total_events": total_events,
            "upcoming_events": upcoming_events,
            "past_events": past_events,
            "events_by_category": events_by_category
        }