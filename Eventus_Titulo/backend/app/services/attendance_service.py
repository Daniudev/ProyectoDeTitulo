"""
Servicio del RSVP.

Espeja `like_service.py` en la forma —toggle, conteo por evento, lista del
usuario— porque es el mismo tipo de cosa: el registro de un hecho entre una
persona y un evento. Lo que cambia son dos reglas que los likes no tienen.

------------------------------------------------------------------------
1. Al cancelar NO se borra la fila
------------------------------------------------------------------------
Un like que se quita se borra, y está bien: no dice nada. Una cancelación **sí
dice algo** —alguien iba a ir y dejó de querer ir— y es señal para el modelo de
Machine Learning. Borrarla convertiría «se apuntaron 40 y cancelaron 30» en «se
apuntaron 10», que es una historia distinta y más favorable de lo que pasó.

Así que el ciclo es:

    (nada) → dijo_que_iba → cancelo → dijo_que_iba → ...

y la fila se crea una vez y solo cambia de estado. `updated_at` guarda cuándo.

------------------------------------------------------------------------
2. El aforo por fin significa algo
------------------------------------------------------------------------
`Event.max_attendees` existía desde el principio y era **decorativo**: nada lo
comprobaba. Ahora, si está lleno, decir que vas devuelve **409 Conflict**.

409 y no 400: no es que la petición esté mal formada, es que el estado del mundo
cambió mientras el usuario miraba la pantalla. Es exactamente el caso de «se
agotó mientras lo pensabas».

`max_attendees = NULL` significa aforo ilimitado, que es lo que declara una plaza
abierta, y entonces no se comprueba nada.
"""
from typing import Optional, Tuple

from fastapi import HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.models.attendance import (
    Attendance, CANCELO, CONFIRMADO_EN_PUERTA, DIJO_QUE_IBA,
)
from app.models.event import Event


class AttendanceService:
    """Servicios del RSVP."""

    @staticmethod
    def _evento_vigente(db: Session, event_id: int) -> Event:
        """El evento, o 404. Un evento dado de baja no acepta RSVP."""
        event = db.query(Event).filter(
            Event.id == event_id, Event.deleted_at.is_(None)
        ).first()
        if not event:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Evento no encontrado"
            )
        return event

    @staticmethod
    def contar_dijeron_que_iran(db: Session, event_id: int) -> int:
        """
        Cuántas personas dicen que van a ir ahora mismo.

        Cuenta `dijo_que_iba` **y** `confirmado_en_puerta`: quien ya entró
        también dijo que iba. Los `cancelo` no cuentan, aunque su fila siga ahí.
        """
        return db.query(Attendance).filter(
            Attendance.event_id == event_id,
            Attendance.estado.in_((DIJO_QUE_IBA, CONFIRMADO_EN_PUERTA)),
        ).count()

    @staticmethod
    def cupos_disponibles(db: Session, event: Event) -> Optional[int]:
        """Cuántos quedan. `None` si el aforo es ilimitado."""
        if event.max_attendees is None:
            return None
        return max(0, event.max_attendees - AttendanceService.contar_dijeron_que_iran(db, event.id))

    @staticmethod
    def toggle(db: Session, event_id: int, user_id: int) -> Tuple[str, str, int, bool, Optional[int]]:
        """
        Decir que vas, o cancelar si ya lo habías dicho.

        Devuelve `(accion, estado, dijeron_que_iran, usuario_dijo_que_iba,
        cupos_disponibles)`.
        """
        event = AttendanceService._evento_vigente(db, event_id)

        fila = db.query(Attendance).filter(
            Attendance.user_id == user_id,
            Attendance.event_id == event_id,
        ).first()

        # Ya dijo que iba (o ya entró) -> cancela. Aquí no se comprueba aforo:
        # liberar un cupo nunca puede estar prohibido por falta de cupos.
        if fila and fila.estado in (DIJO_QUE_IBA, CONFIRMADO_EN_PUERTA):
            fila.estado = CANCELO
            accion, dijo = "cancelo", False
        else:
            # Va a decir que asiste: aquí sí se comprueba el aforo.
            #
            # La comprobación va **antes** de escribir, y con el conteo leído en
            # este mismo momento. Con SQLite y un solo proceso no hay carrera;
            # con Postgres y varias réplicas dos personas podrían pasar la
            # comprobación a la vez y dejar el aforo en +1. La defensa real es la
            # restricción de unicidad de la tabla más un `SELECT ... FOR UPDATE`
            # sobre el evento, y eso se hace en la semana 6 cuando Postgres esté
            # de verdad en juego. Queda anotado aquí porque es donde duele.
            if event.max_attendees is not None:
                if AttendanceService.contar_dijeron_que_iran(db, event_id) >= event.max_attendees:
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail=(
                            f"«{event.name}» ya tiene {event.max_attendees} persona(s) "
                            f"que dijeron que irán, que es su aforo declarado."
                        ),
                    )
            if fila:
                # Había cancelado antes: se reutiliza la fila, no se crea otra.
                # La restricción de unicidad lo impediría de todos modos, y ese
                # error saldría como un 500 en vez de como el comportamiento
                # correcto.
                fila.estado = DIJO_QUE_IBA
            else:
                db.add(Attendance(user_id=user_id, event_id=event_id, estado=DIJO_QUE_IBA))
            accion, dijo = DIJO_QUE_IBA, True

        db.commit()

        total = AttendanceService.contar_dijeron_que_iran(db, event_id)
        estado = CANCELO if accion == "cancelo" else DIJO_QUE_IBA
        return accion, estado, total, dijo, AttendanceService.cupos_disponibles(db, event)

    @staticmethod
    def conteo_de_evento(db: Session, event_id: int, user_id: Optional[int] = None) -> dict:
        """
        Las cifras de un evento. `user_id` es opcional: sin él, el conteo sigue
        siendo correcto y `usuario_dijo_que_iba` queda en falso.
        """
        event = AttendanceService._evento_vigente(db, event_id)

        def contar(*estados):
            return db.query(Attendance).filter(
                Attendance.event_id == event_id,
                Attendance.estado.in_(estados),
            ).count()

        propio = False
        if user_id is not None:
            fila = db.query(Attendance).filter(
                Attendance.user_id == user_id,
                Attendance.event_id == event_id,
            ).first()
            propio = bool(fila and fila.estado in (DIJO_QUE_IBA, CONFIRMADO_EN_PUERTA))

        return {
            "event_id": event_id,
            "dijeron_que_iran": contar(DIJO_QUE_IBA, CONFIRMADO_EN_PUERTA),
            # Mientras no exista control de acceso esto es 0 para todos, y es
            # correcto: la alternativa —dar por asistido a quien dijo que iba—
            # convertiría una intención en un hecho.
            "confirmados_en_puerta": contar(CONFIRMADO_EN_PUERTA),
            "cancelaron": contar(CANCELO),
            "aforo": event.max_attendees,
            "cupos_disponibles": AttendanceService.cupos_disponibles(db, event),
            "usuario_dijo_que_iba": propio,
        }

    @staticmethod
    def mis_eventos(db: Session, user_id: int, incluir_cancelados: bool = False):
        """
        Las filas de asistencia de una persona, la más reciente primero, **con su
        evento cargado**.

        El evento viaja con la fila por la misma razón que en
        `GET /api/saved/my/events`, que es su ruta hermana y ya lo hacía: quien
        pide «a qué dije que iba» quiere una lista de eventos, no una lista de
        identificadores que luego hay que resolver de uno en uno. Sin esto, pintar
        once asistencias eran once peticiones más.

        `joinedload` y no una consulta por fila: una sola ida a la base. Y el
        evento dado de baja se filtra, porque una asistencia a algo retirado no
        tiene nada que enseñar.
        """
        consulta = (
            db.query(Attendance)
            .join(Event, Attendance.event_id == Event.id)
            .filter(Attendance.user_id == user_id, Event.deleted_at.is_(None))
            .options(joinedload(Attendance.event))
        )
        if not incluir_cancelados:
            consulta = consulta.filter(
                Attendance.estado.in_((DIJO_QUE_IBA, CONFIRMADO_EN_PUERTA))
            )
        return consulta.order_by(Attendance.created_at.desc()).all()
