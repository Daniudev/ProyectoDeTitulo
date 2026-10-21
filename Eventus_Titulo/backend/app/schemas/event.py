from pydantic import BaseModel, validator, Field
from typing import List, Optional
from datetime import datetime, timezone
from app.schemas.category import CategoryResponse
from app.schemas.user import UsuarioPublico
from app.schemas.fechas import FechaUTC, FechaUTCOpcional
from app.models.event import PUBLICADO


class EventBase(BaseModel):
    """Campos base sin validaciones — usado por schemas de respuesta."""
    name: str
    description: str
    date: FechaUTC
    location: str
    latitude: float
    longitude: float
    max_attendees: Optional[int] = None
    category_id: Optional[int] = None


class EventCreate(BaseModel):
    """Schema de entrada para crear evento, con validaciones completas."""
    name: str = Field(..., min_length=5, max_length=200)
    description: str = Field(..., min_length=20)
    date: FechaUTC
    location: str = Field(..., min_length=5, max_length=200)
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)
    max_attendees: Optional[int] = Field(None, gt=0)
    # Obligatoria. La categoría gobierna el ícono y el color del pin en el mapa,
    # el filtro de la barra de búsqueda y es una de las variables del modelo de
    # ML, así que un evento sin ella es un evento a medias: aparece en el mapa
    # con un color calculado por hash y no se puede filtrar.
    category_id: int = Field(..., gt=0)
    image_url: Optional[str] = None

    # ------------------------------------------------------------------
    # Cuándo termina y cuánto cuesta
    # ------------------------------------------------------------------
    # Todos opcionales, y su ausencia significa «no declarado» y no un valor por
    # defecto. Ver las notas del modelo: `is_free` es un booleano y no «precio 0»
    # porque cero puede querer decir gratis o «no lo he puesto todavía», y esa
    # diferencia es la que permite que la ficha diga «Gratis» en vez de «Valor no
    # declarado».
    ends_at: FechaUTCOpcional = None
    is_free: Optional[bool] = None
    price_min: Optional[int] = Field(None, ge=0)
    price_max: Optional[int] = Field(None, ge=0)

    @validator('date')
    def validate_future_date(cls, v):
        if v <= datetime.now(timezone.utc):
            raise ValueError('La fecha del evento debe ser en el futuro')
        return v

    @validator('name')
    def validate_name(cls, v):
        # El nombre del evento es del organizador: se guarda como lo escribió.
        # Un `.title()` convertía «Festival de Verano en el Parque» en
        # «Festival De Verano En El Parque», y renombraba «FestivalGirl 2026».
        return v.strip()

    @validator('location')
    def validate_location(cls, v):
        return v.strip()

    @validator('image_url')
    def validate_image_url(cls, v):
        if v and not (v.startswith('http://') or v.startswith('https://')):
            raise ValueError('La URL de la imagen debe ser válida')
        return v

    @validator('ends_at')
    def validar_termino(cls, v, values):
        """
        Termina después de empezar.

        Sin esto se puede guardar un evento que acaba antes de comenzar, y eso no
        da un error en ninguna parte: `rango()` devuelve el par al revés,
        `yaPaso()` mira el segundo elemento y el evento aparece como terminado
        desde el momento de publicarlo. O sea que se publica y desaparece.
        """
        inicio = values.get('date')
        if v and inicio and v <= inicio:
            raise ValueError('El evento no puede terminar antes de empezar')
        return v

    @validator('price_max')
    def validar_rango_de_precio(cls, v, values):
        """
        El máximo no es menor que el mínimo.

        Y **no se corrige dando la vuelta al par**: un rango «de $20.000 a
        $8.000» probablemente sea un dedazo en una de las dos cifras, y ordenarlo
        en silencio publica un precio que su organizador no escribió. Se rechaza
        para que lo revise.
        """
        minimo = values.get('price_min')
        if v is not None and minimo is not None and v < minimo:
            raise ValueError('El valor máximo no puede ser menor que el mínimo')
        return v

    @validator('price_min', 'price_max')
    def validar_gratis_sin_precio(cls, v, values):
        """
        Gratis y con precio a la vez no es un estado válido.

        Es el error que esta pantalla tiene que hacer imposible: un evento de pago
        anunciado como gratis. Se comprueba aquí y no solo en el formulario, porque
        el formulario es una cortesía y esto es la regla.

        ------------------------------------------------------------------
        Va en los precios y no en `is_free`, y esto lo tuve mal
        ------------------------------------------------------------------
        Lo puse primero en `is_free` con un comentario que decía que los precios ya
        estaban en `values`. **Es al revés.** Un `validator` de pydantic v1 solo ve
        en `values` los campos declarados **antes** que él, y el orden aquí es
        `is_free, price_min, price_max`. Así que la comprobación no veía ningún
        precio y no comprobaba nada: probado, `{is_free: true, price_min: 8000}`
        devolvía 201.

        Es la peor clase de validación —la que existe, no da error y no valida—, y
        solo salió al medirla con una petición de verdad. Puesta en los precios, sí
        ve `is_free`, que se declara antes.
        """
        if v and values.get('is_free'):
            raise ValueError('Un evento gratuito no puede llevar precio')
        return v


class EventUpdate(BaseModel):
    """Schema de entrada para actualizar evento, con validaciones opcionales."""
    name: Optional[str] = Field(None, min_length=5, max_length=200)
    description: Optional[str] = Field(None, min_length=20)
    date: FechaUTCOpcional = None
    location: Optional[str] = Field(None, min_length=5, max_length=200)
    latitude: Optional[float] = Field(None, ge=-90, le=90)
    longitude: Optional[float] = Field(None, ge=-180, le=180)
    max_attendees: Optional[int] = Field(None, gt=0)
    category_id: Optional[int] = None
    image_url: Optional[str] = None
    # Los mismos cuatro que al crear. **Y tienen que ser los mismos**: es el mismo
    # formulario el que crea y edita, así que un campo que uno acepta y el otro
    # ignora vacía el dato al guardar, en silencio y por ese lado nada más.
    ends_at: FechaUTCOpcional = None
    is_free: Optional[bool] = None
    price_min: Optional[int] = Field(None, ge=0)
    price_max: Optional[int] = Field(None, ge=0)

    @validator('date')
    def validate_future_date(cls, v):
        if v and v <= datetime.now(timezone.utc):
            raise ValueError('La fecha del evento debe ser en el futuro')
        return v

    @validator('price_max')
    def validar_rango_de_precio(cls, v, values):
        """El máximo no es menor que el mínimo. Ver la nota de `EventCreate`."""
        minimo = values.get('price_min')
        if v is not None and minimo is not None and v < minimo:
            raise ValueError('El valor máximo no puede ser menor que el mínimo')
        return v

    @validator('price_min', 'price_max')
    def validar_gratis_sin_precio(cls, v, values):
        """
        Gratis y con precio a la vez no es un estado válido.

        En los precios y no en `is_free`, por el orden de declaración: ver la nota
        de `EventCreate`.

        Al editar tiene además un matiz: aquí solo se ve lo que llega en **esta**
        petición, así que marcar gratis sin mandar los precios pasa, y hay que
        limpiarlos en el servicio. Está hecho ahí, y anotado, porque un esquema no
        puede consultar la base.
        """
        if v and values.get('is_free'):
            raise ValueError('Un evento gratuito no puede llevar precio')
        return v

    @validator('name')
    def validate_name(cls, v):
        return v.strip() if v else v

    @validator('category_id')
    def validate_category_id(cls, v):
        # `dict(exclude_unset=True)` distingue «no lo mandé» de «lo mandé nulo».
        # Sin esto, un `{"category_id": null}` explícito llegaría a la base, que
        # tiene la columna como obligatoria, y saldría un 500 en vez de un 422.
        if v is None:
            raise ValueError('La categoría no puede quedar vacía')
        return v


class DocumentoDelEvento(BaseModel):
    """Un permiso que habilita el evento en su lugar."""
    id: int
    tipo: str
    nombre_original: str
    url: str
    created_at: FechaUTCOpcional = None

    class Config:
        from_attributes = True


class ResolverRevision(BaseModel):
    """
    La decisión del administrador sobre un evento en revisión.

    `motivo` es obligatorio al rechazar y se comprueba en el servicio, no solo
    aquí: un rechazo sin motivo obliga a adivinar qué corregir, y lo que se corrige
    a ciegas se vuelve a entregar igual.
    """
    aprobado: bool
    motivo: Optional[str] = Field(None, max_length=500)


class ImagenDelEvento(BaseModel):
    """Una imagen de un evento. La de `orden` 0 es la portada."""
    id: int
    url: str
    orden: int

    class Config:
        from_attributes = True


class ImagenesDelEvento(BaseModel):
    """
    Las imágenes de un evento, con su cupo.

    `limite` y `puede_subir` van en la respuesta para que la pantalla no tenga que
    conocer el catálogo de planes. Si lo calculara el cliente, habría dos copias de
    la regla de negocio y se contradirían el día que el precio cambie — que es la
    razón de que `planes.py` exista.
    """
    imagenes: List[ImagenDelEvento] = Field(default_factory=list)
    limite: int
    puede_subir: bool


class AnuncioDelEvento(BaseModel):
    """
    El anuncio de un evento promocionado: el gancho y qué imagen se ve.

    El gancho es del organizador **porque el anuncio es suyo**. La descripción del
    evento está escrita para que alguien decida si va; un anuncio está escrito
    para que alguien se detenga. Son dos textos distintos, y obligar a que sean el
    mismo hacía que el anuncio sonara a ficha técnica.

    Lo que no elige es el rótulo «Promocionado», que va siempre y en el mismo
    sitio. Ahí acaba lo que se compra.

    Los dos admiten nulo: vacío significa «usa la descripción del evento» y «usa
    su primera imagen», que es lo que hace `recomendar.js`.
    """
    gancho: Optional[str] = Field(None, max_length=140)
    imagen: Optional[str] = Field(None, max_length=500)


class EventResponse(EventBase):
    """Schema de respuesta — sin validaciones de negocio."""
    id: int
    organizer_id: int
    created_at: FechaUTC
    updated_at: FechaUTCOpcional = None
    image_url: Optional[str] = None
    destacado: bool = False
    # En qué estado está la revisión. **Solo `publicado` sale en el mapa y en la
    # búsqueda**: lo filtra `_consulta_base`, que es el único punto donde se decide
    # qué es visible. Va en la respuesta porque «Mis eventos» sí enseña los
    # propios, y ahí el estado es la información principal de cada fila.
    estado: str = PUBLICADO
    motivo_rechazo: Optional[str] = None
    enviado_a_revision_at: FechaUTCOpcional = None
    revisado_at: FechaUTCOpcional = None
    # Hasta cuándo se puede corregir un rechazado, y si ya se pasó. Derivados de
    # `revisado_at` en el modelo, no columnas: ver `Event.plazo_para_corregir`.
    # Viajan porque la pantalla del organizador tiene que poder decir cuánto le
    # queda, que es lo que convierte un «no» en algo accionable.
    plazo_para_corregir: FechaUTCOpcional = None
    plazo_vencido: bool = False
    # Las imágenes, ordenadas. La primera es la portada, y coincide con
    # `image_url` — que se queda porque es lo que leen los eventos sembrados y
    # todo lo portado. Ver la nota de `models/event_image.py`.
    imagenes: List[ImagenDelEvento] = Field(default_factory=list)
    # Cuándo termina y cuánto cuesta. Su ausencia significa «no declarado»:
    # `entrada()` en el frontend responde «Valor no declarado», que es la verdad.
    ends_at: FechaUTCOpcional = None
    is_free: Optional[bool] = None
    price_min: Optional[int] = None
    price_max: Optional[int] = None
    # El anuncio, para que la tarjeta de recomendación pueda usar el texto del
    # organizador en vez de la descripción del evento. Van en las dos respuestas
    # porque el recomendador de la apertura lee el listado, no la ficha.
    anuncio_gancho: Optional[str] = None
    anuncio_imagen: Optional[str] = None
    is_past: bool
    # Los permisos, **solo aquí y no en el listado**: son datos de un contrato y
    # de un tercero, así que no viajan en la respuesta que ve todo el mundo. Quien
    # los necesita es su dueño y quien revisa.
    documentos: List[DocumentoDelEvento] = Field(default_factory=list)
    category: Optional[CategoryResponse] = None
    # `UsuarioPublico` y no `UserResponse`: esta respuesta es pública y la
    # segunda incluía el email, el teléfono y el RUT del organizador. Ver la
    # nota de `UsuarioPublico` en `schemas/user.py`.
    organizer: Optional[UsuarioPublico] = None

    class Config:
        from_attributes = True


class EventResponseSimple(BaseModel):
    """Schema de respuesta simple — sin relaciones."""
    id: int
    name: str
    description: str
    date: FechaUTC
    location: str
    latitude: float
    longitude: float
    max_attendees: Optional[int] = None
    category_id: Optional[int] = None
    organizer_id: int
    image_url: Optional[str] = None
    created_at: FechaUTC
    destacado: bool = False
    # En qué estado está la revisión. **Solo `publicado` sale en el mapa y en la
    # búsqueda**: lo filtra `_consulta_base`, que es el único punto donde se decide
    # qué es visible. Va en la respuesta porque «Mis eventos» sí enseña los
    # propios, y ahí el estado es la información principal de cada fila.
    estado: str = PUBLICADO
    motivo_rechazo: Optional[str] = None
    enviado_a_revision_at: FechaUTCOpcional = None
    revisado_at: FechaUTCOpcional = None
    # Hasta cuándo se puede corregir un rechazado, y si ya se pasó. Derivados de
    # `revisado_at` en el modelo, no columnas: ver `Event.plazo_para_corregir`.
    # Viajan porque la pantalla del organizador tiene que poder decir cuánto le
    # queda, que es lo que convierte un «no» en algo accionable.
    plazo_para_corregir: FechaUTCOpcional = None
    plazo_vencido: bool = False
    # Las imágenes, ordenadas. La primera es la portada, y coincide con
    # `image_url` — que se queda porque es lo que leen los eventos sembrados y
    # todo lo portado. Ver la nota de `models/event_image.py`.
    imagenes: List[ImagenDelEvento] = Field(default_factory=list)
    # Cuándo termina y cuánto cuesta. Su ausencia significa «no declarado»:
    # `entrada()` en el frontend responde «Valor no declarado», que es la verdad.
    ends_at: FechaUTCOpcional = None
    is_free: Optional[bool] = None
    price_min: Optional[int] = None
    price_max: Optional[int] = None
    # El anuncio, para que la tarjeta de recomendación pueda usar el texto del
    # organizador en vez de la descripción del evento. Van en las dos respuestas
    # porque el recomendador de la apertura lee el listado, no la ficha.
    anuncio_gancho: Optional[str] = None
    anuncio_imagen: Optional[str] = None
    is_past: bool

    class Config:
        from_attributes = True


class EventFilters(BaseModel):
    search: Optional[str] = None
    category_id: Optional[int] = None
    location: Optional[str] = None
    # Solo los gratuitos. Lo pide el buscador cuando la consulta dice «gratis».
    gratis: Optional[bool] = None
    # Tope de precio: lo gratis cabe debajo. Lo pide el buscador con «barato».
    precio_max: Optional[int] = Field(None, ge=0)
    # Palabras sueltas, separadas por espacios: basta con que **una** esté en el
    # nombre o la descripción. Las manda el buscador cuando la consulta no trae
    # categoría; `search` en cambio busca la frase entera.
    terminos: Optional[str] = None
    date_from: FechaUTCOpcional = None
    date_to: FechaUTCOpcional = None
    # Ventana del mapa en días, **con signo**. Solo se aplica si no hay fechas
    # explícitas.
    #
    #   > 0  hacia adelante: lo que está en marcha y lo que viene
    #   < 0  hacia atrás: solo lo que ya terminó, para poder reseñarlo
    #   0 o None  sin ventana, o sea todo el histórico
    #
    # El techo tiene que coincidir con el de la ruta, por lo mismo que `limit`.
    ventana_dias: Optional[int] = Field(None, ge=-365, le=365)
    organizer_id: Optional[int] = None
    skip: int = Field(0, ge=0)
    # El techo tiene que coincidir con el de la ruta (`routes/events.py`).
    #
    # Estaban desalineados y eso daba un 500, no un 422: la ruta aceptaba
    # `limit=500`, la validación de aquí lo rechazaba, y el error de pydantic
    # salía **después** de pasar la validación de entrada, así que llegaba al
    # cliente como «Internal Server Error» en vez de como un mensaje que explica
    # qué pidió mal.
    limit: int = Field(100, ge=1, le=500)


class EventStats(BaseModel):
    total_events: int
    events_by_category: dict
    upcoming_events: int
    past_events: int
