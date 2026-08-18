from fastapi import APIRouter, Depends, HTTPException, Query, Path
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.routes.users import get_current_user  # Importar desde users.py
from app.models.user import User
from app.schemas.support_ticket import (
    SupportTicketCreate, 
    SupportTicketUpdate,
    SupportTicketResponse,
    SupportTicketListResponse,
    TicketStatsResponse,
    TicketTypeEnum,
    TicketPriorityEnum
)
from app.services.support_ticket_service import SupportTicketService
from typing import Optional
import math

router = APIRouter(
    prefix="/api/support",
    tags=["Support Tickets"],
    responses={404: {"description": "Not found"}}
)

@router.post("/", response_model=SupportTicketResponse, status_code=201)
def create_support_ticket(
    ticket_data: SupportTicketCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Crear un nuevo ticket de soporte"""
    ticket = SupportTicketService.create_ticket(db, ticket_data, current_user.id)
    
    # Preparar respuesta con datos del usuario
    response_data = {
        **ticket.__dict__,
        "user_username": ticket.user.username,
        "user_email": ticket.user.email
    }
    
    return SupportTicketResponse(**response_data)

@router.get("/my/", response_model=SupportTicketListResponse)
def get_my_tickets(
    page: int = Query(1, ge=1, description="Página actual"),
    per_page: int = Query(20, ge=1, le=100, description="Tickets por página"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Obtener todos mis tickets de soporte"""
    skip = (page - 1) * per_page
    tickets, total = SupportTicketService.get_user_tickets(db, current_user.id, skip, per_page)
    
    # Preparar datos de respuesta
    tickets_data = []
    for ticket in tickets:
        ticket_data = {
            **ticket.__dict__,
            "user_username": ticket.user.username,
            "user_email": ticket.user.email
        }
        tickets_data.append(SupportTicketResponse(**ticket_data))
    
    total_pages = math.ceil(total / per_page) if total > 0 else 1
    
    return SupportTicketListResponse(
        tickets=tickets_data,
        total=total,
        page=page,
        per_page=per_page,
        total_pages=total_pages
    )

@router.get("/admin/", response_model=SupportTicketListResponse)
def get_all_tickets(
    page: int = Query(1, ge=1, description="Página actual"),
    per_page: int = Query(20, ge=1, le=100, description="Tickets por página"),
    resolved: Optional[bool] = Query(None, description="Filtrar por estado resuelto"),
    ticket_type: Optional[TicketTypeEnum] = Query(None, description="Filtrar por tipo"),
    priority: Optional[TicketPriorityEnum] = Query(None, description="Filtrar por prioridad"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Obtener todos los tickets (solo administradores)"""
    if not current_user.is_admin:
        raise HTTPException(status_code=403, detail="Acceso restringido a administradores")
    skip = (page - 1) * per_page
    tickets, total = SupportTicketService.get_all_tickets(
        db, skip, per_page, resolved, ticket_type, priority
    )
    
    # Preparar datos de respuesta
    tickets_data = []
    for ticket in tickets:
        ticket_data = {
            **ticket.__dict__,
            "user_username": ticket.user.username,
            "user_email": ticket.user.email
        }
        tickets_data.append(SupportTicketResponse(**ticket_data))
    
    total_pages = math.ceil(total / per_page) if total > 0 else 1
    
    return SupportTicketListResponse(
        tickets=tickets_data,
        total=total,
        page=page,
        per_page=per_page,
        total_pages=total_pages
    )

@router.get("/{ticket_id}", response_model=SupportTicketResponse)
def get_ticket_detail(
    ticket_id: int = Path(..., ge=1, description="ID del ticket"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Obtener detalles de un ticket específico"""
    ticket = SupportTicketService.get_ticket_by_id(db, ticket_id, current_user.id)
    
    if not ticket:
        raise HTTPException(
            status_code=404, 
            detail="Ticket no encontrado o no tienes permisos para verlo"
        )
    
    # Preparar respuesta con datos del usuario
    response_data = {
        **ticket.__dict__,
        "user_username": ticket.user.username,
        "user_email": ticket.user.email
    }
    
    return SupportTicketResponse(**response_data)

@router.put("/{ticket_id}", response_model=SupportTicketResponse)
def update_support_ticket(
    ticket_id: int = Path(..., ge=1, description="ID del ticket"),
    ticket_data: SupportTicketUpdate = ...,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Actualizar un ticket de soporte (solo el creador y si no está resuelto)"""
    ticket = SupportTicketService.update_ticket(db, ticket_id, ticket_data, current_user.id)
    
    if not ticket:
        raise HTTPException(
            status_code=404,
            detail="Ticket no encontrado, ya está resuelto o no tienes permisos para editarlo"
        )
    
    # Preparar respuesta
    response_data = {
        **ticket.__dict__,
        "user_username": ticket.user.username,
        "user_email": ticket.user.email
    }
    
    return SupportTicketResponse(**response_data)

@router.post("/{ticket_id}/resolve", response_model=SupportTicketResponse)
def resolve_support_ticket(
    ticket_id: int = Path(..., ge=1, description="ID del ticket"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Marcar un ticket como resuelto (solo administradores)"""
    if not current_user.is_admin:
        raise HTTPException(status_code=403, detail="Acceso restringido a administradores")
    ticket = SupportTicketService.resolve_ticket(db, ticket_id)
    
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket no encontrado")
    
    # Preparar respuesta
    response_data = {
        **ticket.__dict__,
        "user_username": ticket.user.username,
        "user_email": ticket.user.email
    }
    
    return SupportTicketResponse(**response_data)

@router.delete("/{ticket_id}", status_code=204)
def delete_support_ticket(
    ticket_id: int = Path(..., ge=1, description="ID del ticket"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Eliminar un ticket de soporte (solo el creador y si no está resuelto)"""
    deleted = SupportTicketService.delete_ticket(db, ticket_id, current_user.id)
    
    if not deleted:
        raise HTTPException(
            status_code=404,
            detail="Ticket no encontrado, ya está resuelto o no tienes permisos para eliminarlo"
        )

@router.get("/stats/overview", response_model=TicketStatsResponse)
def get_ticket_statistics(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Obtener estadísticas generales de tickets"""
    stats = SupportTicketService.get_ticket_stats(db)
    return TicketStatsResponse(**stats)

@router.post("/seed", status_code=201)
def seed_support_tickets(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Crear tickets de ejemplo para testing"""
    from app.schemas.support_ticket import SupportTicketCreate, TicketTypeEnum, TicketPriorityEnum
    
    sample_tickets = [
        {
            "ticket_type": TicketTypeEnum.BUG,
            "priority": TicketPriorityEnum.HIGH,
            "subject": "Error al cargar eventos",
            "description": "Cuando intento ver la lista de eventos, la página se queda en blanco y aparece un error 500 en la consola del navegador."
        },
        {
            "ticket_type": TicketTypeEnum.FEATURE,
            "priority": TicketPriorityEnum.MEDIUM,
            "subject": "Filtro por fecha mejorado",
            "description": "Sería útil poder filtrar eventos por rango de fechas más específico, no solo por fecha individual."
        },
        {
            "ticket_type": TicketTypeEnum.QUESTION,
            "priority": TicketPriorityEnum.LOW,
            "subject": "¿Cómo cambiar mi contraseña?",
            "description": "No encuentro la opción para cambiar mi contraseña en el perfil de usuario."
        },
        {
            "ticket_type": TicketTypeEnum.OTHER,
            "priority": TicketPriorityEnum.MEDIUM,
            "subject": "Sugerencia de mejora en la UI",
            "description": "El botón de 'Me Gusta' podría ser más grande y visible en la tarjeta de eventos."
        }
    ]
    
    created_tickets = []
    for ticket_data in sample_tickets:
        ticket_create = SupportTicketCreate(**ticket_data)
        ticket = SupportTicketService.create_ticket(db, ticket_create, current_user.id)
        created_tickets.append(ticket.id)
    
    return {
        "message": f"Se crearon {len(created_tickets)} tickets de ejemplo",
        "ticket_ids": created_tickets
    }
