"""
Modelo de Asistencia — el RSVP.

Es la pieza estructural que faltaba, y de la que cuelgan tres cosas a la vez:

  1. El sello «Asistió» de las reseñas. Hoy en el prototipo es un campo sembrado
     a mano; con esto pasa a derivarse de un hecho.
  2. Una magnitud de resultado para el organizador. Sin esto, su panel solo puede
     hablar de interés previo (guardados, me gusta) y de opinión posterior
     (reseñas), nunca de cuánta gente fue.
  3. Valor para quien asiste, que es lo que justifica que confirme: recordatorios
     de algo que dijo que iba a hacer.

------------------------------------------------------------------------
El campo `estado` nace con dos valores aunque solo se use uno
------------------------------------------------------------------------
`dijo_que_iba` es lo que la aplicación puede registrar hoy: una intención
declarada. `confirmado_en_puerta` es lo que registraría un control de acceso
—QR o código— que **no está en el alcance de este proyecto**.

Existe desde el primer día a propósito. La decisión de diseño sobre reseñas dice
que el sello «se sostiene hoy y se refuerza cuando exista el RSVP, sin
rehacerse», y lo mismo vale un nivel más abajo: si el modelo naciera con un
booleano `va_a_ir`, el día que existiera el control de acceso habría que migrar
la tabla y todo lo que lee de ella. Con un estado, solo se empieza a escribir un
valor nuevo.

------------------------------------------------------------------------
Y lo que hay que decir en pantalla
------------------------------------------------------------------------
Una intención declarada **sobreestima siempre**: quien dice que va no siempre va,
y eso no es fraude, es lo normal. Así que esta tabla se llama en la interfaz
«dijeron que irán» y nunca «asistentes». Si un organizador monta la logística de
su evento con este número como si fuera aforo comprometido, la pantalla le habrá
hecho daño.
"""
from sqlalchemy import Column, Integer, String, DateTime, ForeignKey, UniqueConstraint
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.core.database import Base

# Los estados posibles, como constantes y no como cadenas sueltas por el código:
# una errata en un literal repartido por cinco archivos no falla, solo deja de
# contar.
DIJO_QUE_IBA = "dijo_que_iba"
CONFIRMADO_EN_PUERTA = "confirmado_en_puerta"
CANCELO = "cancelo"

ESTADOS = (DIJO_QUE_IBA, CONFIRMADO_EN_PUERTA, CANCELO)


class Attendance(Base):
    """
    Una persona y un evento al que dijo que iría.

    Es la misma forma que `EventLike` y `SavedEvent` —par de claves ajenas,
    restricción de unicidad y marca de tiempo— porque es el mismo tipo de cosa:
    el registro de un hecho entre un usuario y un evento. Mantener la forma hace
    que los conteos y los endpoints se escriban igual.
    """

    __tablename__ = "attendances"

    id = Column(Integer, primary_key=True, index=True)

    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    event_id = Column(Integer, ForeignKey("events.id"), nullable=False)

    estado = Column(String(32), nullable=False, default=DIJO_QUE_IBA, index=True)

    # Cuándo lo dijo. Sirve para dos cosas: saber cuánta antelación lleva el
    # interés de un evento, y poder distinguir a quien confirmó hace un mes de
    # quien lo hizo esta mañana.
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    # Cuándo cambió de estado. Con el control de acceso, esta es la hora de
    # entrada.
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    user = relationship("User", backref="attendances")
    event = relationship("Event", backref="attendances")

    # Una fila por persona y evento. Sin esto, pulsar dos veces «voy a ir»
    # contaría dos personas, que es como se infla un número sin querer.
    __table_args__ = (
        UniqueConstraint("user_id", "event_id", name="unique_user_event_attendance"),
    )

    @property
    def asistio(self):
        """
        Si esta persona **estuvo** en el evento.

        Solo es verdad con confirmación en puerta. Mientras el control de acceso
        no exista, esto devuelve `False` para todo el mundo, y eso es correcto:
        la alternativa —dar por asistido a quien dijo que iba— convertiría una
        intención en un hecho, que es justamente la mentira que este modelo
        existe para no tener que contar.
        """
        return self.estado == CONFIRMADO_EN_PUERTA

    def __repr__(self):
        return (
            f"<Attendance(user_id={self.user_id}, event_id={self.event_id}, "
            f"estado='{self.estado}')>"
        )
