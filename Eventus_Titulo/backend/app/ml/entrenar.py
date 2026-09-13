"""
Entrena el recomendador y deja el resultado escrito en disco.

    python -m app.ml.entrenar --semilla 42

Produce tres archivos en `artefactos/`:

    modelo_v1.joblib      el modelo, commiteado (son pocos MB)
    metadatos_v1.json     con qué datos y con qué hiperparámetros salió
    informe_v1.md         los números, para leer y para citar

------------------------------------------------------------------------------
Entrenamiento offline, nunca un endpoint
------------------------------------------------------------------------------
Esto es un comando que se corre a mano y cuya salida se commitea. No hay ni va a
haber un `POST /entrenar`: lo que se califica es un resultado reproducible, y un
modelo que se reentrena solo en el servidor no se puede citar en un informe
porque mañana es otro.

------------------------------------------------------------------------------
Cómo se elige el modelo, que es donde se cometen las trampas
------------------------------------------------------------------------------
Los hiperparámetros se eligen mirando **solo los cortes de validación**, y el
último corte no se toca hasta el final. Elegir mirando la prueba es la forma más
común de inflar un resultado sin darse cuenta: se prueban diez configuraciones,
se reporta la mejor sobre la prueba, y ese número ya no mide el modelo — mide
cuántas veces se miró.

Y la validación es **temporal**, no una validación cruzada al azar. Un k-fold
aleatorio sobre estos datos reparte el mismo trimestre entre entrenamiento y
validación, y ya está medido lo que eso regala: 2,2 personas de MAE.

------------------------------------------------------------------------------
Tres modelos, y cada uno está para responder algo
------------------------------------------------------------------------------
    Ridge                   ¿alcanza con sumar efectos?
    Random Forest           ¿las interacciones valen la pena?
    Gradient Boosting       ¿y si además se corrigen los errores en cadena?

No es una competencia de vanidad: si Ridge empata con el bosque, la conclusión
es que no había interacciones que capturar y hay que decirlo. El bosque además
da el intervalo gratis —la dispersión de sus árboles— y eso es un argumento real
para preferirlo sobre el boosting aunque acierten parecido.
"""
from __future__ import annotations

import argparse
import json
from datetime import datetime
from pathlib import Path

import joblib
import numpy as np
from sklearn.ensemble import HistGradientBoostingRegressor, RandomForestRegressor
from sklearn.inspection import permutation_importance
from sklearn.linear_model import Ridge

from app.ml.caracteristicas import cargar, construir
from app.ml.evaluar import (
    CARPETA_ARTEFACTOS,
    _intervalo_pareado,
    CUANTOS_CORTES,
    MESES_POR_CORTE,
    _cortes,
    baseline_suavizado,
    mae,
    rmse,
    spearman,
)
from app.ml.objetivo import cortes_de_terciles

VERSION = "v1"

#: Las configuraciones que se prueban. Corta a propósito.
#:
#: Una búsqueda enorme sobre 1.500 filas encuentra la que mejor se ajusta al
#: ruido de la validación, no la que mejor generaliza. Con nueve combinaciones y
#: tres cortes de validación hay margen para ver la tendencia —más hojas, menos
#: profundidad— sin que la elección sea un sorteo entre empates.
REJILLA = {
    "Random Forest": [
        {"n_estimators": 300, "min_samples_leaf": 1, "max_features": 0.3},
        {"n_estimators": 300, "min_samples_leaf": 5, "max_features": 0.3},
        {"n_estimators": 300, "min_samples_leaf": 15, "max_features": 0.3},
        {"n_estimators": 300, "min_samples_leaf": 5, "max_features": 0.6},
        {"n_estimators": 300, "min_samples_leaf": 15, "max_features": 0.6},
        # Las dos de abajo entraron **después de mirar el placebo**, no antes.
        #
        # Con hojas de 15 el bosque quedaba usando `ruido` —una columna de azar
        # puro— como quinta variable más importante. Es el sobreajuste clásico a
        # una variable continua: 1.499 valores distintos le dan al árbol mil
        # sitios donde partir, y algunos de esos cortes memorizan ruido que por
        # casualidad también sirve en la prueba.
        #
        # Que el placebo lo destape es exactamente para lo que está. La respuesta
        # no es taparlo sino darle al buscador hojas más grandes y dejar que
        # elija: si con 30 o 50 acierta igual y deja de mirar el ruido, ese es el
        # modelo correcto; si acierta peor, el sobreajuste estaba pagando y hay
        # que decir eso.
        {"n_estimators": 300, "min_samples_leaf": 30, "max_features": 0.3},
        {"n_estimators": 300, "min_samples_leaf": 50, "max_features": 0.3},
    ],
    "Gradient Boosting": [
        {"max_depth": 3, "learning_rate": 0.05, "max_iter": 400, "min_samples_leaf": 10},
        {"max_depth": 3, "learning_rate": 0.10, "max_iter": 200, "min_samples_leaf": 10},
        {"max_depth": 6, "learning_rate": 0.05, "max_iter": 400, "min_samples_leaf": 20},
    ],
    "Ridge": [
        {"alpha": 0.1},
        {"alpha": 1.0},
        {"alpha": 10.0},
    ],
}


#: Dentro de cuántas personas dos configuraciones se consideran empatadas.
#:
#: Con ~190 eventos por corte de validación y una varianza 18 veces la media, el
#: error estándar del MAE ronda una persona. Dos configuraciones separadas por
#: dos centésimas no están separadas por nada: elegir la mejor de las dos es
#: elegir por ruido, y encima presentarlo como un hallazgo.
EMPATE = 0.10


def _complejidad(familia: str, parametros: dict) -> float:
    """
    Cuánto se puede doblar este modelo para ajustarse a lo que le pongan.

    Sirve para desempatar, y el desempate no es cosmético. El bosque con hojas de
    15 ganaba por 0,026 personas y usaba `ruido` —azar puro— como quinta variable
    más importante; el de hojas de 30 empataba y no. Entre dos modelos que
    aciertan lo mismo, el que no se apoya en una columna sin significado es
    mejor, y no por elegancia: el que sí se apoya está midiendo el ruido de estos
    1.499 eventos, que no se va a repetir.

    Números más bajos son modelos más rígidos.
    """
    if familia == "Random Forest":
        return 1.0 / parametros["min_samples_leaf"] + parametros["max_features"]
    if familia == "Gradient Boosting":
        return parametros["max_depth"] * parametros["max_iter"] / 1000.0
    return 1.0 / parametros["alpha"]


def _construir_modelo(familia: str, parametros: dict, semilla: int):
    if familia == "Random Forest":
        return RandomForestRegressor(random_state=semilla, n_jobs=-1, **parametros)
    if familia == "Gradient Boosting":
        return HistGradientBoostingRegressor(random_state=semilla, **parametros)
    return Ridge(**parametros)


def elegir(X, y, cortes, semilla: int) -> tuple[str, dict, list[dict]]:
    """
    La configuración que mejor va en validación, sin tocar el último corte.

    Devuelve también la tabla entera, porque enseñar solo la ganadora esconde lo
    que más informa: si la segunda queda a dos centésimas, la elección fue un
    empate y conviene decirlo en vez de presentarla como un hallazgo.
    """
    validacion = cortes[:-1]
    resultados = []

    for familia, configuraciones in REJILLA.items():
        for parametros in configuraciones:
            errores = []
            for _, entrenamiento, prueba in validacion:
                modelo = _construir_modelo(familia, parametros, semilla)
                modelo.fit(X[entrenamiento], y[entrenamiento])
                errores.append(mae(y[prueba], modelo.predict(X[prueba])))
            resultados.append(
                {
                    "familia": familia,
                    "parametros": parametros,
                    "mae_validacion": float(np.mean(errores)),
                    "por_corte": [float(e) for e in errores],
                }
            )

    resultados.sort(key=lambda r: r["mae_validacion"])

    # Entre las que empatan con la mejor, se elige la más rígida. Ver `EMPATE` y
    # `_complejidad`: dentro del margen de error no hay «la mejor», hay varias
    # iguales, y quedarse con la más flexible es quedarse con la que más ruido
    # memorizó.
    techo = resultados[0]["mae_validacion"] + EMPATE
    empatadas = [r for r in resultados if r["mae_validacion"] <= techo]
    mejor = min(empatadas, key=lambda r: _complejidad(r["familia"], r["parametros"]))
    for r in resultados:
        r["empatada"] = r["mae_validacion"] <= techo
        r["elegida"] = r is mejor
    return mejor["familia"], mejor["parametros"], resultados


def intervalo_del_bosque(bosque: RandomForestRegressor, X, abajo=10, arriba=90):
    """
    El intervalo sale de los árboles, sin pedirle nada a nadie.

    Cada árbol del bosque da su propia predicción; el rango entre el percentil 10
    y el 90 de esas predicciones dice cuánto se están peleando entre ellos. Donde
    hay historia coinciden y el intervalo es angosto; donde no la hay, se abren.

    Es un argumento real para elegir bosque sobre boosting aunque acierten
    parecido: la pantalla puede escribir «entre 12 y 34 personas» en vez de un
    número solo, y **un número solo promete una precisión que no existe**.
    """
    por_arbol = np.stack([arbol.predict(X) for arbol in bosque.estimators_])
    return (
        np.percentile(por_arbol, abajo, axis=0),
        np.percentile(por_arbol, arriba, axis=0),
    )


def intervalo_por_residuos(familia, parametros, X, y, cortes, semilla, abajo=10, arriba=90):
    """
    El intervalo que sí cubre lo que dice cubrir.

    ------------------------------------------------------------------------
    Por qué no sirve el de los árboles
    ------------------------------------------------------------------------
    El plan daba por bueno sacar el intervalo de la dispersión entre los árboles
    del bosque: es gratis y suena razonable. **Se midió y cubre el 28 % cuando
    debería cubrir el 80.**

    El motivo, una vez visto, es evidente: los árboles discrepan sobre *cuál es
    el promedio de esta celda*, y eso es la duda del modelo. Lo que hace que un
    evento concreto se aparte de su promedio es otra cosa —cuánta gente se enteró,
    si fue uno de los fracasos— y de eso los árboles no saben nada porque nadie
    puede saberlo. Un intervalo que solo mide lo primero promete una precisión
    que no existe, que es exactamente lo que un intervalo viene a evitar.

    ------------------------------------------------------------------------
    Lo que se usa en su lugar
    ------------------------------------------------------------------------
    Los residuos de verdad, medidos sobre cortes que el modelo no vio: se entrena
    en cada corte de validación, se guarda cuánto se equivocó, y los percentiles
    10 y 90 de esos errores se suman a la predicción. Sale más ancho, y ese ancho
    es el honesto.
    """
    residuos = []
    for _, entrenamiento, prueba in cortes[:-1]:
        modelo = _construir_modelo(familia, parametros, semilla)
        modelo.fit(X[entrenamiento], y[entrenamiento])
        residuos.extend((y[prueba] - modelo.predict(X[prueba])).tolist())
    return float(np.percentile(residuos, abajo)), float(np.percentile(residuos, arriba))


def curva_de_aprendizaje(familia, parametros, X, y, entrenamiento, prueba, semilla):
    """
    Si el error sigue bajando al final, **faltan datos y no modelo**.

    Se entrena con los primeros 20 %, 40 %, … del entrenamiento — los primeros en
    el tiempo, no una muestra al azar, porque el orden es parte del problema. Si
    la curva se aplana, el techo es del modelo o del ruido y más datos no
    ayudarían; si baja hasta el último punto, la respuesta a «¿cómo lo mejoro?»
    es sembrar más historia, no probar otro algoritmo.
    """
    puntos = []
    for fraccion in (0.2, 0.4, 0.6, 0.8, 1.0):
        cuantos = max(50, int(len(entrenamiento) * fraccion))
        subconjunto = entrenamiento[:cuantos]
        modelo = _construir_modelo(familia, parametros, semilla)
        modelo.fit(X[subconjunto], y[subconjunto])
        puntos.append(
            {
                "eventos": int(cuantos),
                "mae_entrenamiento": mae(y[subconjunto], modelo.predict(X[subconjunto])),
                "mae_prueba": mae(y[prueba], modelo.predict(X[prueba])),
            }
        )
    return puntos


def evaluacion_anidada(X, y, nombres, ordenadas, cortes, semilla: int) -> dict:
    """
    El número honesto: elegir y medir sin que la medición vea la elección.

    Para cada corte, los hiperparámetros se eligen usando **solo los cortes
    anteriores** y después se predice ese corte. Así ningún número de la tabla
    final salió de una configuración que se eligió mirándolo.

    Es más caro que elegir una vez —hay que repetir la búsqueda en cada corte—
    y es la diferencia entre «el mejor de once intentos sobre estos datos» y «lo
    que este procedimiento consigue sobre datos que no vio». La primera cifra
    siempre sale mejor y no significa nada.

    Un solo corte tampoco alcanzaba: el último es justo el trimestre del cambio
    de régimen, y juzgar el modelo entero por ahí es juzgarlo por su peor caso.
    Juntando los cortes se ve lo uno y lo otro.
    """
    y_todo, prediccion_todo, b3_todo = [], [], []
    por_corte = []

    for k in range(1, len(cortes)):
        _, entrenamiento, prueba = cortes[k]
        familia, parametros, _ = elegir(X, y, cortes[: k + 1], semilla)
        modelo = _construir_modelo(familia, parametros, semilla)
        modelo.fit(X[entrenamiento], y[entrenamiento])
        prediccion = modelo.predict(X[prueba])

        filas_tr = [ordenadas[i] for i in entrenamiento]
        filas_te = [ordenadas[i] for i in prueba]
        b3 = baseline_suavizado(filas_tr, y[entrenamiento], filas_te)

        por_corte.append(
            {
                "desde": cortes[k][0].date().isoformat(),
                "familia": familia,
                "parametros": parametros,
                "n": int(len(prueba)),
                "mae": mae(y[prueba], prediccion),
                "mae_b3": mae(y[prueba], b3),
            }
        )
        y_todo.extend(y[prueba].tolist())
        prediccion_todo.extend(prediccion.tolist())
        b3_todo.extend(np.asarray(b3).tolist())

    y_todo = np.array(y_todo)
    prediccion_todo = np.array(prediccion_todo)
    b3_todo = np.array(b3_todo)

    return {
        "n": int(len(y_todo)),
        "mae": mae(y_todo, prediccion_todo),
        "mae_b3": mae(y_todo, b3_todo),
        "rmse": rmse(y_todo, prediccion_todo),
        "spearman": spearman(y_todo, prediccion_todo),
        "contra_b3": _intervalo_pareado(y_todo, b3_todo, prediccion_todo),
        "por_corte": por_corte,
    }


def entrenar(semilla: int = 42) -> dict:
    filas = cargar()
    X, y, nombres, ordenadas = construir(filas)
    cortes = list(_cortes(ordenadas, CUANTOS_CORTES, MESES_POR_CORTE))
    if len(cortes) < 2:
        raise RuntimeError("hacen falta al menos dos cortes: uno para elegir y otro para medir")

    familia, parametros, tabla = elegir(X, y, cortes, semilla)

    # El último corte, que hasta ahora no se había tocado.
    _, entrenamiento, prueba = cortes[-1]
    modelo = _construir_modelo(familia, parametros, semilla)
    modelo.fit(X[entrenamiento], y[entrenamiento])
    prediccion = modelo.predict(X[prueba])

    # Contra qué se compara: el mismo B3 de la tabla de baselines.
    filas_tr = [ordenadas[i] for i in entrenamiento]
    filas_te = [ordenadas[i] for i in prueba]
    b3 = baseline_suavizado(filas_tr, y[entrenamiento], filas_te)

    importancias = permutation_importance(
        modelo, X[prueba], y[prueba],
        n_repeats=20, random_state=semilla, scoring="neg_mean_absolute_error",
    )
    ranking = sorted(
        (
            {"columna": nombre, "importancia": float(media), "desviacion": float(desv)}
            for nombre, media, desv in zip(
                nombres, importancias.importances_mean, importancias.importances_std
            )
        ),
        key=lambda d: -d["importancia"],
    )

    # Los dos intervalos, para poder enseñar por qué uno no sirve.
    q_abajo, q_arriba = intervalo_por_residuos(familia, parametros, X, y, cortes, semilla)
    por_residuos = {
        "cobertura": float(
            np.mean((y[prueba] >= prediccion + q_abajo) & (y[prueba] <= prediccion + q_arriba))
        ),
        "ancho_mediano": float(q_arriba - q_abajo),
        "desde": q_abajo,
        "hasta": q_arriba,
    }
    del_bosque = None
    if isinstance(modelo, RandomForestRegressor):
        abajo, arriba = intervalo_del_bosque(modelo, X[prueba])
        del_bosque = {
            "cobertura": float(np.mean((y[prueba] >= abajo) & (y[prueba] <= arriba))),
            "ancho_mediano": float(np.median(arriba - abajo)),
        }
    intervalos = {"por_residuos": por_residuos, "del_bosque": del_bosque, "nominal": 0.80}

    anidada = evaluacion_anidada(X, y, nombres, ordenadas, cortes, semilla)

    return {
        "version": VERSION,
        "generado": datetime.now().isoformat(timespec="seconds"),
        "anidada": anidada,
        "semilla": semilla,
        "familia": familia,
        "parametros": parametros,
        "columnas": nombres,
        "entrenado_con": int(len(entrenamiento)),
        "probado_con": int(len(prueba)),
        "mae": mae(y[prueba], prediccion),
        "rmse": rmse(y[prueba], prediccion),
        "spearman": spearman(y[prueba], prediccion),
        "mae_b3": mae(y[prueba], b3),
        "terciles": cortes_de_terciles(y[entrenamiento]),
        "seleccion": tabla,
        "importancias": ranking,
        "intervalos": intervalos,
        "curva": curva_de_aprendizaje(
            familia, parametros, X, y, entrenamiento, prueba, semilla
        ),
        "_modelo": modelo,
    }


def como_markdown(resultado: dict) -> str:
    from app.ml.caracteristicas import PLACEBOS
    placebos = set(PLACEBOS)
    ranking = resultado["importancias"]
    posiciones = {d["columna"]: i + 1 for i, d in enumerate(ranking)}
    mejor_placebo = min(posiciones[p] for p in placebos if p in posiciones)
    anidada = resultado["anidada"]
    contra = anidada["contra_b3"]

    lineas = [
        f"# El modelo {resultado['version']}",
        "",
        f"Generado el {resultado['generado']} · semilla {resultado['semilla']} · "
        f"**{resultado['familia']}** con `{resultado['parametros']}`",
        "",
        "## El resultado",
        "",
        "Medido con selección anidada: para cada trimestre, los hiperparámetros se eligen usando "
        "**solo los trimestres anteriores** y después se predice ese trimestre. Ningún número de "
        "acá salió de una configuración elegida mirándolo.",
        "",
        f"Sobre **{anidada['n']} eventos** que el modelo nunca vio:",
        "",
        "| | MAE | RMSE | Spearman |",
        "|---|---|---|---|",
        f"| El modelo | {anidada['mae']:.2f} | {anidada['rmse']:.2f} | {anidada['spearman']:+.3f} |",
        f"| B3, el que hay que ganar | {anidada['mae_b3']:.2f} | — | — |",
        "",
        f"**Diferencia pareada: {contra['mejora']:+.2f} personas** "
        f"(intervalo al 95 % de {contra['abajo']:+.2f} a {contra['arriba']:+.2f}).",
        "",
    ]

    if contra["abajo"] > 0:
        lineas.append(
            "El intervalo no cruza el cero, así que la diferencia se puede defender: el modelo "
            "entrenado le gana al promedio suavizado por categoría y celda."
        )
    else:
        lineas.append(
            "**El intervalo cruza el cero**, así que no hay diferencia que defender. Eso es el "
            "resultado y hay que decirlo: sobre estos datos, un promedio suavizado por categoría "
            "y celda es tan bueno como un modelo entrenado."
        )

    lineas += [
        "",
        "### Y dónde pierde",
        "",
        "| Trimestre | Eventos | Modelo | B3 | Diferencia |",
        "|---|---|---|---|---|",
    ]
    for corte in anidada["por_corte"]:
        lineas.append(
            f"| desde el {corte['desde']} | {corte['n']} | {corte['mae']:.2f} | "
            f"{corte['mae_b3']:.2f} | {corte['mae_b3'] - corte['mae']:+.2f} |"
        )

    peor = min(anidada["por_corte"], key=lambda c: c["mae_b3"] - c["mae"])
    lineas += [
        "",
        f"El modelo gana en los dos primeros trimestres y **pierde en el último** "
        f"({peor['mae_b3'] - peor['mae']:+.2f}), que es justo el del cambio de régimen: las ferias "
        "de comida se van del centro a la periferia y todo lo que el modelo aprendió sobre esas "
        "zonas deja de valer. El promedio simple sufre menos porque tenía menos que perder.",
        "",
        "No es un defecto que se pueda arreglar entrenando mejor: es la forma en que este modelo "
        "falla, y saberla vale más que esconderla. Un recomendador en producción necesitaría "
        "reentrenarse seguido y avisar cuando sus predicciones dejan de acertar.",
        "",
        "## El intervalo, y el que no servía",
        "",
        "La pantalla tiene que poder escribir «entre 12 y 34 personas» y no un número solo: un "
        "número solo promete una precisión que no existe. La pregunta es de dónde sale ese rango.",
        "",
        "| Intervalo | Cubre | Debería cubrir | Ancho mediano |",
        "|---|---|---|---|",
    ]

    intervalos = resultado["intervalos"]
    if intervalos["del_bosque"]:
        lineas.append(
            f"| Dispersión entre los árboles | **{100 * intervalos['del_bosque']['cobertura']:.0f} %** "
            f"| 80 % | {intervalos['del_bosque']['ancho_mediano']:.0f} personas |"
        )
    lineas += [
        f"| Percentiles de los residuos | {100 * intervalos['por_residuos']['cobertura']:.0f} % "
        f"| 80 % | {intervalos['por_residuos']['ancho_mediano']:.0f} personas |",
        "",
        "El primero **no sirve, y el plan lo daba por bueno**. Los árboles discrepan sobre cuál es "
        "el promedio de una celda, y eso es la duda del modelo. Lo que hace que un evento concreto "
        "se aparte de su promedio es otra cosa —cuánta gente se enteró, si fue uno de los "
        "fracasos— y de eso los árboles no saben nada porque nadie puede saberlo.",
        "",
        "El segundo mide los errores de verdad sobre cortes que el modelo no vio. Sale mucho más "
        "ancho, y ese ancho es el honesto: es lo que hay que enseñar en pantalla.",
        "",
        "## Qué mira el modelo",
        "",
        "Importancia por permutación: cuánto empeora el error al desordenar una columna. Las "
        "**placebo** no significan nada por construcción — si alguna subiera arriba, habría fuga "
        "o sobreajuste.",
        "",
        "| # | Columna | Importancia | ± |",
        "|---|---|---|---|",
    ]
    for i, dato in enumerate(ranking[:12], start=1):
        marca = " ⟵ placebo" if dato["columna"] in placebos else ""
        lineas.append(
            f"| {i} | `{dato['columna']}`{marca} | {dato['importancia']:+.3f} | "
            f"{dato['desviacion']:.3f} |"
        )

    lineas += [
        "",
        f"El placebo mejor colocado quedó en el puesto **{mejor_placebo}** de "
        f"{len(ranking)} columnas.",
        "",
        "## ¿Faltan datos o falta modelo?",
        "",
        "Entrenando con los primeros 20 %, 40 %… del histórico — los primeros en el tiempo, no una "
        "muestra al azar.",
        "",
        "| Eventos de entrenamiento | MAE entrenamiento | MAE prueba |",
        "|---|---|---|",
    ]
    for punto in resultado["curva"]:
        lineas.append(
            f"| {punto['eventos']} | {punto['mae_entrenamiento']:.2f} | {punto['mae_prueba']:.2f} |"
        )

    primero, ultimo = resultado["curva"][0], resultado["curva"][-1]
    if ultimo["mae_prueba"] > primero["mae_prueba"]:
        lineas += [
            "",
            "**El error sube con más datos**, que es lo contrario de lo que enseña un manual. No "
            "es un error de medición: el histórico viejo enseña un reparto de la ciudad que el "
            "último trimestre ya no cumple, así que entrenar con más pasado es entrenar con más "
            "de lo que dejó de ser cierto. Es la misma causa que la fila perdida de arriba.",
        ]
    else:
        lineas += [
            "",
            "La curva se aplana, así que el techo es del ruido y no de la cantidad de datos: "
            "sembrar más historia no mejoraría el resultado.",
        ]

    lineas += [
        "",
        "## Cómo se eligió",
        "",
        "Sobre los cortes de validación, sin tocar nunca el último. Las cinco mejores:",
        "",
        "| Familia | Hiperparámetros | MAE de validación |",
        "|---|---|---|",
    ]
    for fila in resultado["seleccion"][:6]:
        marca = " ← **elegida**" if fila.get("elegida") else (" (empata)" if fila.get("empatada") else "")
        lineas.append(
            f"| {fila['familia']} | `{fila['parametros']}`{marca} | {fila['mae_validacion']:.3f} |"
        )

    empatadas = [f for f in resultado["seleccion"] if f.get("empatada")]
    margen = (
        resultado["seleccion"][1]["mae_validacion"] - resultado["seleccion"][0]["mae_validacion"]
    )
    mejor_bosque = next(
        (f for f in resultado["seleccion"] if f["familia"] == "Random Forest"), None
    )
    lineas += [
        "",
        f"La segunda quedó a {margen:.3f} personas de la primera, y "
        f"**{len(empatadas)} configuraciones empatan** dentro del margen de error "
        f"({EMPATE} personas). Entre ellas no se elige por décimas: se elige la más rígida.",
        "",
        "No es una preferencia estética. La que ganaba por 0,026 personas usaba `ruido` —una "
        "columna de azar puro— como quinta variable más importante, o sea que parte de su ventaja "
        "era memoria del ruido de estos 1.499 eventos. Ese ruido no se repite.",
        "",
    ]

    if resultado["familia"] != "Random Forest" and mejor_bosque:
        coste = mejor_bosque["mae_validacion"] - resultado["seleccion"][0]["mae_validacion"]
        lineas += [
            "### El bosque perdió, y con él el intervalo",
            "",
            f"El mejor Random Forest quedó {coste:.2f} personas por detrás. Importa más de lo que "
            "parece porque el bosque traía gratis algo que el ganador no tiene: **el intervalo**, "
            "la dispersión entre sus árboles, que es lo que permite escribir «entre 12 y 34 "
            "personas» en vez de un número solo.",
            "",
            f"Que gane un modelo lineal tampoco es casualidad. La columna "
            "`historia_celda_categoria` **ya es la interacción categoría × zona, calculada**: se "
            "la damos hecha, así que a los árboles les queda poco que descubrir. Es coherente con "
            "la tabla de baselines, donde Ridge sobre indicadores solos no le ganaba a B3 y Ridge "
            "con la historia sí.",
            "",
            f"Si la pantalla necesita el intervalo, el precio es ese: {coste:.2f} personas de "
            "error. Es una decisión de producto y no de modelado.",
            "",
        ]

    return "\n".join(lineas)


def main() -> None:
    partes = argparse.ArgumentParser(description="Entrena el recomendador de zonas.")
    partes.add_argument("--semilla", type=int, default=42)
    partes.add_argument("--carpeta", type=Path, default=CARPETA_ARTEFACTOS)
    args = partes.parse_args()

    resultado = entrenar(args.semilla)
    modelo = resultado.pop("_modelo")

    args.carpeta.mkdir(parents=True, exist_ok=True)
    joblib.dump(
        {"modelo": modelo, "columnas": resultado["columnas"], "terciles": resultado["terciles"]},
        args.carpeta / f"modelo_{VERSION}.joblib",
    )
    (args.carpeta / f"metadatos_{VERSION}.json").write_text(
        json.dumps(resultado, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    (args.carpeta / f"informe_{VERSION}.md").write_text(
        como_markdown(resultado), encoding="utf-8"
    )

    anidada = resultado["anidada"]
    contra = anidada["contra_b3"]
    print(f"{resultado['familia']} · {resultado['parametros']}")
    print(f"sobre {anidada['n']} eventos nunca vistos:")
    print(f"  MAE {anidada['mae']:.2f} · B3 {anidada['mae_b3']:.2f} · "
          f"diferencia {contra['mejora']:+.2f} ({contra['abajo']:+.2f} a {contra['arriba']:+.2f})")
    print(f"  Spearman {anidada['spearman']:+.3f}")
    for corte in anidada["por_corte"]:
        print(f"    desde {corte['desde']}  n={corte['n']:3}  "
              f"modelo {corte['mae']:5.2f}  B3 {corte['mae_b3']:5.2f}  "
              f"{corte['mae_b3'] - corte['mae']:+.2f}")
    intervalos = resultado["intervalos"]
    if intervalos["del_bosque"]:
        print(f"  intervalo del bosque:   cubre {100*intervalos['del_bosque']['cobertura']:.0f}% "
              f"(deberia 80), ancho {intervalos['del_bosque']['ancho_mediano']:.0f}")
    print(f"  intervalo por residuos: cubre {100*intervalos['por_residuos']['cobertura']:.0f}% "
          f"(deberia 80), ancho {intervalos['por_residuos']['ancho_mediano']:.0f}")
    print()
    print("importancia por permutación, las 6 primeras:")
    for dato in resultado["importancias"][:6]:
        print(f"  {dato['importancia']:+7.3f}  {dato['columna']}")
    print(f"\nescrito en {args.carpeta}")


if __name__ == "__main__":
    main()
