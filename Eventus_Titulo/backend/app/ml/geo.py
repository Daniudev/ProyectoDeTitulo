"""
Geometría sobre el mapa: distancias y la rejilla del recomendador.

Es el gemelo en Python de `frontend/src/eventos/geo.js`, y «gemelo» es literal:
las dos mitades tienen que dar **exactamente** la misma celda para el mismo
punto. Si no, el modelo se entrena sobre unas celdas y la pantalla dibuja otras,
y el desajuste no daría ningún error — solo recomendaciones puestas en el sitio
equivocado. Por eso hay tests que corren el archivo de JavaScript de verdad y
comparan los dos resultados (`tests/test_geo_paridad.py`), en vez de fiarse de
que dos archivos parecidos hagan lo mismo.

Los comentarios que explican **por qué** la rejilla es así están en el original;
aquí se repite solo lo que hay que saber para leer este archivo.
"""
from dataclasses import dataclass
from math import asin, cos, floor, radians, sin, sqrt
from typing import Any, Iterable

RADIO_TIERRA_KM = 6371


def _coordenadas(x: Any) -> tuple[float, float] | None:
    """
    La coordenada de cualquier cosa que tenga una, o `None`.

    Acepta las dos formas que circulan por el proyecto: los modelos de
    SQLAlchemy (`.latitude` / `.longitude`) y los diccionarios de los CSV y de
    las pruebas (`lat` / `lng`, o los nombres largos). Es la misma tolerancia
    que tiene el original, y por la misma razón: el llamador no debería tener
    que convertir nada para preguntar en qué celda cae un punto.
    """
    if x is None:
        return None

    def campo(*nombres: str) -> Any:
        for nombre in nombres:
            if isinstance(x, dict):
                if nombre in x:
                    return x[nombre]
            elif hasattr(x, nombre):
                return getattr(x, nombre)
        return None

    lat = campo("latitude", "lat")
    lng = campo("longitude", "lng")
    try:
        lat = float(lat)
        lng = float(lng)
    except (TypeError, ValueError):
        return None
    # `float('nan')` pasaría el cast y envenenaría la aritmética en silencio.
    if lat != lat or lng != lng or lat in (float("inf"), float("-inf")):
        return None
    if lng in (float("inf"), float("-inf")):
        return None
    return lat, lng


def distancia_km(a: Any, b: Any) -> float:
    """
    Distancia en kilómetros entre dos cosas que tengan coordenada.

    Haversine y no una resta de grados: en Santiago un grado de longitud son
    unos 92,9 km y uno de latitud 111,32, así que restar sin corregir haría que
    «a menos de 1,5 km» significara distinto según en qué dirección estuviera el
    vecino.

    Devuelve `inf` cuando falta una coordenada, para que un evento sin punto
    nunca cuente como cercano. Es lo que hace el original con `Infinity`, y
    conviene que sea `inf` y no `None`: así las comparaciones (`< 1.5`) siguen
    siendo válidas sin que cada llamador tenga que acordarse de comprobar.
    """
    p = _coordenadas(a)
    q = _coordenadas(b)
    if p is None or q is None:
        return float("inf")
    lat1, lng1 = p
    lat2, lng2 = q
    d_lat = radians(lat2 - lat1)
    d_lng = radians(lng2 - lng1)
    h = (
        sin(d_lat / 2) ** 2
        + cos(radians(lat1)) * cos(radians(lat2)) * sin(d_lng / 2) ** 2
    )
    return 2 * RADIO_TIERRA_KM * asin(sqrt(h))


# ---------------------------------------------------------------------------
# La rejilla
# ---------------------------------------------------------------------------
# Celdas de ~800 m **ancladas al mundo, no al encuadre**: la celda de un punto
# es siempre la misma, se mire desde donde se mire y al zoom que sea. Una
# recomendación que cambia porque moviste el mapa no es una recomendación.
#
# Y anclada al mundo también quiere decir **estable en el tiempo**, que es el
# argumento que la hace preferible a KMeans para esto: los centroides se mueven
# al añadir eventos, así que publicar un evento reclasificaría zonas ajenas.
# Aquí, publicar un evento no mueve ninguna celda.

#: El lado de la celda, en metros.
LADO_CELDA_M = 800

# A la latitud de Santiago (unos −33,45°) un grado de latitud son ~111,32 km y
# uno de longitud ~92,9 km. La corrección se fija a esta latitud en vez de
# recalcularse por celda: en una región de 80 km el error es de centímetros, y
# a cambio la celda de un punto no depende de por dónde se empezó a contar.
KM_POR_GRADO_LAT = 111.32
LAT_DE_REFERENCIA = -33.45
KM_POR_GRADO_LNG = 111.32 * cos(radians(LAT_DE_REFERENCIA))

PASO_LAT = LADO_CELDA_M / 1000 / KM_POR_GRADO_LAT
PASO_LNG = LADO_CELDA_M / 1000 / KM_POR_GRADO_LNG


@dataclass(frozen=True)
class Celda:
    """
    Una celda de la rejilla.

    `clave` es lo que se usa como identificador en los CSV, en las columnas del
    modelo y como índice de los agrupamientos. Se guarda en vez de recalcularse
    para que el formato exacto —`"fila:columna"`— esté escrito en un solo sitio:
    el día que aparezca en un archivo de datos, tiene que ser el mismo texto que
    escribe el JavaScript.
    """

    fila: int
    columna: int
    clave: str


def celda_de(x: Any) -> Celda | None:
    """En qué celda cae un punto. `None` si no tiene coordenada."""
    p = _coordenadas(x)
    if p is None:
        return None
    lat, lng = p
    fila = floor(lat / PASO_LAT)
    columna = floor(lng / PASO_LNG)
    return Celda(fila=fila, columna=columna, clave=f"{fila}:{columna}")


def centro_de_celda(celda: Celda) -> dict[str, float]:
    """El centro de una celda, que es donde se pone su candidato si no hay lugar."""
    return {
        "latitude": (celda.fila + 0.5) * PASO_LAT,
        "longitude": (celda.columna + 0.5) * PASO_LNG,
    }


def poligono_de_celda(celda: Celda) -> list[list[float]]:
    """
    Los cuatro vértices, en el orden en que los quiere MapLibre.

    Se calculan aquí y no solo en el cliente porque son lo que hace la rejilla
    **auditable**: poder dibujar la celda exacta sobre la que se entrenó es la
    diferencia entre enseñar una zonificación y pedir que se confíe en ella.
    """
    sur = celda.fila * PASO_LAT
    norte = (celda.fila + 1) * PASO_LAT
    oeste = celda.columna * PASO_LNG
    este = (celda.columna + 1) * PASO_LNG
    return [
        [oeste, sur],
        [este, sur],
        [este, norte],
        [oeste, norte],
        [oeste, sur],
    ]


def por_celda(cosas: Iterable[Any]) -> list[dict[str, Any]]:
    """
    Agrupa cualquier cosa con coordenada por celda.

    Devuelve una lista y no un diccionario, igual que el original, y respeta el
    orden de aparición: es lo que hace que dos ejecuciones sobre los mismos
    datos produzcan el mismo archivo, que es media reproducibilidad.
    """
    mapa: dict[str, dict[str, Any]] = {}
    for c in cosas:
        celda = celda_de(c)
        if celda is None:
            continue
        if celda.clave not in mapa:
            mapa[celda.clave] = {"celda": celda, "dentro": []}
        mapa[celda.clave]["dentro"].append(c)
    return list(mapa.values())
