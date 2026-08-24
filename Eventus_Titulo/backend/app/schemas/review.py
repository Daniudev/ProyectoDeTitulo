"""
Esquemas de reseñas.

Una reseña **no es un comentario**, y por eso son dos cosas separadas en toda la
pila. Lo dice el docstring de `models/review.py` y conviene repetirlo aquí porque
es la clase de distinción que se pierde:

- `Comment` son **preguntas de logística previas** al evento («¿se puede entrar
  con coche de bebé?»). Analizar su sentimiento no mide nada.
- `Review` es **opinión de después, con nota**.

De ahí sale la regla que aplica el servicio: solo se puede reseñar un evento que
**ya ocurrió**.
"""
from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, Field

from app.schemas.user import UsuarioPublico
from app.schemas.fechas import FechaUTC, FechaUTCOpcional


class ReviewCreate(BaseModel):
    """Dejar una reseña."""
    event_id: int
    rating: int = Field(..., ge=1, le=5, description="De 1 a 5")
    texto: Optional[str] = Field(None, max_length=2000)


class ReviewUpdate(BaseModel):
    """Editar la propia reseña. Solo la nota y el texto."""
    rating: Optional[int] = Field(None, ge=1, le=5)
    texto: Optional[str] = Field(None, max_length=2000)


class ReviewResponse(BaseModel):
    """
    Una reseña.

    `attended` **se deriva**, no se declara: se calcula contra `Attendance` y es
    cierto solo con confirmación en puerta. Mientras no exista control de acceso
    es falso para todo el mundo, y eso es correcto — la alternativa, dar por
    asistido a quien dijo que iba, convertiría una intención en un hecho.

    El usuario va como `UsuarioPublico` porque el listado de reseñas es público,
    igual que el de comentarios. Ver la nota de esa clase: con `UserResponse` se
    filtraba el RUT de cada persona que había opinado.
    """
    id: int
    event_id: int
    user_id: int
    rating: int
    texto: Optional[str] = None
    attended: bool = False
    created_at: FechaUTCOpcional = None
    updated_at: FechaUTCOpcional = None
    user: Optional[UsuarioPublico] = None

    class Config:
        from_attributes = True


class ResumenDeNotas(BaseModel):
    """
    La nota de un evento, en **dos cifras separadas y nunca en una**.

    Es la regla del modelo: mezclar la opinión de quien estuvo con la de quien no
    esconde justamente la diferencia que importa. Un 4,5 hecho de gente que fue
    dice algo muy distinto a un 4,5 de gente que solo miró la ficha.

    Mientras no exista control de acceso, `total_asistentes` es 0 y
    `nota_asistentes` es nula. Eso **no es un error de la pantalla**: es la
    respuesta honesta, y hay que enseñarla como «no verificado» y no como cero.
    """
    event_id: int
    total: int
    nota: Optional[float] = None
    # Solo entre quienes tienen asistencia confirmada en puerta.
    total_asistentes: int = 0
    nota_asistentes: Optional[float] = None
    # Cuántas reseñas hay de cada nota, para pintar la distribución. Las notas
    # sin ninguna reseña salen en 0 para que el gráfico no tenga huecos.
    distribucion: dict = Field(default_factory=dict)


class ResumenDeOrganizador(BaseModel):
    """
    La nota de un organizador, agregando las de todos sus eventos.

    Con las mismas dos cifras, por el mismo motivo.
    """
    organizer_id: int
    eventos_con_resenas: int
    total: int
    nota: Optional[float] = None
    total_asistentes: int = 0
    nota_asistentes: Optional[float] = None


class ReviewListResponse(BaseModel):
    """Listado con su resumen, para no obligar a dos peticiones."""
    resumen: ResumenDeNotas
    resenas: List[ReviewResponse]
