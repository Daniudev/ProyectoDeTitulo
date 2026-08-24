"""
Endpoints de la API para Eventos
Funcionalidad completa del sistema principal
"""
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.services.event_service import EventService
from app.schemas.event import (
    EventCreate, EventUpdate, EventResponse, EventResponseSimple, 
    EventFilters, EventStats
)
from app.routes.users import get_current_user, require_organizador_acreditado

# Crear router
router = APIRouter(prefix="/api/events", tags=["eventos"])

@router.get("/", response_model=List[EventResponseSimple])
async def get_events(
    search: str = Query(None, description="Búsqueda en nombre, descripción o ubicación"),
    category_id: int = Query(None, description="Filtrar por categoría"),
    location: str = Query(None, description="Filtrar por ubicación"),
    organizer_id: int = Query(None, description="Filtrar por organizador"),
    skip: int = Query(0, ge=0, description="Número de eventos a omitir"),
    limit: int = Query(10, ge=1, le=100, description="Número máximo de eventos"),
    db: Session = Depends(get_db)
):
    """
    Obtener lista de eventos con filtros
    Endpoint público - no requiere autenticación
    """
    filters = EventFilters(
        search=search,
        category_id=category_id,
        location=location,
        organizer_id=organizer_id,
        skip=skip,
        limit=limit
    )
    
    events, total_count = EventService.get_events_with_filters(
        db, filters, include_relations=False
    )
    
    # Agregar header con total de eventos (útil para paginación en frontend)
    return events

@router.get("/upcoming", response_model=List[EventResponseSimple])
async def get_upcoming_events(
    limit: int = Query(10, ge=1, le=50, description="Número de eventos próximos"),
    db: Session = Depends(get_db)
):
    """
    Obtener próximos eventos (no pasados)
    """
    return EventService.get_upcoming_events(db, limit)

@router.get("/stats", response_model=EventStats)
async def get_event_stats(db: Session = Depends(get_db)):
    """
    Obtener estadísticas generales de eventos
    """
    return EventService.get_event_stats(db)

@router.get("/{event_id}", response_model=EventResponse)
async def get_event(
    event_id: int,
    db: Session = Depends(get_db)
):
    """
    Obtener evento específico con todas las relaciones
    """
    event = EventService.get_event_by_id(db, event_id, include_relations=True)
    if not event:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Evento no encontrado"
        )
    return event

@router.post("/", response_model=EventResponse, status_code=status.HTTP_201_CREATED)
async def create_event(
    event_data: EventCreate,
    db: Session = Depends(get_db),
    current_user = Depends(require_organizador_acreditado)
):
    """
    Crear nuevo evento.

    Solo un organizador con los documentos acreditados. Antes bastaba con estar
    autenticado, lo que dejaba el rol de organizador y su formulario como
    adorno: cualquier usuario corriente publicaba eventos igual.
    """
    return EventService.create_event(db, event_data, current_user.id)

@router.put("/{event_id}", response_model=EventResponse)
async def update_event(
    event_id: int,
    event_update: EventUpdate,
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Actualizar evento existente
    Solo el organizador del evento puede actualizarlo
    """
    return EventService.update_event(db, event_id, event_update, current_user.id)

@router.delete("/{event_id}")
async def delete_event(
    event_id: int,
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Eliminar evento
    Solo el organizador del evento puede eliminarlo
    """
    EventService.delete_event(db, event_id, current_user.id)
    return {"message": "Evento eliminado exitosamente"}

@router.get("/my/events", response_model=List[EventResponseSimple])
async def get_my_events(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Obtener eventos del usuario actual (organizador)
    """
    return EventService.get_events_by_organizer(db, current_user.id, skip, limit)
