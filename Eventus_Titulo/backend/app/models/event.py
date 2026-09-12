"""
Modelo de Evento - Corazón del sistema Eventus-NG
Basado en el modelo Event del sistema legacy
"""
from sqlalchemy import Column, Integer, String, Text, DateTime, Float, Boolean, ForeignKey
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.core.database import Base

# ------------------------------------------------------------------------------
# Los estados de un evento
# ------------------------------------------------------------------------------
# Un evento **no se publica solo por estar creado**, y esto es una decisión de
# Daniel del 24 de agosto de 2026 con un motivo legal detrás. Conviene tenerlo
# entero por escrito, porque es de lo que se defiende en la evaluación:
#
# Hay **dos validaciones distintas** y responden a preguntas distintas:
#
#   1. **¿Esta persona o empresa existe legalmente?** Se pregunta una vez, por
#      cuenta, con el RUT —de persona natural o de empresa— y los antecedentes que
#      lo respalden. Eso es `become-organizer` más `POST /users/{id}/acreditar`, y
#      ya estaba hecho.
#
#   2. **¿Puede hacer ESTE evento en ESE lugar?** Se pregunta **por evento**, y no
#      la responde el RUT: la responde el contrato de arriendo del recinto, el
#      certificado de la municipalidad, o el permiso de la junta de vecinos cuando
#      el evento es gratuito.
#
# Confundir las dos —que es lo que hacía este modelo hasta hoy— significa que un
# organizador acreditado puede anunciar un evento en cualquier sitio que se le
# antoje. Y el daño no es abstracto: alguien va, no hay nada, y el riesgo lo
# corrió quien confió en la plataforma. Por eso los documentos y los plazos de
# aprobación existen para **cada caso**, dentro del marco legal chileno.
#
# Cuatro estados, y cada uno hace falta:
#
#   borrador     creado, con sus archivos por adjuntar. No es público y no está en
#                la cola de nadie. Existe porque las imágenes y los documentos se
#                suben contra un `id`, así que el evento tiene que existir antes
#                que ellos.
#   en_revision  entregado. No es público. Está en la cola del administrador.
#   publicado    aprobado. Es el único estado que sale en el mapa y en la búsqueda.
#   rechazado    no cumple. No es público, y lleva escrito el motivo — un rechazo
#                sin motivo obliga a adivinar qué corregir, y se vuelve a entregar
#                lo mismo.
BORRADOR = "borrador"
EN_REVISION = "en_revision"
PUBLICADO = "publicado"
RECHAZADO = "rechazado"

ESTADOS = (BORRADOR, EN_REVISION, PUBLICADO, RECHAZADO)

# Cuánto tiempo tiene un organizador para corregir un evento rechazado.
#
# ------------------------------------------------------------------------
# Por qué 15 y no los 2-5 días hábiles de la revisión
# ------------------------------------------------------------------------
# No son la misma espera. El plazo de revisión lo cumple el equipo, que solo
# tiene que abrir un archivo y decidir. Este lo cumple el organizador, y lo que
# le pedimos casi siempre está fuera de la aplicación: un certificado de la
# municipalidad, un contrato del recinto, la firma de una junta de vecinos. Eso
# no se consigue en dos días.
#
# Decisión de Daniel del 11 de septiembre de 2026. Corridos y no hábiles, que es
# como cuenta quien está esperando.
DIAS_DE_GRACIA = 15

# Los que **no** se ven en el mapa ni en la búsqueda. Se escribe así, por
# exclusión, y no como «los que sí»: el día que se añada un estado nuevo, lo
# seguro es que no sea público hasta que alguien lo decida.
NO_PUBLICOS = (BORRADOR, EN_REVISION, RECHAZADO)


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
    # En qué estado está: ver la nota de cabecera
    # ------------------------------------------------------------------
    # Indexada porque **todas** las consultas públicas filtran por ella: es la
    # columna más leída de la tabla después de `date`.
    #
    # Con `default` en `borrador` a propósito. Si el defecto fuera `publicado`, un
    # `Event(...)` construido en cualquier sitio —un script, una prueba, una
    # importación— entraría al mapa sin haber pasado por nada. El defecto tiene que
    # ser el estado que no se ve.
    estado = Column(String(20), nullable=False, default=BORRADOR, index=True)

    # Cuándo se **entregó** a revisión.
    #
    # No es lo mismo que `created_at` y la diferencia no es pequeña: un evento
    # creado hace un mes y entregado ayer lleva un día esperando, no treinta.
    #
    # Existe porque al organizador se le prometen 2 a 5 días hábiles de respuesta,
    # y sin esta fecha esa promesa no se puede medir: el panel del equipo tendría
    # que calcular la espera sobre la creación, y avisaría de «fuera de plazo»
    # cuando no toca. Una alarma que salta sin motivo deja de mirarse, que es peor
    # que no tenerla.
    #
    # Se pone **cada vez** que se entrega, no solo la primera: un evento rechazado
    # que se corrige y se vuelve a entregar empieza a esperar de nuevo, y un
    # evento publicado que cambia de fecha o de lugar vuelve a la cola igual que
    # uno nuevo.
    enviado_a_revision_at = Column(DateTime(timezone=True), nullable=True)

    # Cuándo se resolvió la revisión, y por qué si fue un no.
    #
    # El motivo es obligatorio al rechazar y se comprueba en el servicio: un
    # rechazo sin motivo obliga a adivinar qué corregir, y lo que se corrige a
    # ciegas se vuelve a entregar igual. Es trabajo doble para las dos partes.
    revisado_at = Column(DateTime(timezone=True), nullable=True)
    motivo_rechazo = Column(String(500), nullable=True)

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
    # ------------------------------------------------------------------
    # Sembrado por el generador del recomendador, no publicado por nadie
    # ------------------------------------------------------------------
    # Los 1.500 eventos del dataset sintético viven en su propia base, así que
    # esta columna puede parecer redundante. No lo es, y lo que compra es una
    # frase en pantalla: *«esta recomendación está alimentada con 1.412 eventos
    # sembrados y 6 reales»*.
    #
    # Sin la marca, esa frase no se puede escribir, y sin esa frase la pantalla
    # presenta como historia de la ciudad algo que en su mayoría se generó. Decir
    # con qué está alimentada una recomendación **es parte de la recomendación**:
    # un organizador que ve «6 reales» sabe cuánto fiarse, y uno que no lo ve
    # tiene que confiar a ciegas.
    #
    # Indexada porque `_consulta_base` la filtra en todas las consultas públicas,
    # que son casi todas.
    es_sintetico = Column(Boolean, nullable=False, default=False, index=True)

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

    # Los permisos que habilitan el evento en su lugar. Ver
    # `models/event_document.py`: responden una pregunta distinta de la que
    # responde el RUT de la cuenta.
    documentos = relationship(
        "EventDocument",
        back_populates="evento",
        cascade="all, delete-orphan",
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

    @property
    def plazo_para_corregir(self):
        """
        Hasta cuándo se puede corregir un evento rechazado. `None` si no lo está.

        **Se deriva, no se guarda**, y no es solo por ahorrar una columna: en este
        proyecto no hay tareas programadas —ni cron, ni cola de trabajos— así que
        nada puede «vencer» solo mientras nadie mira. Un campo con el plazo
        escrito necesitaría que alguien lo revisara para que significara algo.
        Calculado al leer, el plazo está vencido en el momento en que lo está,
        sin que nadie tenga que pasar por aquí.

        Es la misma forma que `is_past`, y por el mismo motivo.
        """
        if self.estado != RECHAZADO or self.revisado_at is None:
            return None
        from datetime import timedelta
        from app.core.time import as_aware
        return as_aware(self.revisado_at) + timedelta(days=DIAS_DE_GRACIA)

    @property
    def plazo_vencido(self):
        """
        Si se acabó el tiempo de corregirlo.

        Al vencer **no pasa nada en los datos**: el evento se queda rechazado, que
        ya es invisible y contable. Lo decidió así Daniel, y es coherente con no
        borrar nada — las filas de un evento rechazado siguen sirviendo al
        análisis aunque nadie las vaya a mirar en pantalla. Lo único que cambia es
        lo que dicen las pantallas.
        """
        plazo = self.plazo_para_corregir
        if plazo is None:
            return False
        from app.core.time import utcnow
        return utcnow() > plazo