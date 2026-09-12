"""
Lo que el modelo predice, y cómo se traduce a algo que se pueda leer.

------------------------------------------------------------------------------
El objetivo es un conteo, y se llama `interes_7d`
------------------------------------------------------------------------------
    interes_7d = usuarios DISTINTOS que dieron me gusta O guardaron el evento,
                 dentro de los 7 días posteriores a su publicación

La definición vive en `app/services/analytics_service.py` y **no se repite acá**:
este módulo la consume. Es el mismo número que ve el organizador en su panel, y
tiene que serlo — si el modelo se entrenara sobre una definición y la pantalla
enseñara otra, cuando las dos no coincidieran nadie sabría cuál está mal.

------------------------------------------------------------------------------
Regresión, y los tres niveles solo para la pantalla
------------------------------------------------------------------------------
Podría plantearse como clasificación en tres clases —zona buena, normal, mala— y
sería más fácil de enseñar. No se hace, por una razón práctica: **un clasificador
de tres clases empata todo lo de arriba y no puede ordenar el top-5**, que es
justo lo que la pantalla necesita. Un regresor da el ranking gratis, y los tres
niveles se calculan después a partir de sus predicciones.

Los cortes salen de la distribución de **entrenamiento**, nunca del conjunto
completo. Calcularlos sobre todo el dataset sería mirar el futuro para decidir
qué se considera «alto» hoy: una fuga pequeña, silenciosa, y de las que solo se
notan cuando el modelo funciona mejor en la evaluación que en producción.
"""
from __future__ import annotations

#: Los días que dura la ventana del objetivo, desde la publicación.
#:
#: Es la constante que hace que `interes_7d` sea comparable entre eventos de
#: distinta edad, y la que `caracteristicas.py` usa para saber **cuándo** se
#: puede conocer el resultado de un evento pasado. Las dos cosas tienen que ser
#: el mismo número o la ventana sin fuga estaría mal calculada.
VENTANA_DIAS = 7

#: Cómo se llaman los tres niveles en pantalla.
NIVELES = ("bajo", "medio", "alto")


def cortes_de_terciles(valores) -> tuple[float, float]:
    """
    Los dos cortes que parten una distribución en tercios.

    Se calculan sobre los valores de entrenamiento y se guardan con el modelo,
    para que la pantalla use los mismos cortes con los que se midió.

    Sin interpolación, a propósito: con conteos pequeños y muchos empates —que es
    exactamente el caso acá, hay decenas de eventos con 3 o 4 personas— un
    percentil interpolado devuelve un corte que no es ninguno de los valores
    observados, y el reparto en tercios deja de parecerse a los datos.
    """
    ordenados = sorted(float(v) for v in valores)
    if not ordenados:
        raise ValueError("no hay valores para calcular los terciles")
    n = len(ordenados)
    return ordenados[n // 3], ordenados[(2 * n) // 3]


def nivel_de(valor: float, cortes: tuple[float, float]) -> str:
    """El tercil al que pertenece una predicción."""
    bajo, alto = cortes
    if valor < bajo:
        return NIVELES[0]
    if valor < alto:
        return NIVELES[1]
    return NIVELES[2]
