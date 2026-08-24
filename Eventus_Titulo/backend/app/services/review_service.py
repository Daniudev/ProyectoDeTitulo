"""
Servicio de reseñas.

------------------------------------------------------------------------
La regla que separa una reseña de un comentario
------------------------------------------------------------------------
**Solo se puede reseñar un evento que ya ocurrió.**

No es una restricción arbitraria: es lo que hace que una reseña signifique algo.
Un comentario es una pregunta de antes («¿a qué hora abren?») y por eso se puede
escribir en cualquier momento. Una reseña es una opinión de después, y permitir
reseñar un evento que no ha pasado convertiría la nota en una encuesta de
expectativas — que es un número distinto, con otro nombre, y que nadie pidió.

------------------------------------------------------------------------
Una reseña por persona y evento, y se edita en vez de duplicarse
------------------------------------------------------------------------
La tabla lo impide con una restricción de unicidad, así que si alguien vuelve a
reseñar hay dos caminos: devolver un error, o actualizar la que ya tiene.

Se actualiza. Devolver un 409 obligaría a la pantalla a distinguir «crear» de
«editar» antes de saber si existe, o sea a preguntar primero. Y desde el punto de
vista de quien opina, cambiar de opinión sobre un evento al que fue es lo normal:
no está creando una segunda reseña, está corrigiendo la suya.

`updated_at` deja constancia de que hubo un cambio.
"""
from typing import Dict, List, Optional

from fastapi import HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.core.time import as_aware, utcnow
from app.models.attendance import Attendance, CONFIRMADO_EN_PUERTA
from app.models.event import Event
from app.models.review import Review
from app.schemas.review import ReviewCreate, ReviewUpdate


class ReviewService:
    """Servicios de reseñas."""

    @staticmethod
    def _evento_reseñable(db: Session, event_id: int) -> Event:
        """El evento, si existe, está vigente y **ya ocurrió**."""
        event = db.query(Event).filter(
            Event.id == event_id, Event.deleted_at.is_(None)
        ).first()
        if not event:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Evento no encontrado"
            )
        if as_aware(event.date) > utcnow():
            # 409 y no 400: la petición está bien formada, es el estado del
            # mundo el que no lo permite todavía. Y va a permitirlo solo.
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    "Este evento todavía no ha ocurrido. Las reseñas son de después; "
                    "si tienes una duda antes del evento, deja un comentario."
                ),
            )
        return event

    @staticmethod
    def _ids_con_asistencia_confirmada(db: Session, event_ids: List[int]) -> set:
        """
        Qué (usuario, evento) tienen asistencia **confirmada en puerta**.

        Se resuelve en una consulta para toda la lista y no una por reseña: es el
        mismo motivo por el que existe `interes_de_eventos` en
        `analytics_service`. Con veinte reseñas serían veinte consultas.
        """
        if not event_ids:
            return set()
        filas = db.query(Attendance.user_id, Attendance.event_id).filter(
            Attendance.event_id.in_(event_ids),
            Attendance.estado == CONFIRMADO_EN_PUERTA,
        ).all()
        return {(u, e) for u, e in filas}

    @staticmethod
    def crear_o_actualizar(db: Session, datos: ReviewCreate, user_id: int) -> Review:
        """Deja una reseña, o actualiza la que esta persona ya tenía."""
        ReviewService._evento_reseñable(db, datos.event_id)

        fila = db.query(Review).filter(
            Review.user_id == user_id, Review.event_id == datos.event_id
        ).first()

        if fila:
            fila.rating = datos.rating
            fila.texto = datos.texto
        else:
            fila = Review(
                user_id=user_id,
                event_id=datos.event_id,
                rating=datos.rating,
                texto=datos.texto,
            )
            db.add(fila)

        db.commit()
        db.refresh(fila)
        return fila

    @staticmethod
    def actualizar(db: Session, review_id: int, datos: ReviewUpdate, user_id: int) -> Review:
        """Editar la propia reseña."""
        fila = db.query(Review).filter(Review.id == review_id).first()
        if not fila:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Reseña no encontrada"
            )
        if fila.user_id != user_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Solo puedes editar tu propia reseña"
            )
        if datos.rating is not None:
            fila.rating = datos.rating
        if datos.texto is not None:
            fila.texto = datos.texto
        db.commit()
        db.refresh(fila)
        return fila

    @staticmethod
    def borrar(db: Session, review_id: int, user_id: int, es_admin: bool = False) -> bool:
        """
        Borrar la propia reseña. Un administrador puede borrar cualquiera.

        Aquí el borrado **sí es real**, a diferencia de los eventos. Y no es una
        excepción a la regla de no borrar nada: una reseña es la opinión de una
        persona, y si decide retirarla, retirarla es el punto. Conservar una
        opinión que su autor borró sería justo lo contrario de respetarla.
        """
        fila = db.query(Review).filter(Review.id == review_id).first()
        if not fila:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Reseña no encontrada"
            )
        if fila.user_id != user_id and not es_admin:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Solo puedes borrar tu propia reseña"
            )
        db.delete(fila)
        db.commit()
        return True

    @staticmethod
    def de_evento(db: Session, event_id: int) -> List[Review]:
        """Las reseñas de un evento, la más reciente primero."""
        return (
            db.query(Review)
            .options(joinedload(Review.user))
            .filter(Review.event_id == event_id)
            .order_by(Review.created_at.desc())
            .all()
        )

    @staticmethod
    def resumen_de_evento(db: Session, event_id: int) -> dict:
        """
        La nota de un evento, en dos cifras separadas.

        Ver `ResumenDeNotas`: mezclar la opinión de quien estuvo con la de quien
        no esconde la diferencia que importa.
        """
        filas = db.query(Review.user_id, Review.rating).filter(
            Review.event_id == event_id
        ).all()
        confirmados = ReviewService._ids_con_asistencia_confirmada(db, [event_id])

        notas = [r for _, r in filas]
        notas_asistentes = [r for u, r in filas if (u, event_id) in confirmados]

        # Las cinco notas siempre presentes, para que la distribución no tenga
        # huecos al pintarla.
        distribucion = {str(n): 0 for n in range(1, 6)}
        for n in notas:
            distribucion[str(n)] += 1

        def media(valores):
            return round(sum(valores) / len(valores), 2) if valores else None

        return {
            "event_id": event_id,
            "total": len(notas),
            "nota": media(notas),
            "total_asistentes": len(notas_asistentes),
            "nota_asistentes": media(notas_asistentes),
            "distribucion": distribucion,
        }

    @staticmethod
    def resumen_de_organizador(db: Session, organizer_id: int) -> dict:
        """La nota de un organizador sobre todos sus eventos vigentes."""
        ids = [
            e.id for e in db.query(Event.id).filter(
                Event.organizer_id == organizer_id, Event.deleted_at.is_(None)
            ).all()
        ]
        if not ids:
            return {
                "organizer_id": organizer_id, "eventos_con_resenas": 0,
                "total": 0, "nota": None, "total_asistentes": 0, "nota_asistentes": None,
            }

        filas = db.query(Review.user_id, Review.event_id, Review.rating).filter(
            Review.event_id.in_(ids)
        ).all()
        confirmados = ReviewService._ids_con_asistencia_confirmada(db, ids)

        notas = [r for _, _, r in filas]
        notas_asistentes = [r for u, e, r in filas if (u, e) in confirmados]

        def media(valores):
            return round(sum(valores) / len(valores), 2) if valores else None

        return {
            "organizer_id": organizer_id,
            "eventos_con_resenas": len({e for _, e, _ in filas}),
            "total": len(notas),
            "nota": media(notas),
            "total_asistentes": len(notas_asistentes),
            "nota_asistentes": media(notas_asistentes),
        }

    @staticmethod
    def mias(db: Session, user_id: int) -> List[Review]:
        """Las reseñas que ha dejado una persona."""
        return (
            db.query(Review)
            .filter(Review.user_id == user_id)
            .order_by(Review.created_at.desc())
            .all()
        )

    @staticmethod
    def notas_de_eventos(db: Session, event_ids: List[int]) -> Dict[int, dict]:
        """
        Nota media y total por evento, para una lista.

        Dos consultas agrupadas para toda la lista, no dos por evento. Lo usa el
        panel del organizador, que enseña sus eventos con su nota al lado.
        """
        if not event_ids:
            return {}
        filas = db.query(
            Review.event_id, func.avg(Review.rating), func.count(Review.id)
        ).filter(Review.event_id.in_(event_ids)).group_by(Review.event_id).all()
        return {
            eid: {"nota": round(float(media), 2), "total": total}
            for eid, media, total in filas
        }
