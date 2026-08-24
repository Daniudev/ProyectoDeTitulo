"""
Endpoints del RSVP.

El endpoint de conteo es **público**, y es la decisión que importa de este
archivo. Se hace así aprendiendo de un error que sigue en el repositorio:
`GET /api/likes/event/{id}` exige token, y por eso `EventCard.jsx` hace que un
visitante anónimo vea siempre «0 Me gusta».

Cuántas personas dijeron que irán es información **del evento**, no del usuario.
Esconderla a quien no ha iniciado sesión no protege nada y hace que la pantalla
mienta justo a la persona que todavía está decidiendo si le interesa.
"""
from typing import List, Optional

from fastapi import APIRouter, Depends, Path, Query
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.auth import verify_token
from app.schemas.attendance import (
    AttendanceResponse, AttendanceToggle, AttendanceToggleResponse, ConteoAsistencia,
)
from app.services.attendance_service import AttendanceService
from app.services.user_service import UserService
from app.routes.users import get_current_user

router = APIRouter(prefix="/api/attendance", tags=["asistencia"])

# Igual que `oauth2_scheme` pero sin exigir el token.
#
# Hace falta para el endpoint público de conteo: si hay sesión se marca si esta
# persona dijo que iba, y si no la hay se devuelve el conteo igual. Con el
# esquema normal, la ausencia de token sería un 401 y no habría forma de tener
# las dos cosas en un solo endpoint.
oauth2_opcional = OAuth2PasswordBearer(tokenUrl="/api/users/login", auto_error=False)


async def usuario_opcional(
    token: Optional[str] = Depends(oauth2_opcional),
    db: Session = Depends(get_db),
):
    """El usuario si hay sesión válida, y `None` si no. Nunca falla."""
    if not token:
        return None
    try:
        payload = verify_token(token)
        return UserService.get_user_by_username(db, payload.get("sub"))
    except Exception:
        # Un token vencido o malo no debe romper una pantalla pública: se trata
        # como si no hubiera sesión.
        return None


@router.post("/toggle", response_model=AttendanceToggleResponse)
async def decir_que_voy(
    datos: AttendanceToggle,
    current_user = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Decir que vas a un evento, o cancelar si ya lo habías dicho.

    Devuelve **409** si el evento ya alcanzó su aforo declarado. Cancelar nunca
    devuelve 409: liberar un cupo no puede estar prohibido por falta de cupos.

    Al cancelar la fila **no se borra**, cambia de estado. Una cancelación es
    información —alguien iba a ir y dejó de querer ir— y borrarla convertiría
    «se apuntaron 40 y cancelaron 30» en «se apuntaron 10».
    """
    accion, estado, total, dijo, cupos = AttendanceService.toggle(
        db, datos.event_id, current_user.id
    )
    mensaje = (
        "Dijiste que irás a este evento"
        if dijo else "Cancelaste tu asistencia a este evento"
    )
    return AttendanceToggleResponse(
        success=True,
        accion=accion,
        event_id=datos.event_id,
        estado=estado,
        dijeron_que_iran=total,
        usuario_dijo_que_iba=dijo,
        cupos_disponibles=cupos,
        message=mensaje,
    )


@router.get("/event/{event_id}", response_model=ConteoAsistencia)
async def conteo_del_evento(
    event_id: int = Path(..., ge=1),
    usuario = Depends(usuario_opcional),
    db: Session = Depends(get_db),
):
    """
    Cuántas personas dijeron que irán. **Público, no requiere autenticación.**

    Si hay sesión, además marca si esta persona dijo que iba.

    Devuelve `dijeron_que_iran` y `confirmados_en_puerta` como **dos cifras
    separadas**, y nunca sumadas: una intención declarada sobreestima siempre, y
    un organizador que monta logística creyendo que este número es aforo
    comprometido fue dañado por la pantalla.
    """
    return AttendanceService.conteo_de_evento(
        db, event_id, usuario.id if usuario else None
    )


@router.get("/my/events", response_model=List[AttendanceResponse])
async def mis_asistencias(
    incluir_cancelados: bool = Query(
        False, description="Incluir también los eventos que cancelaste"
    ),
    current_user = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Los eventos a los que dijiste que irías."""
    return AttendanceService.mis_eventos(db, current_user.id, incluir_cancelados)
