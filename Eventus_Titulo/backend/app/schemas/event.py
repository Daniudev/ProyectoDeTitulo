from pydantic import BaseModel, validator, Field
from typing import Optional
from datetime import datetime, timezone
from app.schemas.category import CategoryResponse
from app.schemas.user import UsuarioPublico
from app.schemas.fechas import FechaUTC, FechaUTCOpcional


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

    @validator('date')
    def validate_future_date(cls, v):
        if v and v <= datetime.now(timezone.utc):
            raise ValueError('La fecha del evento debe ser en el futuro')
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
    # El anuncio, para que la tarjeta de recomendación pueda usar el texto del
    # organizador en vez de la descripción del evento. Van en las dos respuestas
    # porque el recomendador de la apertura lee el listado, no la ficha.
    anuncio_gancho: Optional[str] = None
    anuncio_imagen: Optional[str] = None
    is_past: bool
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
    date_from: FechaUTCOpcional = None
    date_to: FechaUTCOpcional = None
    # Ventana del mapa en días. Solo se aplica si no hay fechas explícitas.
    # `None` o 0 = sin ventana, o sea todo el histórico.
    ventana_dias: Optional[int] = None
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
