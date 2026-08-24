"""Esquemas del recomendador."""
from typing import List, Optional

from pydantic import BaseModel, Field


class Interes(BaseModel):
    """Una categoría que a alguien le interesa, con cuánto."""
    category_id: int
    category_name: Optional[str] = None
    # Ver `recomendacion_service`: es un orden, no una medida calibrada.
    peso: int


class MisIntereses(BaseModel):
    """
    Los intereses de quien pregunta, deducidos de lo que ha hecho.

    `suficiente` es lo que la pantalla necesita para decidir si puede recomendar:
    una cuenta nueva no tiene intereses, y eso **no es un error que haya que
    rellenar con lo más popular**. Es la respuesta honesta, y encaja con la regla
    del prototipo de que si nada coincide no hay tarjeta.
    """
    intereses: List[Interes] = Field(default_factory=list)
    suficiente: bool = False
