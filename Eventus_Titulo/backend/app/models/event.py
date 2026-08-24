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

    # ------------------------------------------------------------------
    # Cuándo termina
    # ------------------------------------------------------------------
    # Nullable, y su ausencia **significa algo**: «no se ha declarado hora de
    # término». `formato.js` ya lo trata así —enseña solo la hora de inicio, y
    # para saber si algo pasó usa la medianoche de su día— así que un evento sin
    # esto sigue funcionando entero.
    #
    # Hacía falta por dos cosas concretas que hoy se responden mal:
    #
    #   - `yaPaso()` decide si se ofrece «Voy a ir» y si se puede reseñar. Sin
    #     hora de término, un festival de tres días se comportaba como si acabara
    #     la medianoche del primero.
    #   - Y el docstring de `review_service._evento_reseñable` dice «ya ocurrió»
    #     mientras comprueba `date > utcnow()`, o sea el inicio. Las dos frases
    #     coincidían por accidente **porque no había fecha de fin**; ahora que la
    #     hay, hay que decidir cuál de las dos se quiere. La regla acordada sigue
    #     siendo la del inicio (ver `eventos/resenar.js`), así que el servicio no
    #     cambia — pero ya no es un accidente, es una decisión.
    ends_at = Column(DateTime(timezone=True), nullable=True)

    # ------------------------------------------------------------------
    # Cuánto cuesta entrar
    # ------------------------------------------------------------------
    # Tres columnas y no una, porque hay tres formas de cobrar y se distinguen:
    # gratis, un valor fijo, o un rango. Un valor fijo se guarda con el mínimo y
    # el máximo iguales.
    #
    # `is_free` es un booleano aparte y no «precio 0» a propósito: cero puede
    # significar «gratis» o «todavía no lo he puesto», y esa diferencia es la que
    # hace que la ficha pueda decir «Gratis» en vez de «Valor no declarado». Que
    # algo sea gratis tiene que ser una afirmación de alguien, no la ausencia de
    # un dato.
    #
    # Los tres admiten nulo porque los 373 eventos ya sembrados no los tienen, y
    # `entrada()` en `formato.js` responde «Valor no declarado» ante la ausencia
    # — que es la verdad y no un error.
    is_free = Column(Boolean, nullable=True)
    price_min = Column(Integer, nullable=True)
    price_max = Column(Integer, nullable=True)
    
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

    # Las imágenes, ordenadas: la primera es la portada.
    #
    # `cascade="all, delete-orphan"` y no un borrado en cascada de la base, porque
    # los eventos **no se borran** —se dan de baja con `deleted_at`— así que la
    # cascada solo actúa cuando se borra una fila de verdad, en un script o una
    # limpieza. Y ahí sí tiene que llevarse las filas de imágenes, porque una
    # imagen de un evento que ya no existe no le sirve a nadie.
    #
    # Los **archivos** en disco no los borra esto: eso lo hace el servicio, que es
    # quien sabe de disco. Una cascada de SQLAlchemy no toca el sistema de
    # ficheros y creer que sí es cómo se dejan huérfanos.
    imagenes = relationship(
        "EventImage",
        back_populates="evento",
        cascade="all, delete-orphan",
        order_by="EventImage.orden",
    )
    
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