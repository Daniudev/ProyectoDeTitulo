from pydantic import BaseModel, Field
from typing import Optional
from datetime import datetime
from enum import Enum

class TicketTypeEnum(str, Enum):
    FRAUD = "fraude"
    INAPPROPRIATE = "inapropiado"
    TECHNICAL = "tecnico"
    OTHER = "otro"

class TicketPriorityEnum(str, Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"

class SupportTicketBase(BaseModel):
    ticket_type: TicketTypeEnum = Field(..., description="Tipo de ticket")
    priority: TicketPriorityEnum = Field(TicketPriorityEnum.MEDIUM, description="Prioridad del ticket")
    subject: str = Field(..., min_length=5, max_length=200, description="Asunto del ticket")
    description: str = Field(..., min_length=10, description="Descripción detallada del ticket")
    screenshot: Optional[str] = Field(None, max_length=500, description="URL opcional de captura de pantalla")

class SupportTicketCreate(SupportTicketBase):
    """Schema para crear un ticket de soporte"""
    pass

class SupportTicketUpdate(BaseModel):
    """Schema para actualizar un ticket de soporte"""
    subject: Optional[str] = Field(None, min_length=5, max_length=200)
    description: Optional[str] = Field(None, min_length=10)
    screenshot: Optional[str] = Field(None, max_length=500)
    priority: Optional[TicketPriorityEnum] = None

class SupportTicketResponse(SupportTicketBase):
    """Schema de respuesta para tickets de soporte"""
    id: int
    user_id: int
    resolved: bool
    created_at: datetime
    resolved_at: Optional[datetime]
    
    # Información básica del usuario (para administradores)
    user_username: Optional[str] = None
    user_email: Optional[str] = None

    class Config:
        from_attributes = True

class SupportTicketListResponse(BaseModel):
    """Schema para listar tickets con paginación"""
    tickets: list[SupportTicketResponse]
    total: int
    page: int
    per_page: int
    total_pages: int

class TicketStatsResponse(BaseModel):
    """Schema para estadísticas de tickets"""
    total_tickets: int
    open_tickets: int
    resolved_tickets: int
    by_type: dict[str, int]
    by_priority: dict[str, int]
