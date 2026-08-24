"""
Modelo de Reseña.

**No existía, y su ausencia no estaba anotada en ninguna parte.** El prototipo
lleva reseñas desde hace tres sesiones, el text mining entero se apoya en ellas y
el checklist de desarrollo solo listaba el RSVP como migración pendiente. Se
verificó leyendo los modelos: eran `category, comment, event, like, saved_event,
support_ticket, user`. Ni aquí ni en el legacy Django hay nada con `rating`.

Sin esta tabla no hay corpus, y sin corpus no hay componente de ML: es la
dependencia más importante de todo el proyecto y la que menos se veía.

------------------------------------------------------------------------
Reseña no es comentario, y por eso son dos tablas
------------------------------------------------------------------------
`Comment` ya existe y es otra cosa. Los comentarios de Eventus son **preguntas de
logística previas al evento** («¿se puede entrar con coche de bebé?», «¿a qué hora
abren las puertas?»). Analizar el sentimiento de una pregunta no mide nada, y un
número que lo aparente es peor que no tenerlo.

La reseña es opinión de después, con nota. Es la única materia sobre la que la
extracción de aspectos dice algo, y de ahí sale «lo que más se repite».

------------------------------------------------------------------------
`attended` se deriva, no se declara
------------------------------------------------------------------------
El sello «Asistió» es lo único que separa la opinión de alguien que estuvo de la
de alguien que pasaba por ahí, así que **no puede ser una casilla que marque quien
escribe**. Se calcula contra `Attendance`, y mientras no exista control de acceso
la respuesta honesta es «no verificado» para todos.

Por eso la nota del organizador se enseña en **dos cifras separadas** y no en una:
mezclarlas esconde justamente la diferencia que importa.
"""
from sqlalchemy import (
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.core.database import Base

from app.models.attendance import CONFIRMADO_EN_PUERTA


class Review(Base):
    """Una opinión sobre un evento que ya ocurrió."""

    __tablename__ = "reviews"

    id = Column(Integer, primary_key=True, index=True)

    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    event_id = Column(Integer, ForeignKey("events.id"), nullable=False, index=True)

    # De 1 a 5. La restricción va en la base y no solo en el validador: un 7
    # metido por un script de carga rompería todas las medias sin avisar, y las
    # medias son lo que se enseña.
    rating = Column(Integer, nullable=False)
    texto = Column(Text, nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    user = relationship("User", backref="reviews")
    event = relationship("Event", backref="reviews")

    __table_args__ = (
        # Una reseña por persona y evento. Diez reseñas de la misma persona
        # moverían la media de un evento a voluntad.
        UniqueConstraint("user_id", "event_id", name="unique_user_event_review"),
        CheckConstraint("rating >= 1 AND rating <= 5", name="rating_entre_1_y_5"),
    )

    @property
    def attended(self):
        """
        Si quien la escribió tiene asistencia **confirmada** en ese evento.

        Se deriva de `Attendance` en vez de guardarse aquí, y no es una
        preferencia de estilo: un campo copiado se queda viejo. Si alguien
        reseñara antes de pasar por la puerta y confirmara después, un booleano
        escrito en el momento de reseñar diría «no asistió» para siempre.
        """
        for a in getattr(self.user, "attendances", []) or []:
            if a.event_id == self.event_id:
                return a.estado == CONFIRMADO_EN_PUERTA
        return False

    def __repr__(self):
        return f"<Review(event_id={self.event_id}, rating={self.rating})>"
