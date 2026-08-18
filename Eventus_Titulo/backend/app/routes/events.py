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
from app.routes.users import get_current_user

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
    current_user = Depends(get_current_user)
):
    """
    Crear nuevo evento
    Solo usuarios autenticados pueden crear eventos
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

@router.post("/seed")
async def seed_events(
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Crear eventos de prueba para desarrollo
    """
    from datetime import datetime, timedelta
    import random
    
    # Obtener categorías existentes
    from app.services.category_service import CategoryService
    categories = CategoryService.get_all_categories(db)
    
    if not categories:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Primero debes crear categorías con /api/categories/seed"
        )
    
    # Datos de eventos de ejemplo (basados en el sistema legacy)
    sample_events = [
        {
            "name": "Festival de Arte Contemporáneo",
            "description": "Una exhibición única que presenta las obras más innovadoras de artistas locales e internacionales. Incluye instalaciones interactivas, pinturas, esculturas y arte digital.",
            "location": "Centro Cultural Gabriela Mistral, Santiago",
            "latitude": -33.4378,
            "longitude": -70.6504,
            "image_url": "https://images.unsplash.com/photo-1578662996442-48f60103fc96?w=800&q=80"
        },
        {
            "name": "Concierto de Música Electrónica",
            "description": "Una noche épica con los mejores DJs nacionales e internacionales. Música electrónica de todos los géneros en un ambiente único.",
            "location": "Teatro Cariola, Santiago",
            "latitude": -33.4372,
            "longitude": -70.6506,
            "image_url": "https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?w=800&q=80"
        },
        {
            "name": "Feria Gastronómica Internacional",
            "description": "Degusta lo mejor de la gastronomía mundial con más de 50 stands de comida de diferentes países. Actividades para toda la familia.",
            "location": "Parque Bicentenario, Vitacura",
            "latitude": -33.3976,
            "longitude": -70.5776,
            "max_attendees": 500,
            "image_url": "https://images.unsplash.com/photo-1414235077428-338989a2e8c0?w=800&q=80"
        },
        {
            "name": "Workshop de Programación React",
            "description": "Aprende React desde cero con instructores expertos. Incluye ejercicios prácticos y material de estudio. Ideal para desarrolladores que quieren modernizar sus habilidades.",
            "location": "Laboratoria, Las Condes",
            "latitude": -33.4126,
            "longitude": -70.5693,
            "max_attendees": 30,
            "image_url": "https://images.unsplash.com/photo-1461749280684-dccba630e2f6?w=800&q=80"
        }
    ]
    
    created_events = []
    for i, event_data in enumerate(sample_events):
        # Asignar fecha futura aleatoria
        days_ahead = random.randint(1, 60)
        event_date = datetime.now() + timedelta(days=days_ahead)
        
        # Asignar categoría aleatoria
        category = random.choice(categories)
        
        event_create = EventCreate(
            name=event_data["name"],
            description=event_data["description"],
            date=event_date,
            location=event_data["location"],
            latitude=event_data["latitude"],
            longitude=event_data["longitude"],
            max_attendees=event_data.get("max_attendees"),
            category_id=category.id,
            image_url=event_data.get("image_url")
        )
        
        created_event = EventService.create_event(db, event_create, current_user.id)
        created_events.append(created_event)
    
    return {
        "message": f"Se crearon {len(created_events)} eventos de ejemplo",
        "events": created_events
    }