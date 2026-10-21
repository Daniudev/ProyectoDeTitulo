"""
De una consulta a su interpretación: la categoría que adivina el clasificador y lo
que sacan las reglas.

Devuelve **la interpretación, no los eventos**. La búsqueda de eventos ya existe
(`GET /api/events/` con categoría, fechas y texto) y no se duplica: la pantalla toma
esto, lo enseña como chips que se pueden quitar uno por uno, y llama a la búsqueda
de siempre con esos filtros. Así la salida del modelo queda a la vista y es
auditable —se ve qué entendió y se corrige con un clic— en vez de esconderse dentro
de un ranking.
"""
from __future__ import annotations

import logging
from datetime import date, timedelta
from functools import lru_cache
from pathlib import Path
from typing import Any

from app.core.time import desde_local
from app.ml.buscador import reglas

CARPETA = Path(__file__).resolve().parent.parent / "artefactos"
VERSION = "v1"
SIN_CATEGORIA = "sin categoría"

registro = logging.getLogger("eventus.ml")


@lru_cache(maxsize=1)
def obtener_clasificador() -> Any | None:
    """El clasificador, o `None`. Mismo criterio que `obtener_modelo`: nunca tumba la API."""
    archivo = CARPETA / f"buscador_{VERSION}.joblib"
    if not archivo.exists():
        registro.info("No hay clasificador en %s: el buscador va solo con reglas", archivo)
        return None
    try:
        import joblib

        guardado = joblib.load(archivo)
        modelo = guardado["modelo"]
        # El umbral viaja con el modelo: se eligió con ese modelo y no vale para otro.
        modelo.umbral_eventus = guardado.get("umbral", 0.0)
        return modelo
    except Exception:
        registro.exception("No se pudo cargar el clasificador; se sigue solo con reglas")
        return None


def olvidar_clasificador() -> None:
    obtener_clasificador.cache_clear()


def interpretar(consulta: str, hoy: date, categorias: dict[str, int]) -> dict:
    """
    `categorias` es `{nombre: id}` de la base: el clasificador habla en nombres, la
    búsqueda de eventos en ids.
    """
    r = reglas.interpretar(consulta, hoy)
    explicacion = []

    categoria = None
    clasificador = obtener_clasificador()
    if clasificador is not None and consulta.strip():
        probabilidades = clasificador.predict_proba([consulta])[0]
        clases = list(clasificador.classes_)
        orden = sorted(range(len(clases)), key=lambda i: probabilidades[i], reverse=True)
        mejor = clases[orden[0]]
        confianza = float(probabilidades[orden[0]])
        umbral = getattr(clasificador, "umbral_eventus", 0.0)
        if mejor != SIN_CATEGORIA and confianza < umbral:
            explicacion.append(
                f"el clasificador dudaba ({round(confianza * 100)} % para «{mejor}»): no filtra por categoría"
            )
        elif mejor != SIN_CATEGORIA:
            categoria = {"id": categorias.get(mejor), "nombre": mejor, "confianza": round(confianza, 2)}
            explicacion.append(f"el clasificador lee «{mejor}» con un {round(confianza * 100)} % de confianza")
        else:
            explicacion.append("el clasificador no ve una categoría en la consulta")

    if r.comuna:
        explicacion.append(f"«{r.comuna}» es una comuna de la Región Metropolitana")
    elif r.en_la_ciudad:
        explicacion.append("«Santiago» se entiende como la ciudad, no la comuna: no filtra")
    if r.cerca:
        explicacion.append("«cerca» necesita tu ubicación")
    if r.gratis:
        explicacion.append("se buscan eventos gratuitos")
    if r.barato:
        explicacion.append(f"«barato» es hasta {reglas.TOPE_BARATO} pesos, gratis incluido")
    if r.cuando:
        explicacion.append(f"la fecha se calcula desde hoy, {hoy.strftime('%d-%m-%Y')}")

    return {
        "consulta": consulta,
        "categoria": categoria,
        "comuna": r.comuna,
        "en_la_ciudad": r.en_la_ciudad,
        "cerca": r.cerca,
        "gratis": r.gratis,
        "precio_max": reglas.TOPE_BARATO if r.barato else None,
        "fecha_desde": r.desde.isoformat() if r.desde else None,
        "fecha_hasta": r.hasta.isoformat() if r.hasta else None,
        # Los mismos días como instantes, de las 00:00 del primero a las 00:00 del día
        # siguiente al último, **en hora de Santiago**. Se calculan acá y no en el
        # navegador porque el desfase de Chile cambia con el horario de verano.
        "desde": desde_local(r.desde.year, r.desde.month, r.desde.day).isoformat() if r.desde else None,
        "hasta": (
            desde_local(*(r.hasta + timedelta(days=1)).timetuple()[:3]).isoformat() if r.hasta else None
        ),
        "cuando": r.cuando,
        "terminos_libres": reglas.terminos_libres(consulta, r.usados),
        "explicacion": explicacion,
        "con_modelo": clasificador is not None,
    }
