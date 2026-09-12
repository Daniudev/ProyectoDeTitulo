"""
El catálogo del mundo: recintos, categorías, franjas y organizadores.

No define nada. Reexporta lo que ya está portado en `scripts/generador.py`
desde la semana 2, y existe para que **haya un solo sitio del que el bloque de
ML lo pida**.

La razón de no copiarlo: la tabla de recintos **es la señal sembrada**. Dos
copias de esa tabla que se desincronicen no darían ningún error — el seed
pondría eventos en un sitio y el modelo se entrenaría sobre otro, y la única
señal de que algo va mal sería un resultado peor sin explicación.

La razón de no moverlo aquí: `scripts/seed.py` lo usa para poblar la base de la
aplicación, y ese camino funciona. Mover la tabla obligaría a tocar el seed para
ganar prolijidad de capas, y esta indirección de un archivo deja el traslado
para cuando haga falta de verdad, con un solo sitio que cambiar.
"""
from scripts.generador import (  # noqa: F401  (reexporta a propósito)
    AFOROS,
    AJENO,
    BOLSA_DE_FRANJAS,
    CATEGORIA_DEL_PROTOTIPO,
    FRANJAS,
    LUGARES_HISTORICOS,
    APELLIDOS_ORGANIZADORES_PEQUENOS,
    MESES,
    NOMBRES,
    NOMBRES_ORGANIZADORES_PEQUENOS,
    ORGANIZADORES_HISTORICOS,
    SUELTOS,
    Azar,
    antelacion_de,
    calidad_para,
    publicado_de,
)

__all__ = [
    "AFOROS",
    "APELLIDOS_ORGANIZADORES_PEQUENOS",
    "NOMBRES_ORGANIZADORES_PEQUENOS",
    "AJENO",
    "Azar",
    "BOLSA_DE_FRANJAS",
    "CATEGORIA_DEL_PROTOTIPO",
    "FRANJAS",
    "LUGARES_HISTORICOS",
    "MESES",
    "NOMBRES",
    "ORGANIZADORES_HISTORICOS",
    "SUELTOS",
    "antelacion_de",
    "calidad_para",
    "publicado_de",
]
