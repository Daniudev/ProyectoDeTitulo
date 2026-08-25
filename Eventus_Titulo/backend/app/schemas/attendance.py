"""
Esquemas del RSVP.

------------------------------------------------------------------------
La nomenclatura, y no es cosmética
------------------------------------------------------------------------
En ninguna capa se dice «asistentes». Se dice **«dijeron que irán»**.

Una intención declarada **sobreestima siempre**: quien dice que va no siempre va,
y eso no es fraude, es lo normal. Si un organizador monta la logística de su
evento con este número creyendo que es aforo comprometido —contrata sonido,
compra insumos, cita a proveedores— la pantalla le habrá hecho daño.

Por eso los campos se llaman `dijeron_que_iran` y `confirmados_en_puerta`, y son
dos cifras separadas que nunca se suman en una. Mezclarlas esconde justamente la
diferencia que importa.
"""
from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field

from app.schemas.event import EventResponseSimple

from app.models.attendance import ESTADOS
from app.schemas.fechas import FechaUTC, FechaUTCOpcional


class AttendanceToggle(BaseModel):
    """Entrada del toggle: solo el evento. El usuario sale del token."""
    event_id: int


class AttendanceResponse(BaseModel):
    """Una fila de asistencia."""
    id: int
    user_id: int
    event_id: int
    estado: str = Field(..., description=f"Uno de: {', '.join(ESTADOS)}")
    created_at: FechaUTCOpcional = None
    updated_at: FechaUTCOpcional = None
    # El evento, igual que en `GET /api/saved/my/events`. Sin él, una lista de
    # asistencias es una lista de números que hay que resolver una por una.
    event: Optional[EventResponseSimple] = None

    class Config:
        from_attributes = True


class AttendanceToggleResponse(BaseModel):
    """
    Respuesta del toggle.

    `accion` dice qué pasó (`dijo_que_iba` o `cancelo`) y no si «está» o «no
    está»: el ciclo es reversible y la fila no se borra al cancelar, así que
    hablar de altas y bajas describiría mal lo que ocurrió.
    """
    success: bool
    accion: str
    event_id: int
    estado: str
    dijeron_que_iran: int
    usuario_dijo_que_iba: bool
    cupos_disponibles: Optional[int] = None
    message: str


class ConteoAsistencia(BaseModel):
    """
    Las cifras de un evento. **Público, sin autenticación.**

    Es público aprendiendo de un error que está en el repositorio:
    `GET /api/likes/event/{id}` exige token, y por eso `EventCard.jsx` hace que un
    visitante anónimo vea siempre «0 Me gusta». Un conteo es información del
    evento, no del usuario, y esconderlo a quien no ha iniciado sesión no protege
    nada: solo hace que la pantalla mienta.
    """
    event_id: int
    dijeron_que_iran: int
    confirmados_en_puerta: int
    cancelaron: int
    aforo: Optional[int] = None
    cupos_disponibles: Optional[int] = None
    # Solo se rellena si hay un usuario autenticado; si no, se queda en falso.
    usuario_dijo_que_iba: bool = False
