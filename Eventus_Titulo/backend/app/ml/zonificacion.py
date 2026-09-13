"""
Por qué la rejilla y no KMeans, medido en vez de argumentado.

    python -m app.ml.zonificacion

------------------------------------------------------------------------------
La decisión ya estaba tomada; lo que faltaba era la evidencia
------------------------------------------------------------------------------
El recomendador agrupa los eventos en celdas fijas de 800 m ancladas al mundo.
La alternativa obvia era agrupar por parecido —KMeans, DBSCAN— y la razón para
no hacerlo estaba escrita: *una recomendación que cambia porque alguien publicó
un evento no es una recomendación*. Pero eso es una frase, y una frase no es un
resultado.

Este módulo la convierte en tres números:

  1. **Cuánta gente se queda sin zona con DBSCAN.** Un evento marcado como ruido
     no pertenece a ningún grupo, así que no hay nada que recomendarle ni nada
     que contarle. No es un detalle de implementación: es una parte del mapa que
     el producto no puede atender.
  2. **Cuánto se mueve KMeans al añadir 20 eventos.** Los centroides se recolocan
     y eventos que nadie tocó cambian de zona. La rejilla, por construcción,
     reclasifica cero.
  3. **Qué tan distintas son las dos particiones**, con el índice de Rand
     ajustado, que no depende de cómo se numeren los grupos.

Y de paso queda el aprendizaje no supervisado dentro del trabajo, que es lo que
pedía el ramo, pero **como experimento comparado y no como el motor** — que es
una posición más defendible que usarlo porque toca.

------------------------------------------------------------------------------
Las coordenadas se proyectan antes de agrupar
------------------------------------------------------------------------------
KMeans sobre latitud y longitud crudas es geométricamente incorrecto: en
Santiago un grado de longitud son ~92,9 km y uno de latitud ~111,32. Sin
proyectar, la distancia euclídea estira el mapa un 20 % en una dirección y los
grupos salen alargados este-oeste. Se proyecta a metros con las mismas
constantes que usa la rejilla, así que las dos hablan de la misma ciudad.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
from scipy.optimize import linear_sum_assignment
from sklearn.cluster import DBSCAN, KMeans
from sklearn.metrics import adjusted_rand_score

from app.ml.caracteristicas import cargar
from app.ml.evaluar import CARPETA_ARTEFACTOS
from app.ml.geo import KM_POR_GRADO_LAT, KM_POR_GRADO_LNG, LADO_CELDA_M

#: Cuántos eventos nuevos se publican en el experimento de estabilidad.
#:
#: Veinte es una semana tranquila en el dataset —1.500 eventos en 24 meses son
#: unos 15 por semana—, o sea que es la perturbación más pequeña que puede
#: ocurrir sola. Si con eso ya se mueve el mapa, el problema no es el tamaño de
#: la perturbación.
EVENTOS_NUEVOS = 20

#: El radio de DBSCAN, en metros. Se usa el lado de la celda para que las dos
#: zonificaciones trabajen a la misma escala y la comparación signifique algo.
RADIO_M = LADO_CELDA_M

#: Cuántos eventos hacen falta alrededor para que un punto sea núcleo de grupo.
#: Es el `MINIMO_ANTECEDENTES` de `spots.js`: por debajo de tres, la pantalla no
#: recomienda igual.
MINIMO_VECINOS = 3


def proyectar(filas: list[dict]) -> np.ndarray:
    """Latitud y longitud a metros, con las constantes de la rejilla."""
    return np.array(
        [
            [f["longitud"] * KM_POR_GRADO_LNG * 1000, f["latitud"] * KM_POR_GRADO_LAT * 1000]
            for f in filas
        ]
    )


def _reclasificados(antes: np.ndarray, despues: np.ndarray) -> float:
    """
    Qué proporción de los puntos cambió de grupo, sin contar renumeraciones.

    KMeans no promete que el grupo 3 de una corrida sea el grupo 3 de la
    siguiente, así que comparar etiquetas a secas contaría como cambio lo que
    solo es otro número. Se emparejan los grupos de las dos corridas de la forma
    que maximiza las coincidencias —un problema de asignación— y se cuenta lo que
    sobra. Lo que queda es movimiento de verdad.
    """
    etiquetas_antes = sorted(set(antes.tolist()))
    etiquetas_despues = sorted(set(despues.tolist()))
    coincidencias = np.zeros((len(etiquetas_antes), len(etiquetas_despues)))
    for i, a in enumerate(etiquetas_antes):
        for j, b in enumerate(etiquetas_despues):
            coincidencias[i, j] = np.sum((antes == a) & (despues == b))

    filas, columnas = linear_sum_assignment(-coincidencias)
    acertados = coincidencias[filas, columnas].sum()
    return float(1 - acertados / len(antes))


def comparar(semilla: int = 42) -> dict:
    filas = cargar()
    # `cargar` no trae las coordenadas con esos nombres; se sacan del CSV igual
    # que el resto, pero acá hacen falta explícitas.
    import csv

    from app.ml.caracteristicas import CARPETA_DATOS

    with (CARPETA_DATOS / "eventos_sinteticos.csv").open(encoding="utf-8") as f:
        coordenadas = {
            int(c["id"]): {"latitud": float(c["latitud"]), "longitud": float(c["longitud"])}
            for c in csv.DictReader(f)
        }
    for fila in filas:
        fila.update(coordenadas[fila["id"]])

    ordenadas = sorted(filas, key=lambda f: (f["publicado"], f["id"]))
    viejos = ordenadas[:-EVENTOS_NUEVOS]
    todos = ordenadas

    puntos_viejos = proyectar(viejos)
    puntos_todos = proyectar(todos)

    # La rejilla: cada punto cae donde cae, y punto. Se usa la clave que ya
    # trae el dataset, que es la misma que calcula `celda_de` — recalcularla acá
    # sería una segunda versión de la verdad esperando a desincronizarse.
    celdas_viejas = np.array([f["celda"] for f in viejos])
    celdas_todas = np.array([f["celda"] for f in todos])
    cuantas_celdas = len(set(celdas_viejas.tolist()))

    # KMeans con tantos grupos como celdas ocupadas, para que la comparación sea
    # a igual número de zonas y no a igual nombre.
    kmeans_antes = KMeans(n_clusters=cuantas_celdas, random_state=semilla, n_init=10)
    etiquetas_antes = kmeans_antes.fit_predict(puntos_viejos)
    kmeans_despues = KMeans(n_clusters=cuantas_celdas, random_state=semilla, n_init=10)
    etiquetas_despues = kmeans_despues.fit_predict(puntos_todos)[: len(viejos)]

    # DBSCAN, que además puede decir «este no es de ningún grupo».
    dbscan = DBSCAN(eps=RADIO_M, min_samples=MINIMO_VECINOS).fit(puntos_viejos)
    ruido = dbscan.labels_ == -1

    # Y cuánto abarca cada grupo, que es lo que resultó importar de verdad.
    grupos = []
    for etiqueta in sorted(set(dbscan.labels_.tolist()) - {-1}):
        dentro = puntos_viejos[dbscan.labels_ == etiqueta]
        grupos.append(
            {
                "eventos": int(len(dentro)),
                "ancho_km": float((dentro[:, 0].max() - dentro[:, 0].min()) / 1000),
                "alto_km": float((dentro[:, 1].max() - dentro[:, 1].min()) / 1000),
            }
        )
    grupos.sort(key=lambda g: -g["eventos"])
    mas_extenso = max(grupos, key=lambda g: max(g["ancho_km"], g["alto_km"])) if grupos else None
    #: Un grupo que cabe en 300 m no es una zona: es un recinto con otro nombre.
    de_un_recinto = sum(1 for g in grupos if max(g["ancho_km"], g["alto_km"]) < 0.3)

    return {
        "eventos": len(todos),
        "eventos_antes": len(viejos),
        "eventos_nuevos": EVENTOS_NUEVOS,
        "celdas_ocupadas": cuantas_celdas,
        "rejilla": {
            "reclasificados": _reclasificados(celdas_viejas, celdas_todas[: len(viejos)]),
            "sin_zona": 0.0,
            "zonas": cuantas_celdas,
        },
        "kmeans": {
            "reclasificados": _reclasificados(etiquetas_antes, etiquetas_despues),
            "rand_ajustado": float(adjusted_rand_score(etiquetas_antes, etiquetas_despues)),
            "sin_zona": 0.0,
            "zonas": cuantas_celdas,
        },
        "dbscan": {
            "sin_zona": float(np.mean(ruido)),
            "zonas": len(grupos),
            "mayor": grupos[0] if grupos else None,
            "mas_extenso": mas_extenso,
            "de_un_solo_recinto": de_un_recinto,
            "radio_m": RADIO_M,
            "minimo_vecinos": MINIMO_VECINOS,
        },
        "celda_mas_llena": max(
            (int(np.sum(celdas_viejas == c)) for c in set(celdas_viejas.tolist())), default=0
        ),
    }


def como_markdown(resultado: dict) -> str:
    rejilla, kmeans, dbscan = resultado["rejilla"], resultado["kmeans"], resultado["dbscan"]
    return "\n".join(
        [
            "# Rejilla fija contra agrupamiento aprendido",
            "",
            f"{resultado['eventos_antes']} eventos, más {resultado['eventos_nuevos']} publicados "
            "después. Coordenadas proyectadas a metros antes de agrupar: KMeans sobre latitud y "
            "longitud crudas estira el mapa un 20 % en una dirección, porque en Santiago un grado "
            "de longitud son ~92,9 km y uno de latitud ~111,32.",
            "",
            "## Los tres números",
            "",
            "| | Zonas | Se quedan sin zona | Cambian de zona al publicar "
            f"{resultado['eventos_nuevos']} eventos |",
            "|---|---|---|---|",
            f"| Rejilla de {LADO_CELDA_M} m | {rejilla['zonas']} | "
            f"{100 * rejilla['sin_zona']:.0f} % | **{100 * rejilla['reclasificados']:.0f} %** |",
            f"| KMeans | {kmeans['zonas']} | {100 * kmeans['sin_zona']:.0f} % | "
            f"**{100 * kmeans['reclasificados']:.0f} %** |",
            f"| DBSCAN | {dbscan['zonas']} | {100 * dbscan['sin_zona']:.1f} % | — |",
            "",
            "## Qué dice cada columna",
            "",
            f"**KMeans reclasifica el {100 * kmeans['reclasificados']:.0f} % de los eventos que "
            "nadie tocó.** Se publicaron veinte eventos nuevos —una semana tranquila— y los "
            "centroides se recolocaron, así que eventos de hace un año cambiaron de zona. Para un "
            "organizador eso significa que la recomendación que vio ayer puede ser otra hoy sin "
            "que él haya hecho nada, y **una recomendación que cambia porque alguien publicó un "
            "evento no es una recomendación**. El índice de Rand ajustado entre las dos "
            f"particiones es {kmeans['rand_ajustado']:.3f}: 1,0 sería la misma partición.",
            "",
            f"**DBSCAN no falla por donde se esperaba.** El plan anticipaba que dejaría un 25-35 % "
            f"de los eventos sin zona; se midió y son el {100 * dbscan['sin_zona']:.1f} %. La "
            "predicción estaba equivocada y el problema real es otro, más grave y más fácil de "
            "enseñar.",
            "",
            f"De sus {dbscan['zonas']} grupos, **{dbscan['de_un_solo_recinto']} caben en menos de "
            "300 metros**: no son zonas, son recintos con otro nombre. Y el más extenso abarca "
            f"{dbscan['mas_extenso']['ancho_km']:.1f} × {dbscan['mas_extenso']['alto_km']:.1f} km "
            f"con el {100 * dbscan['mas_extenso']['eventos'] / resultado['eventos_antes']:.0f} % de "
            "los eventos dentro, porque el encadenado une el centro entero en una sola mancha.",
            "",
            "O sea que DBSCAN entrega, a la vez, zonas demasiado chicas para ser zonas y una "
            "demasiado grande para significar algo. Y las dos cosas salen del mismo radio: no hay "
            "un valor que arregle las dos, porque la ciudad no tiene una sola densidad.",
            "",
            "**La rejilla reclasifica cero, y no por suerte.** `celda_de(lat, lng)` es aritmética "
            "pura: divide y redondea. No depende de qué otros eventos existan, así que publicar "
            "uno nuevo no puede mover a ninguno. Lo mismo la vuelve auditable — se puede dibujar "
            "la celda exacta sobre la que se midió — y defendible en unidades físicas: 800 m son "
            "diez minutos caminando, y un `k` no es nada.",
            "",
            "## Lo que esto no dice",
            "",
            "Que KMeans y DBSCAN sean malos algoritmos. Son los correctos para descubrir "
            "estructura donde no se sabe qué buscar. Acá la estructura se conoce —una ciudad con "
            "distancias que importan en metros— y lo que hace falta es una partición **estable**, "
            "que es otro requisito. La comparación está para poder decir eso con números en vez "
            "de con una preferencia.",
            "",
        ]
    )


def main() -> None:
    partes = argparse.ArgumentParser(description="Compara la rejilla con KMeans y DBSCAN.")
    partes.add_argument("--semilla", type=int, default=42)
    partes.add_argument("--carpeta", type=Path, default=CARPETA_ARTEFACTOS)
    args = partes.parse_args()

    resultado = comparar(args.semilla)
    print(f"{resultado['eventos_antes']} eventos + {resultado['eventos_nuevos']} nuevos")
    print(f"  rejilla: reclasifica {100*resultado['rejilla']['reclasificados']:.1f}% · "
          f"sin zona {100*resultado['rejilla']['sin_zona']:.0f}%")
    print(f"  KMeans:  reclasifica {100*resultado['kmeans']['reclasificados']:.1f}% · "
          f"Rand ajustado {resultado['kmeans']['rand_ajustado']:.3f}")
    print(f"  DBSCAN:  sin zona {100*resultado['dbscan']['sin_zona']:.1f}% · "
          f"{resultado['dbscan']['zonas']} grupos")

    args.carpeta.mkdir(parents=True, exist_ok=True)
    (args.carpeta / "informe_zonificacion.md").write_text(
        como_markdown(resultado), encoding="utf-8"
    )
    (args.carpeta / "zonificacion.json").write_text(
        json.dumps(resultado, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print(f"\nescrito en {args.carpeta}")


if __name__ == "__main__":
    main()
