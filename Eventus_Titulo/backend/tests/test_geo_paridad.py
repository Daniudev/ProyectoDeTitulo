"""
La rejilla de Python y la de JavaScript son la misma rejilla.

------------------------------------------------------------------------------
Por qué estos tests existen
------------------------------------------------------------------------------
El modelo se entrena sobre celdas calculadas en Python y la pantalla dibuja
celdas calculadas en JavaScript. Si las dos mitades no coinciden, **nada falla**:
no hay excepción, no hay log, no hay pantalla en blanco. Simplemente la
recomendación aparece encima de una zona que no es la que se midió, y eso es
indistinguible de un modelo que se equivoca. Es exactamente la clase de error que
un test barato detecta y una revisión de código no.

Por eso el lado de JavaScript no se reimplementa aquí: `paridad_geo.mjs` importa
`frontend/src/eventos/geo.js`, el archivo que corre en el navegador. Si alguien
cambia el lado de la celda en uno de los dos, esto se pone rojo.

------------------------------------------------------------------------------
Sobre el último decimal
------------------------------------------------------------------------------
Las celdas se comparan **exactas** —son enteros, o coinciden o no—, pero los
centros y las distancias se comparan con tolerancia. No es dejadez: `cos()` en
V8 y `cos()` en la libc de Linux pueden diferir en el último bit de un `double`,
así que el paso de la rejilla difiere en ~1e-14 grados, que son **dos
nanómetros**. Exigir igualdad binaria haría el test frágil sin hacer el proyecto
más correcto.

La consecuencia honesta de eso está medida en el último test: un punto tendría
que caer a menos de un nanómetro del filo de una celda para que las dos mitades
lo asignaran distinto.
"""
import math
import random

import pytest

from app.ml.geo import (
    LADO_CELDA_M,
    PASO_LAT,
    PASO_LNG,
    celda_de,
    centro_de_celda,
    distancia_km,
    poligono_de_celda,
    por_celda,
)

# Un grado de tolerancia holgado para lo que se calcula con trigonometría, y
# cerrado para lo que debería salir idéntico. En grados, 1e-12 son ~0,1 mm.
TOLERANCIA = 1e-12


def _puntos_de_prueba():
    """
    Puntos realistas y puntos incómodos, con una semilla fija.

    Los realistas son la región de Santiago, que es donde vive el proyecto. Los
    incómodos están porque la aritmética de la rejilla usa `floor`, y `floor`
    es donde se esconden los errores de signo: al cruzar el ecuador y el
    meridiano, las filas y las columnas cambian de signo, y una implementación
    que usara `int()` en vez de `floor()` (que trunca hacia cero en vez de hacia
    abajo) pasaría todos los tests con coordenadas chilenas y fallaría en el
    hemisferio norte. Aquí no importa que Santiago esté en el sur: importa que
    las dos mitades hagan lo mismo.
    """
    generador = random.Random(42)
    puntos = [
        # Lugares reales del proyecto.
        {"lat": -33.4372, "lng": -70.6506},   # Plaza de Armas
        {"lat": -33.4569, "lng": -70.5977},   # Plaza Ñuñoa
        {"lat": -33.4691, "lng": -70.6420},   # Parque O'Higgins
        {"lat": -33.4640, "lng": -70.6100},   # Estadio Nacional
        {"lat": -33.5117, "lng": -70.7580},   # Plaza de Maipú
        # Los signos.
        {"lat": 0.0, "lng": 0.0},
        {"lat": 0.0001, "lng": -0.0001},
        {"lat": -0.0001, "lng": 0.0001},
        {"lat": 51.5074, "lng": -0.1278},
        {"lat": 35.6895, "lng": 139.6917},
        # Los nombres largos, que es como vienen desde la base.
        {"latitude": -33.4489, "longitude": -70.6693},
    ]
    # Y una nube sobre la región, para que no sean solo los casos que se me
    # ocurrieron a mí.
    for _ in range(200):
        puntos.append(
            {
                "lat": generador.uniform(-33.7, -33.2),
                "lng": generador.uniform(-70.9, -70.4),
            }
        )
    return puntos


PUNTOS = _puntos_de_prueba()
PARES = [(PUNTOS[i], PUNTOS[(i * 7 + 3) % len(PUNTOS)]) for i in range(len(PUNTOS))]


@pytest.fixture(scope="module")
def desde_javascript(geo_en_javascript):
    return geo_en_javascript(PUNTOS, PARES)


def test_la_celda_de_un_punto_es_la_misma_en_las_dos_mitades(desde_javascript):
    """El test que de verdad importa: la clave de la celda, exacta."""
    assert desde_javascript["constantes"]["LADO_CELDA_M"] == LADO_CELDA_M

    en_python = [celda_de(p) for p in PUNTOS]
    en_javascript = desde_javascript["celdas"]
    assert len(en_python) == len(en_javascript)

    discrepancias = [
        (punto, py.clave if py else None, js["clave"] if js else None)
        for punto, py, js in zip(PUNTOS, en_python, en_javascript)
        if (py.clave if py else None) != (js["clave"] if js else None)
    ]
    assert not discrepancias, f"celdas distintas en {len(discrepancias)} puntos: {discrepancias[:3]}"

    # Y la agrupación, que es lo que acaba siendo el índice del dataset.
    agrupado_py = [
        {"clave": g["celda"].clave, "cuantos": len(g["dentro"])} for g in por_celda(PUNTOS)
    ]
    assert agrupado_py == desde_javascript["agrupado"]


def test_el_centro_y_el_poligono_de_la_celda_coinciden(desde_javascript):
    """
    Lo que se dibuja encima del mapa cae donde se midió.

    El centro es donde se planta el candidato de una celda sin lugar conocido, y
    el polígono es la celda pintada. Si el modelo midiera una celda y el mapa
    pintara otra desplazada, la pantalla estaría mintiendo con total aplomo.
    """
    for punto, centro_js, poligono_js in zip(
        PUNTOS, desde_javascript["centros"], desde_javascript["poligonos"]
    ):
        celda = celda_de(punto)
        assert (celda is None) == (centro_js is None)
        if celda is None:
            continue

        centro_py = centro_de_celda(celda)
        assert centro_py["latitude"] == pytest.approx(centro_js["latitude"], abs=TOLERANCIA)
        assert centro_py["longitude"] == pytest.approx(centro_js["longitude"], abs=TOLERANCIA)

        poligono_py = poligono_de_celda(celda)
        assert len(poligono_py) == len(poligono_js) == 5
        # El último vértice repite el primero: un polígono cerrado, que es lo
        # que quiere MapLibre.
        assert poligono_py[0] == poligono_py[-1]
        for (x_py, y_py), (x_js, y_js) in zip(poligono_py, poligono_js):
            assert x_py == pytest.approx(x_js, abs=TOLERANCIA)
            assert y_py == pytest.approx(y_js, abs=TOLERANCIA)


def test_la_distancia_es_la_misma_y_sin_coordenada_es_infinita(desde_javascript):
    """
    Haversine da lo mismo a los dos lados.

    Importa porque la distancia no es solo para enseñar «a 2 km»: entra en la
    puntuación de cercanía del recomendador, así que una diferencia sistemática
    cambiaría el orden de lo que se recomienda.
    """
    for (a, b), esperado in zip(PARES, desde_javascript["distancias"]):
        calculado = distancia_km(a, b)
        if esperado == "infinito":
            assert calculado == float("inf")
        else:
            assert calculado == pytest.approx(esperado, rel=1e-12)

    # Y el contrato que evita que un evento sin punto cuente como cercano.
    assert distancia_km({"lat": -33.4, "lng": -70.6}, None) == float("inf")
    assert distancia_km({"lat": -33.4}, {"lat": -33.5, "lng": -70.6}) == float("inf")
    assert celda_de({"lat": None, "lng": -70.6}) is None
    assert celda_de({"lat": float("nan"), "lng": -70.6}) is None


def test_el_desacuerdo_del_ultimo_decimal_es_de_nanometros(desde_javascript):
    """
    Cuánto margen hay antes de que las dos mitades discrepen de verdad.

    Los tests de arriba pasan con tolerancia, y una tolerancia sin medir es una
    excusa. Esto pone el número: el paso de la rejilla difiere entre Python y
    JavaScript en el último bit de un `double`, y traducido a metros es lo que
    tendría que acercarse un punto al filo de una celda para que la asignación
    cambiara.

    Si algún día esto crece, el test lo dice antes de que alguien lo descubra
    mirando un mapa torcido.
    """
    centro_js = desde_javascript["centros"][0]
    celda = celda_de(PUNTOS[0])
    centro_py = centro_de_celda(celda)

    desfase_grados = max(
        abs(centro_py["latitude"] - centro_js["latitude"]),
        abs(centro_py["longitude"] - centro_js["longitude"]),
    )
    # Un grado de latitud son 111,32 km; de longitud, algo menos. Se usa el
    # mayor para que la cuenta sea la pesimista.
    desfase_metros = desfase_grados * 111_320

    assert desfase_metros < 1e-6, (
        f"la rejilla se desalineó {desfase_metros:.3g} m entre Python y JavaScript; "
        "revisar las constantes de geo.py y geo.js"
    )

    # Y que el paso sea el que dice ser: ~800 m de lado.
    lado_lat_m = PASO_LAT * 111_320
    lado_lng_m = PASO_LNG * 111_320 * math.cos(math.radians(-33.45))
    assert lado_lat_m == pytest.approx(LADO_CELDA_M, abs=1)
    assert lado_lng_m == pytest.approx(LADO_CELDA_M, abs=1)
