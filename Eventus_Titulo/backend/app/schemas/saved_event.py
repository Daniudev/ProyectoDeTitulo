"""
Esquemas Pydantic para Eventos Guardados
Sistema de favoritos/eventos guardados
"""
from pydantic import BaseModel
from typing import Optional
from datetime import datetime
from app.schemas.user import UserResponse
from app.schemas.event import EventResponse

# Esquema para guardar evento
class SaveEventToggle(BaseModel):
    event_id: int

# Esquema de respuesta para evento guardado
class SavedEventResponse(BaseModel):
    id: int
    user_id: int
    event_id: int
    saved_at: datetime
    
    # Información del evento (opcional)
    event: Optional[EventResponse] = None
    
    class Config:
        from_attributes = True

# Esquema para respuesta de toggle
class SaveEventToggleResponse(BaseModel):
    success: bool
    action: str  # "saved" o "unsaved"
    event_id: int
    user_saved: bool
    message: str

# Esquema para estadísticas de eventos guardados
class SavedEventStats(BaseModel):
    user_id: int
    total_saved_events: int
    recent_saved_events: list = []

# Esquema para contar eventos guardados por usuario
class UserSavedCount(BaseModel):
    user_id: int
    total_saved: int

# Esquema para eventos más guardados
class MostSavedEvent(BaseModel):
    event_id: int
    event_name: str
    total_saves: int
    event_date: datetime