"""
Endpoints de reseñas.

El listado y el resumen son **públicos**, igual que los comentarios: la nota de un
evento es información del evento, no del usuario, y esconderla a quien está
decidiendo si va sería justo lo contrario de para qué existe.

Dejar una reseña sí pide sesión, y el evento tiene que haber ocurrido.
"""
from typing import List

from fastapi import APIRouter, Depends, Path
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.routes.users import get_current_user
from app.schemas.review import (
    ResumenDeNotas, ResumenDeOrganizador, ReviewCreate, ReviewListResponse,
    ReviewResponse, ReviewUpdate,
)
from app.services.review_service import ReviewService

router = APIRouter(prefix="/api/reviews", tags=["reseñas"])


@router.post("/", response_model=ReviewResponse, status_code=201)
async def dejar_resena(
    datos: ReviewCreate,
    current_user = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Dejar una reseña, o actualizar la propia si ya existía.

    Devuelve **409** si el evento todavía no ha ocurrido: las reseñas son de
    después. Para una duda antes del evento están los comentarios, que es otra
    cosa y otra tabla.

    Si esta persona ya había reseñado el evento, se actualiza en vez de fallar.
    Cambiar de opinión sobre algo a lo que fuiste es normal; no está creando una
    segunda reseña, está corrigiendo la suya.
    """
    return ReviewService.crear_o_actualizar(db, datos, current_user.id)


@router.get("/event/{event_id}", response_model=ReviewListResponse)
async def resenas_de_evento(
    event_id: int = Path(..., ge=1),
    db: Session = Depends(get_db),
):
    """
    Las reseñas de un evento con su resumen. **Público.**

    Van juntas a propósito: la pantalla que enseña las reseñas siempre enseña la
    nota, y con dos endpoints se podían desincronizar entre una petición y la
    otra.
    """
    return {
        "resumen": ReviewService.resumen_de_evento(db, event_id),
        "resenas": ReviewService.de_evento(db, event_id),
    }


@router.get("/event/{event_id}/resumen", response_model=ResumenDeNotas)
async def resumen_de_evento(
    event_id: int = Path(..., ge=1),
    db: Session = Depends(get_db),
):
    """
    Solo la nota de un evento. **Público.**

    Existe aparte del listado para las tarjetas, que enseñan la nota sin las
    reseñas: traer cincuenta reseñas para pintar una estrella es desperdicio.
    """
    return ReviewService.resumen_de_evento(db, event_id)


@router.get("/organizer/{organizer_id}/resumen", response_model=ResumenDeOrganizador)
async def resumen_de_organizador(
    organizer_id: int = Path(..., ge=1),
    db: Session = Depends(get_db),
):
    """
    La nota de un organizador, sobre todos sus eventos. **Público.**

    Es lo que alimenta su perfil público, y es parte de la respuesta a «¿le confío
    mi sábado a esta gente?».
    """
    return ReviewService.resumen_de_organizador(db, organizer_id)


@router.get("/my", response_model=List[ReviewResponse])
async def mis_resenas(
    current_user = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Las reseñas que has dejado."""
    return ReviewService.mias(db, current_user.id)


@router.put("/{review_id}", response_model=ReviewResponse)
async def editar_resena(
    datos: ReviewUpdate,
    review_id: int = Path(..., ge=1),
    current_user = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Editar tu propia reseña. 403 si es de otra persona."""
    return ReviewService.actualizar(db, review_id, datos, current_user.id)


@router.delete("/{review_id}", status_code=204)
async def borrar_resena(
    review_id: int = Path(..., ge=1),
    current_user = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Borrar tu propia reseña. Un administrador puede borrar cualquiera.

    Aquí el borrado es real, a diferencia de los eventos, y no es una excepción a
    la regla de no borrar nada: una reseña es la opinión de una persona, y si
    decide retirarla, retirarla es el punto. Conservar una opinión que su autor
    borró sería lo contrario de respetarla.
    """
    ReviewService.borrar(db, review_id, current_user.id, es_admin=current_user.is_admin)
    return None
