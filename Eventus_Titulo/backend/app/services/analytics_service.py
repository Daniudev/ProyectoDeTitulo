"""
El proxy de éxito de un evento, definido **una sola vez** en todo el proyecto.

Este archivo existe para que el panel del organizador y el pipeline de Machine
Learning lean exactamente lo mismo. Si cada uno calculara «interés» a su manera,
el modelo se entrenaría sobre una definición y el organizador vería otra, y
cuando las dos no coincidieran nadie sabría cuál está mal.

------------------------------------------------------------------------
La definición, y por qué es esta
------------------------------------------------------------------------
    interes_7d = usuarios DISTINTOS que dieron me gusta O guardaron el evento,
                 dentro de los 7 días posteriores a su publicación

Tres decisiones dentro de esa línea:

**1. Los comentarios quedan fuera.** La suma en crudo de
`likes + guardados + comentarios + asistencia` está mal, y no por un detalle
técnico: los comentarios de Eventus son **preguntas de logística** («¿se puede
entrar con coche de bebé?», «¿a qué hora abren?»). Miden confusión tanto como
interés, así que premiarían la mala comunicación. Un evento cuya descripción no
dice la hora recibe más preguntas y saldría *mejor*.

**2. Usuarios distintos, no acciones.** Alguien que da me gusta **y** guarda es
una persona interesada, no dos. Contar acciones deja que una sola persona muy
entusiasta pese como dos indiferentes.

**3. Una ventana de 7 días desde la publicación, no el total.** Es lo que hace
las cifras comparables entre eventos de distinta edad. Doce guardados en un evento
publicado ayer y doce en uno publicado hace dos meses **no son lo mismo**, y sin
la ventana el panel haría que el organizador tomara una decisión equivocada por
culpa de la pantalla. También es la única comparación justa contra sus propios
eventos anteriores: a la misma edad.

------------------------------------------------------------------------
El RSVP no entra en el proxy, y es deliberado
------------------------------------------------------------------------
Podría parecer la señal más fuerte —decir que vas compromete más que guardar— y
justo por eso queda fuera de `interes_7d`: el RSVP **existe desde hoy**, así que
los ~280 eventos del histórico no lo tienen. Meterlo haría que los eventos
antiguos parecieran peores que los nuevos por una razón que no tiene nada que ver
con su éxito, y el modelo aprendería a predecir la fecha de publicación.

Se expone aparte, en `resumen_de_evento`, donde sí es útil para el organizador.

------------------------------------------------------------------------
La trampa que este archivo NO resuelve
------------------------------------------------------------------------
Calcular «el interés histórico de la combinación categoría+zona» y usarlo como
variable de entrada del modelo es **target encoding, y es fuga de datos** si se
calcula sobre todo el dataset. Tiene que usar una ventana estrictamente pasada:
para un evento del 12 de marzo, solo eventos anteriores al 12 de marzo.

Eso pertenece a `app/ml/caracteristicas.py` (semana 9) y tiene un test de pytest
dedicado. Se menciona aquí para que nadie lo intente resolver desde este archivo,
que no tiene la noción de «antes de tal fecha» que hace falta.
"""
from datetime import timedelta
from typing import Dict, Iterable, Optional

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.time import as_aware
from app.models.attendance import (
    Attendance, CANCELO, CONFIRMADO_EN_PUERTA, DIJO_QUE_IBA,
)
from app.models.comment import Comment
from app.models.event import Event
from app.models.like import EventLike
from app.models.review import Review
from app.models.saved_event import SavedEvent

VENTANA_INTERES_DIAS = 7


class AnalyticsService:
    """Las cifras de éxito de un evento. Un solo sitio, una sola definición."""

    @staticmethod
    def interes_de_eventos(db: Session, event_ids: Iterable[int]) -> Dict[int, int]:
        """
        `interes_7d` para varios eventos a la vez.

        **Tres consultas agrupadas para toda la lista, no dos por evento.** Es el
        port de `con_interes` del prototipo, y la razón de que exista es concreta:
        la versión ingenua —preguntar los me gusta y los guardados de cada evento
        dentro del bucle— convierte una pantalla de 20 eventos en 41 consultas.
        Medido hoy: `GET /api/events/` cuesta 2 consultas fijas, y hay que
        mantenerlo así cuando esta cifra se añada a la lista.

        Devuelve `{event_id: personas}`. Un evento sin interés no aparece en el
        diccionario; se consulta con `.get(id, 0)`.
        """
        ids = list(event_ids)
        if not ids:
            return {}

        # Consulta 1: la fecha de publicación de cada evento, para saber dónde
        # cae su ventana. Sin esto habría que traer los eventos otra vez.
        publicados = {
            eid: as_aware(creado)
            for eid, creado in db.query(Event.id, Event.created_at).filter(
                Event.id.in_(ids)
            ).all()
        }

        # Consultas 2 y 3: quién dio me gusta y quién guardó, con su fecha.
        #
        # Se traen los pares (evento, usuario, cuándo) y el conjunto se hace en
        # Python. Podría hacerse en SQL con un UNION y un COUNT DISTINCT, pero la
        # ventana depende de `created_at` de cada evento y expresar eso en SQL
        # portable entre SQLite y PostgreSQL cuesta más de lo que ahorra: son dos
        # recorridos sobre unos miles de filas.
        # Las dos tablas hermanas llaman distinto a la misma cosa: `EventLike`
        # tiene `created_at` y `SavedEvent` tiene `saved_at`. No se renombra
        # aquí —sería una migración por un detalle cosmético— pero hay que
        # nombrarlo explícitamente o el código de arriba se rompe en silencio el
        # día que alguien añada una tercera tabla.
        personas: Dict[int, set] = {}
        for modelo, columna_fecha in ((EventLike, EventLike.created_at),
                                      (SavedEvent, SavedEvent.saved_at)):
            filas = db.query(
                modelo.event_id, modelo.user_id, columna_fecha
            ).filter(modelo.event_id.in_(ids)).all()
            for eid, uid, cuando in filas:
                publicado = publicados.get(eid)
                cuando = as_aware(cuando)
                if publicado is None or cuando is None:
                    continue
                if cuando <= publicado + timedelta(days=VENTANA_INTERES_DIAS):
                    personas.setdefault(eid, set()).add(uid)

        return {eid: len(us) for eid, us in personas.items()}

    @staticmethod
    def interes_de_evento(db: Session, event_id: int) -> int:
        """`interes_7d` de un evento. Atajo sobre la versión por lotes."""
        return AnalyticsService.interes_de_eventos(db, [event_id]).get(event_id, 0)

    @staticmethod
    def resumen_de_evento(db: Session, event_id: int) -> dict:
        """
        Todo lo que se le puede decir a un organizador sobre su evento.

        `interes_7d` es el proxy comparable; el resto son las cifras en crudo, que
        sirven para la pantalla pero **no** para entrenar ni para comparar entre
        eventos de distinta edad.
        """
        def contar(modelo):
            return db.query(func.count(modelo.id)).filter(
                modelo.event_id == event_id
            ).scalar() or 0

        dijeron = db.query(func.count(Attendance.id)).filter(
            Attendance.event_id == event_id,
            Attendance.estado.in_((DIJO_QUE_IBA, CONFIRMADO_EN_PUERTA)),
        ).scalar() or 0
        cancelaron = db.query(func.count(Attendance.id)).filter(
            Attendance.event_id == event_id, Attendance.estado == CANCELO
        ).scalar() or 0
        nota = db.query(func.avg(Review.rating)).filter(
            Review.event_id == event_id
        ).scalar()

        return {
            "event_id": event_id,
            # El proxy. Es el único número de aquí que se puede comparar entre
            # eventos y el único que ve el modelo.
            "interes_7d": AnalyticsService.interes_de_evento(db, event_id),
            "ventana_dias": VENTANA_INTERES_DIAS,
            # Crudos, para la pantalla.
            "me_gusta": contar(EventLike),
            "guardados": contar(SavedEvent),
            # Se enseña aparte y con su nombre: son preguntas, no opiniones, y no
            # entran en el proxy.
            "preguntas": contar(Comment),
            "dijeron_que_iran": dijeron,
            "cancelaron": cancelaron,
            "confirmados_en_puerta": db.query(func.count(Attendance.id)).filter(
                Attendance.event_id == event_id,
                Attendance.estado == CONFIRMADO_EN_PUERTA,
            ).scalar() or 0,
            "resenas": contar(Review),
            "nota_media": round(float(nota), 2) if nota is not None else None,
        }

    @staticmethod
    def detalle_de_eventos(db: Session, event_ids: Iterable[int]) -> Dict[int, dict]:
        """
        Guardados, reseñas y nota media de varios eventos, **en dos consultas**.

        Existe por la misma razón que `interes_de_eventos`: el panel del
        organizador enseña una fila por evento, y pedir estas cifras evento a
        evento serían 2N consultas — con trece eventos, veintiséis viajes a la
        base para pintar una lista. Aquí son dos, agrupadas, sea cual sea el
        número de eventos.

        No incluye `interes_7d` a propósito: ese tiene su propio método porque
        lleva ventana temporal y es el único de estas cifras que el modelo ve.
        Mezclarlos aquí invitaría a usar los crudos para entrenar.
        """
        ids = list(event_ids)
        if not ids:
            return {}

        guardados = dict(
            db.query(SavedEvent.event_id, func.count(SavedEvent.id))
            .filter(SavedEvent.event_id.in_(ids))
            .group_by(SavedEvent.event_id)
            .all()
        )
        resenas = {
            fila[0]: (fila[1], fila[2])
            for fila in db.query(
                Review.event_id, func.count(Review.id), func.avg(Review.rating)
            ).filter(Review.event_id.in_(ids)).group_by(Review.event_id).all()
        }

        salida = {}
        for i in ids:
            cuantas, nota = resenas.get(i, (0, None))
            salida[i] = {
                "guardados": guardados.get(i, 0),
                "resenas": cuantas,
                "nota_media": round(float(nota), 2) if nota is not None else None,
            }
        return salida

    @staticmethod
    def resumen_de_organizador(db: Session, organizer_id: int) -> dict:
        """
        Las cifras de un organizador sobre sus propios eventos.

        La comparación que se ofrece es **contra sus propios eventos anteriores**,
        no contra otros organizadores. Compararlo con alguien que tiene cinco mil
        seguidores no le informa de nada y solo le dice que es pequeño, que ya lo
        sabe.
        """
        eventos = db.query(Event.id, Event.name, Event.date).filter(
            Event.organizer_id == organizer_id, Event.deleted_at.is_(None)
        ).all()
        ids = [e.id for e in eventos]
        interes = AnalyticsService.interes_de_eventos(db, ids)
        # Los crudos por evento, para que la lista del panel no tenga que pedir
        # una petición por fila. Dos consultas agrupadas, no 2N.
        crudos = AnalyticsService.detalle_de_eventos(db, ids)
        valores = [interes.get(i, 0) for i in ids]

        return {
            "organizer_id": organizer_id,
            "eventos": len(ids),
            "interes_medio": round(sum(valores) / len(valores), 2) if valores else 0.0,
            "interes_mejor_evento": max(valores) if valores else 0,
            "ventana_dias": VENTANA_INTERES_DIAS,
            "detalle": [
                {
                    "event_id": e.id,
                    "nombre": e.name,
                    "fecha": e.date,
                    "interes_7d": interes.get(e.id, 0),
                    **crudos.get(e.id, {"guardados": 0, "resenas": 0, "nota_media": None}),
                }
                for e in sorted(eventos, key=lambda x: x.date, reverse=True)
            ],
        }
