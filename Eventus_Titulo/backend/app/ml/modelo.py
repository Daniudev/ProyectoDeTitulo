"""
El modelo entrenado, cargado desde disco y **sin poder tumbar la API**.

------------------------------------------------------------------------------
Dos reglas, y las dos son de supervivencia
------------------------------------------------------------------------------
**1. Carga perezosa, nunca al arrancar.** `main.py` ya hace trabajo al importarse;
un `joblib.load()` ahí dentro que falle —el archivo no se copió a la imagen, la
versión de scikit-learn no coincide— mata la aplicación entera. Y no la mata con
un mensaje claro: la mata con un `ImportError` en medio de un arranque, que es
de los errores más caros de leer. Así que el modelo se carga la primera vez que
alguien pregunta por él, y hasta entonces la API funciona sin saber que existe.

**2. Si falla, devuelve `None` y no lanza.** Nunca. Un recomendador sin modelo
tiene una respuesta perfectamente buena —la heurística de tres términos que el
proyecto ya tenía— y un 503 el día de la defensa por un archivo que no se copió
sería la peor forma posible de perder una pantalla que funciona.

Por eso `obtener_modelo()` atrapa **todo**, incluidos los errores que uno no
espera. Es el único sitio del proyecto donde un `except Exception` es lo
correcto y no una pereza: acá el objetivo no es entender el fallo en caliente,
es que la aplicación siga en pie. El motivo se escribe en el log para leerlo
después.
"""
from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

CARPETA = Path(__file__).resolve().parent / "artefactos"
VERSION = "v1"

registro = logging.getLogger("eventus.ml")


@dataclass(frozen=True)
class Paquete:
    """
    Lo que hace falta para predecir, junto.

    `columnas` viaja con el modelo y no se recalcula: si el código que arma las
    características cambiara de orden, un modelo entrenado con el orden viejo
    seguiría prediciendo —sin error, con números sin sentido—. Guardarlas juntas
    convierte ese fallo silencioso en uno visible.
    """

    modelo: Any
    columnas: list[str]
    terciles: tuple[float, float]
    metadatos: dict


@lru_cache(maxsize=1)
def obtener_modelo(carpeta: Path | None = None) -> Paquete | None:
    """
    El modelo, o `None` si por cualquier motivo no se puede usar.

    Se cachea: cargar un bosque de 300 árboles en cada petición costaría más que
    la predicción. Para forzar una recarga —después de reentrenar— está
    `olvidar_modelo()`.
    """
    carpeta = carpeta or CARPETA
    archivo = carpeta / f"modelo_{VERSION}.joblib"
    if not archivo.exists():
        registro.info("No hay modelo en %s: el recomendador va con la heurística", archivo)
        return None

    try:
        import joblib  # se importa acá para no pagar scikit-learn en el arranque

        guardado = joblib.load(archivo)
        metadatos = {}
        archivo_metadatos = carpeta / f"metadatos_{VERSION}.json"
        if archivo_metadatos.exists():
            metadatos = json.loads(archivo_metadatos.read_text(encoding="utf-8"))
        return Paquete(
            modelo=guardado["modelo"],
            columnas=list(guardado["columnas"]),
            terciles=tuple(guardado["terciles"]),
            metadatos=metadatos,
        )
    except Exception:
        # Ver la cabecera: acá atrapar todo es la decisión correcta.
        registro.exception("No se pudo cargar el modelo; se sigue con la heurística")
        return None


def olvidar_modelo() -> None:
    """Vacía la caché. Para los tests y para después de reentrenar."""
    obtener_modelo.cache_clear()


def vector(valores: dict[str, float], columnas: list[str]) -> list[float]:
    """
    Un diccionario de características a la fila que el modelo espera.

    Lo que falta vale cero, y para las columnas indicadoras eso es exactamente lo
    correcto: `celda=-4657:-8205` vale 1 en la celda que toca y 0 en las otras 50.
    Una celda que el modelo nunca vio deja todas sus indicadoras en cero, que es
    la forma de decirle «esta zona no estaba en tus datos» sin inventarle una.
    """
    return [float(valores.get(nombre, 0.0)) for nombre in columnas]
