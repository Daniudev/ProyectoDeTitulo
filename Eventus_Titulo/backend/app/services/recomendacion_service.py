"""
Qué ofrecerle a alguien, y por qué.

------------------------------------------------------------------------
Los intereses **se deducen, no se preguntan**
------------------------------------------------------------------------
No hay tabla de intereses ni pantalla donde elegirlos: los intereses de una
persona son **las categorías de lo que ha dado me gusta, ha guardado o ha dicho
que iría**. Es la decisión de Daniel del 24 de agosto de 2026 y tiene tres
ventajas que conviene tener escritas para la defensa:

  1. **No hay formulario que rellenar**, y por tanto no hay formulario que
     saltarse. Un selector de categorías al registrarse lo salta la mayoría, y
     entonces el recomendador se queda sin nada con lo que trabajar justo para
     quien acaba de llegar.
  2. **Es la misma señal que va a usar el modelo** de las semanas 7-9. Lo que se
     construye aquí no es un apaño para una pantalla: es la tabla de rasgos por
     usuario, calculada con las tablas que ya existen.
  3. **No puede quedar desactualizada.** Un interés declarado en marzo sigue
     diciendo marzo; esto dice lo de las últimas semanas.

Y lo que cuesta, dicho igual de claro: **una cuenta nueva no tiene intereses**, y
por tanto no recibe recomendación. Eso no es un fallo que haya que rellenar con lo
más popular — es la respuesta honesta, y encaja con la regla del prototipo de que
si nada coincide no hay tarjeta. El recomendador aparece cuando hay con qué
recomendar.

------------------------------------------------------------------------
Las tres señales pesan distinto, y no es arbitrario
------------------------------------------------------------------------
Un «me gusta» cuesta un toque. Guardar dice «quiero volver a esto». Decir que vas
compromete tu tarde. Son tres grados del mismo interés y contarlos igual sería
tirar la información que los separa:

    me gusta  1     guardar  2     voy a ir  3

No están calibrados contra nada —no hay con qué todavía— así que son un orden y no
una medida. El día que haya datos de uso real, estos tres números son lo primero
que hay que ajustar, y por eso están aquí arriba y no repartidos por el código.
"""
from typing import Dict, List

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.attendance import Attendance, CONFIRMADO_EN_PUERTA, DIJO_QUE_IBA
from app.models.category import Category
from app.models.event import Event
from app.models.like import EventLike
from app.models.saved_event import SavedEvent

# Ver la nota de cabecera: un orden, no una medida calibrada.
PESO_ME_GUSTA = 1
PESO_GUARDADO = 2
PESO_ASISTENCIA = 3

# Por debajo de esto una categoría no cuenta como interés.
#
# Uno solo no es un gusto: es haber pulsado algo. Con el umbral en 1, alguien que
# curioseó un evento de deportes recibiría recomendaciones de deportes para
# siempre, y el «porqué» de la tarjeta sonaría a invención — que es justo lo que
# hace que una recomendación deje de creerse.
PESO_MINIMO = 2


class RecomendacionService:
    """Los intereses de una persona, deducidos de lo que ha hecho."""

    @staticmethod
    def intereses(db: Session, user_id: int) -> List[dict]:
        """
        `[{category_id, category_name, peso}]`, de más a menos.

        **Tres consultas agrupadas y no una por categoría.** Es la misma regla que
        `analytics_service.interes_de_eventos`: con ocho categorías, una consulta
        por categoría son veinticuatro viajes a la base para responder algo que
        cabe en tres.
        """
        pesos: Dict[int, int] = {}

        def sumar(modelo, peso, filtro=None):
            q = (
                db.query(Event.category_id, func.count(modelo.id))
                .join(Event, Event.id == modelo.event_id)
                .filter(modelo.user_id == user_id, Event.deleted_at.is_(None))
            )
            if filtro is not None:
                q = q.filter(filtro)
            for category_id, cuantos in q.group_by(Event.category_id).all():
                if category_id is None:
                    continue
                pesos[category_id] = pesos.get(category_id, 0) + cuantos * peso

        sumar(EventLike, PESO_ME_GUSTA)
        sumar(SavedEvent, PESO_GUARDADO)
        # Quien dijo que iba y quien además se confirmó en puerta. **Nunca quien
        # canceló**: una cancelación es señal, pero de lo contrario, y contarla
        # como interés diría que a alguien le gusta lo que decidió no hacer.
        sumar(
            Attendance,
            PESO_ASISTENCIA,
            Attendance.estado.in_((DIJO_QUE_IBA, CONFIRMADO_EN_PUERTA)),
        )

        if not pesos:
            return []

        etiquetas = {
            c.id: c.name
            for c in db.query(Category).filter(Category.id.in_(pesos.keys())).all()
        }

        return sorted(
            (
                {
                    "category_id": cid,
                    "category_name": etiquetas.get(cid),
                    "peso": peso,
                }
                for cid, peso in pesos.items()
                if peso >= PESO_MINIMO
            ),
            key=lambda x: -x["peso"],
        )
