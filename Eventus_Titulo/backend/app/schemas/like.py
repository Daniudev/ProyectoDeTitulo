"""
Esquemas Pydantic para Likes
Sistema simple de toggle de likes
"""
from pydantic import BaseModel
from typing import Optional
from datetime import datetime
from app.schemas.user import UsuarioPublico
from app.schemas.fechas import FechaUTC, FechaUTCOpcional

# Esquema para toggle like (dar o quitar like)
class LikeToggle(BaseModel):
    event_id: int

# Esquema de respuesta para like
class LikeResponse(BaseModel):
    id: int
    user_id: int
    event_id: int
    created_at: FechaUTC
    
    # Información del usuario (opcional)
    # `GET /api/likes/event/{id}/users` es pública.
    user: Optional[UsuarioPublico] = None
    
    class Config:
        from_attributes = True

# Esquema para respuesta de toggle
class LikeToggleResponse(BaseModel):
    success: bool
    action: str  # "liked" o "unliked"
    event_id: int
    total_likes: int
    user_liked: bool
    message: str

# Esquema para contar likes de un evento
class EventLikeCount(BaseModel):
    event_id: int
    total_likes: int
    user_liked: bool = False  # Si el usuario actual le dio like

# Esquema para estadísticas de likes de usuario
class UserLikeStats(BaseModel):
    user_id: int
    total_likes_given: int
    recent_liked_events: list = []