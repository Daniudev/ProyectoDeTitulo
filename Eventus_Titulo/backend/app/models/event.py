"""
Modelo de Evento - Corazón del sistema Eventus-NG
Basado en el modelo Event del sistema legacy
"""
from sqlalchemy import Column, Integer, String, Text, DateTime, Float, Boolean, ForeignKey
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.core.database import Base

class Event(Base):
    """
    Modelo principal de Evento
    """
    __tablename__ = "events"

    # Campos básicos
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(200), nullable=False, index=True)
    description = Column(Text, nullable=False)
    date = Column(DateTime(timezone=True), nullable=False, index=True)
    location = Column(String(200), nullable=False)
    
    # Geolocalización
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    
    # Imagen del evento
    image_url = Column(String(500), nullable=True)  # URL de la imagen
    
    # Capacidad
    max_attendees = Column(Integer, nullable=True)  # NULL = capacidad ilimitada
    
    # Relaciones
    # Obligatoria en la base y no solo en el schema: así el estado «evento sin
    # categoría» es imposible, no solo improbable. Un evento huérfano de
    # categoría pierde ícono y color en el mapa, y no hay forma de reconstruir
    # cuál tenía.
    category_id = Column(Integer, ForeignKey("categories.id"), nullable=False)
    organizer_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    
    # Timestamps
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    # Si este evento se pagó: entra al mapa antes y sube en las listas.
    #
    # Es del evento y no de la cuenta porque se compra por evento. Un organizador
    # del plan gratuito puede destacar uno concreto sin suscribirse; uno del plan
    # productora los tiene todos destacados.
    #
    # Lo que NO cambia nunca es que el evento aparezca: pagar compra **antes** y
    # **más arriba**, nunca **existir**. Ver `app/core/planes.py`.
    destacado = Column(Boolean, nullable=False, default=False, index=True)

    # ------------------------------------------------------------------
    # El anuncio: lo que el organizador escribe y elige cuando promociona
    # ------------------------------------------------------------------
    # **Van aparte de `destacado` a propósito, y es una decisión del prototipo que
    # conviene no deshacer:** apagar la promoción y volver a encenderla no debe
    # borrar el texto que alguien escribió. Si el gancho viviera dentro del propio
    # `destacado` —o se limpiara al apagarlo— un clic de más costaría el anuncio
    # entero.
    #
    # El gancho es del organizador **porque el anuncio es suyo**. La descripción
    # del evento está escrita para que alguien decida si va; un anuncio está
    # escrito para que alguien se detenga. Son dos textos distintos, y obligar a
    # que sean el mismo hacía que el anuncio sonara a ficha técnica.
    #
    # Lo que NO elige es el rótulo «Promocionado», que va siempre y en el mismo
    # sitio. Ahí acaba lo que se compra.
    #
    # 140 caracteres, y el límite se dice antes de llegar a él y no cuando el
    # campo deja de aceptar letras. Vacío significa «usa la descripción del
    # evento», que es lo que hace `recomendar.js`: un gancho en blanco no debe
    # tapar la descripción.
    anuncio_gancho = Column(String(140), nullable=True)

    # Qué imagen se ve en el anuncio. Con una sola imagen por evento no hay entre
    # qué elegir todavía, así que hoy es casi siempre nulo; se guarda igual porque
    # el día que un evento tenga varias, esta columna es la respuesta y no hay que
    # migrar nada.
    anuncio_imagen = Column(String(500), nullable=True)

    # Borrado suave: cuándo lo dio de baja el organizador. NULL = vigente.
    #
    # Es una fecha y no un booleano porque un booleano solo dice "sí"; la fecha
    # dice además cuándo, que es lo que permite distinguir un evento retirado
    # antes de ocurrir de uno retirado después, y eso importa para el ML.
    #
    # La decisión de fondo (Daniel, 23 ago 2026) es que de la base no se borra
    # nada: los likes, guardados, comentarios y RSVP que la gente dejó en un
    # evento son la materia con la que se entrena el modelo, y borrar el evento
    # se los llevaba por delante. Un borrado real sigue siendo posible desde un
    # script o una limpieza administrativa; lo que ya no ocurre es que pase sin
    # querer al pulsar un botón.
    deleted_at = Column(DateTime(timezone=True), nullable=True, index=True)
    
    # Relaciones con otros modelos
    category = relationship("Category", backref="events")
    organizer = relationship("User", foreign_keys=[organizer_id], backref="organized_events")
    
    # Relaciones many-to-many (las crearemos después)
    # likes = relationship("User", secondary="event_likes", backref="liked_events")
    # saved_by = relationship("User", secondary="event_saves", backref="saved_events")
    # comments = relationship("Comment", backref="event")

    def __repr__(self):
        return f"<Event(id={self.id}, name='{self.name}', date='{self.date}')>"
    
    @property
    def is_past(self):
        """Verificar si el evento ya pasó"""
        from app.core.time import as_aware, utcnow
        return as_aware(self.date) < utcnow()

    @property
    def is_deleted(self):
        """Si el organizador lo dio de baja."""
        return self.deleted_at is not None