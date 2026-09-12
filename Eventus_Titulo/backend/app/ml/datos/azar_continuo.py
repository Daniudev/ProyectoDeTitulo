"""
Distribuciones continuas sobre el mismo `Azar` de siempre.

El generador necesita una gamma, y la gamma necesita una normal. Se escriben
aquí en vez de usar `random.gammavariate` por una razón que importa más de lo
que parece: **el proyecto entero se reproduce desde una sola semilla**. Mezclar
dos fuentes de azar —la nuestra y la del módulo estándar— significa que
reproducir un dataset dependería de dos estados internos en vez de uno, y basta
que alguien añada una llamada en medio para que todo lo posterior cambie sin
que nadie lo note.

Tampoco se usa numpy: todavía no es una dependencia del proyecto, y traerla
para dos funciones de veinte líneas es meter 20 MB en la imagen antes de tiempo.
Entra en la semana 9, con scikit-learn, que es cuando hace falta de verdad.
"""
from __future__ import annotations

import math

from app.ml.datos.catalogo import Azar


def normal(azar: Azar, media: float = 0.0, desviacion: float = 1.0) -> float:
    """
    Una normal por Box-Muller.

    Se descarta el segundo valor que el método produce gratis. Guardarlo para la
    siguiente llamada ahorraría la mitad de los logaritmos y a cambio metería
    estado oculto entre llamada y llamada: el resultado de pedir una normal
    dependería de cuántas se pidieron antes. Con 1.500 eventos, el ahorro no
    paga esa complicación.
    """
    # `1 - u` para que nunca sea exactamente 0: log(0) es -infinito.
    u1 = 1.0 - azar.siguiente()
    u2 = azar.siguiente()
    z = math.sqrt(-2.0 * math.log(u1)) * math.cos(2.0 * math.pi * u2)
    return media + desviacion * z


def gamma(azar: Azar, forma: float, escala: float = 1.0) -> float:
    """
    Una gamma por el método de Marsaglia y Tsang (2000).

    Para qué está: es la mitad de la binomial negativa. Un conteo con
    sobredispersión —que es lo que son los likes de un evento— se genera
    sorteando un Poisson cuya media viene multiplicada por una gamma. Esa mezcla
    **es** exactamente una binomial negativa, así que se obtiene la distribución
    correcta sin implementarla a mano y con una interpretación que se puede
    contar: la gamma es «cuánta gente se enteró de este evento», que varía por
    razones que nadie observa.

    El caso `forma < 1` se resuelve con el truco de Boost: sortear con forma+1 y
    corregir con una potencia. Sin él, el método devuelve valores sesgados justo
    en el rango que más sobredispersión produce.
    """
    if forma <= 0:
        raise ValueError(f"la forma de una gamma es positiva: {forma}")
    if forma < 1:
        return gamma(azar, forma + 1, escala) * (azar.siguiente() ** (1 / forma))

    d = forma - 1 / 3
    c = 1 / math.sqrt(9 * d)
    while True:
        x = normal(azar)
        v = (1 + c * x) ** 3
        if v <= 0:
            continue
        u = azar.siguiente()
        if u < 1 - 0.0331 * (x**4):
            return d * v * escala
        if math.log(max(u, 1e-300)) < 0.5 * x**2 + d * (1 - v + math.log(v)):
            return d * v * escala
