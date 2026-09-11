"""
Esquemas Pydantic para Comentarios
Validación para sistema de comentarios en eventos
"""
from pydantic import BaseModel, validator, Field
from typing import Optional
from datetime import datetime
from app.schemas.user import UsuarioPublico
from app.schemas.fechas import FechaUTC, FechaUTCOpcional

# Esquema base
class CommentBase(BaseModel):
    content: str = Field(..., min_length=1, max_length=1000)
    
    @validator('content')
    def validate_content(cls, v):
        # Limpiar espacios y verificar que no esté vacío
        content = v.strip()
        if not content:
            raise ValueError('El comentario no puede estar vacío')
        return content

# Esquema para crear comentario
class CommentCreate(CommentBase):
    event_id: int

# Esquema para actualizar comentario
class CommentUpdate(BaseModel):
    content: str = Field(..., min_length=1, max_length=1000)
    
    @validator('content')
    def validate_content(cls, v):
        content = v.strip()
        if not content:
            raise ValueError('El comentario no puede estar vacío')
        return content

# Esquema de respuesta
class CommentResponse(CommentBase):
    id: int
    event_id: int
    user_id: int
    created_at: FechaUTC
    updated_at: FechaUTCOpcional
    
    # Información del usuario (opcional)
    # Pública: `GET /api/comments/event/{id}` no pide token, así que aquí iba
    # el email y el RUT de cada persona que comentó.
    user: Optional[UsuarioPublico] = None
    
    class Config:
        from_attributes = True

# Esquema simple (sin relaciones, más rápido)
class CommentResponseSimple(BaseModel):
    """
    Un comentario propio, para la lista «Comentarios» del perfil.

    Lleva `event_name` y no solo `event_id` porque un comentario suelto no se
    puede leer: «¿a qué hora abren las puertas?» sin saber de qué evento es no
    dice nada. Con el id a secas la pantalla tendría que pedir cada evento por
    separado —N peticiones para una lista de diez—, así que el nombre viaja con
    la fila, resuelto en la misma consulta.
    """
    id: int
    content: str
    event_id: int
    event_name: str
    user_id: int
    created_at: FechaUTC
    updated_at: FechaUTCOpcional

    class Config:
        from_attributes = True

# Esquema para listar comentarios con paginación
class CommentFilters(BaseModel):
    event_id: Optional[int] = None
    user_id: Optional[int] = None
    skip: int = Field(0, ge=0)
    limit: int = Field(10, ge=1, le=100)