"""
Contra qué se mide el modelo, y por qué esos y no otros.

    python -m app.ml.evaluar

------------------------------------------------------------------------------
Un número solo no es un resultado
------------------------------------------------------------------------------
«El modelo tiene un error medio de 6 personas» no dice nada. ¿Comparado con qué?
Predecir siempre el promedio de la ciudad también da un número, y a veces uno
parecido. Lo que convierte una cifra en un resultado es la escala en la que se
lee, y esa escala son los baselines: de lo más tonto que se puede hacer hasta lo
mejor que se podría hacer sabiéndolo todo.

    B0  el promedio de todo                      lo más tonto que hay
    B1  el promedio de la categoría
    B2  el promedio de la celda
    B3  el promedio de categoría × celda, suavizado    ← EL QUE HAY QUE GANAR
    B4  Ridge sobre las mismas columnas
    B5  la heurística de tres términos de `spots.js`   ← el sistema experto propio
    B6  el oráculo: el valor esperado del generador    ← el techo alcanzable

**B3 es el que importa.** Es sencillo, no se entrena, cualquiera lo entiende y es
sorprendentemente difícil de ganar. Si el modelo no le gana, no hay resultado, y
lo que hay que hacer es decirlo — no buscar la métrica en la que sí gane.

**B6 es el techo.** Es el promedio verdadero con el que el generador sorteó cada
evento, sin el ruido: ningún modelo puede hacerlo mejor, porque lo que queda por
debajo es azar por construcción. Que su error no sea cero es la prueba de que el
dataset tiene ruido de verdad.

Con esos dos extremos, el resultado se puede decir en una frase:

    señal recuperada = (error de B3 − error del modelo)
                       ─────────────────────────────────
                       (error de B3 − error del oráculo)

O sea: de todo lo que quedaba por ganar sobre el promedio simple, cuánto ganó.

------------------------------------------------------------------------------
Y el error promedio también esconde cosas
------------------------------------------------------------------------------
Por eso se reporta **estratificado por cuánta historia tenía cada zona**. Un
modelo que acierta donde hay 40 antecedentes y falla donde hay 2 tiene un
promedio decente y es inútil, porque la pregunta que le hacen de verdad es casi
siempre sobre una zona de la que sabe poco.
"""
from __future__ import annotations

import argparse
import csv
import json
from datetime import datetime, timedelta
from pathlib import Path

import numpy as np
from scipy.stats import spearmanr
from sklearn.linear_model import Ridge, LinearRegression

from app.ml.caracteristicas import (
    CARPETA_DATOS,
    MINIMO_ANTECEDENTES,
    cargar,
    construir,
    particion_temporal,
)

CARPETA_ARTEFACTOS = Path(__file__).resolve().parent / "artefactos"


# ---------------------------------------------------------------------------
# La verdad oculta, que solo toca el oráculo
# ---------------------------------------------------------------------------
def cargar_verdad(carpeta: Path = CARPETA_DATOS) -> dict[int, float]:
    """
    El `mu` sin ruido de cada evento, para B6 y para nada más.

    Vive en un archivo aparte justamente para que llegar hasta él sea un acto
    deliberado. Esta función es el único sitio del proyecto que lo abre, y su
    resultado no se mezcla nunca con la matriz de características.
    """
    verdad = {}
    with (carpeta / "verdad_oculta.csv").open(encoding="utf-8") as f:
        for fila in csv.DictReader(f):
            verdad[int(fila["id"])] = float(fila["mu_verdadero"])
    return verdad


# ---------------------------------------------------------------------------
# Métricas
# ---------------------------------------------------------------------------
def mae(y, prediccion) -> float:
    return float(np.mean(np.abs(np.asarray(y) - np.asarray(prediccion))))


def rmse(y, prediccion) -> float:
    return float(np.sqrt(np.mean((np.asarray(y) - np.asarray(prediccion)) ** 2)))


def spearman(y, prediccion) -> float:
    """
    Cuánto coincide el **orden**, que es lo que la pantalla enseña.

    El MAE mide si el número está cerca; esto mide si el ranking está bien. Para
    un recomendador que muestra cinco zonas ordenadas, lo segundo importa más: si
    predice 18 donde hubo 25 pero acierta cuál es la mejor zona, sirve.
    """
    # `ptp` (máximo menos mínimo) y no `std`: la desviación de un vector
    # constante **no da cero exacto**. La media acumula redondeo al sumar, así
    # que queda a un ULP del valor y las desviaciones salen del orden de 1e-15.
    # El guard con `== 0` no se activaba nunca y B0 —que predice siempre lo
    # mismo— devolvía `nan` en la tabla.
    if np.ptp(np.asarray(prediccion)) == 0:
        return 0.0
    return float(spearmanr(y, prediccion).statistic)


# ---------------------------------------------------------------------------
# Los baselines
# ---------------------------------------------------------------------------
def _promedios_por(filas, y, clave):
    acumulado: dict = {}
    for fila, valor in zip(filas, y):
        k = clave(fila)
        if k not in acumulado:
            acumulado[k] = [0.0, 0]
        acumulado[k][0] += valor
        acumulado[k][1] += 1
    return {k: suma / n for k, (suma, n) in acumulado.items()}


def _predecir_por_grupo(filas, promedios, clave, por_defecto):
    return np.array([promedios.get(clave(f), por_defecto) for f in filas])


def baseline_suavizado(filas_tr, y_tr, filas_te, suavizado: float = 3.0):
    """
    B3: el promedio de categoría × celda, encogido hacia la media global.

    El suavizado es lo que lo vuelve un rival serio. Sin él, una celda con un
    solo evento afortunado encabeza el ranking y el baseline se hunde en las
    zonas con poca historia, que son la mayoría. Con él, una celda con un evento
    queda a un cuarto de camino de su propio dato y una con treinta se queda con
    el suyo. Es la misma media bayesiana que usan las características.
    """
    media_global = float(np.mean(y_tr))
    acumulado: dict = {}
    for fila, valor in zip(filas_tr, y_tr):
        k = (fila["celda"], fila["categoria"])
        if k not in acumulado:
            acumulado[k] = [0.0, 0]
        acumulado[k][0] += valor
        acumulado[k][1] += 1

    def predecir(fila):
        k = (fila["celda"], fila["categoria"])
        if k not in acumulado:
            return media_global
        suma, n = acumulado[k]
        return (suma + suavizado * media_global) / (n + suavizado)

    return np.array([predecir(f) for f in filas_te])


def baseline_heuristica(X, nombres, y_tr, entrenamiento, prueba):
    """
    B5: la heurística de `spots.js`, la que ya está escrita y en pantalla.

    Tres términos con nombre —40 % actividad, 40 % valoración, −20 % competencia—
    y una regla: una celda con menos de tres antecedentes no compite, se dice
    «sin evidencia». Es el sistema experto contra el que se compara el modelo
    entrenado, y es el baseline más honesto de todos porque **es lo que el
    proyecto ya tiene funcionando**.

    Hay que concederle una cosa para poder medirla con MAE: la heurística produce
    un puntaje de 0 a 100, no un número de personas. Así que se le ajusta una
    recta sobre el entrenamiento para llevar su puntaje a la escala del objetivo.
    Sin esa concesión su MAE sería absurdo y la comparación, tramposa a su favor
    en el ranking y en su contra en el error. Se deja dicho porque es la clase de
    detalle que, callado, invalida una tabla.
    """
    col = {n: i for i, n in enumerate(nombres)}
    actividad = X[:, col["antecedentes"]]
    nota = X[:, col["nota_de_la_zona"]]
    competencia = X[:, col["competencia"]]

    # Normalizar contra el máximo del entrenamiento: el puntaje es relativo a la
    # ciudad conocida, como en el original.
    max_actividad = max(float(actividad[entrenamiento].max()), 1.0)
    max_competencia = max(float(competencia[entrenamiento].max()), 1.0)

    puntaje = (
        40.0 * np.minimum(1.0, actividad / max_actividad)
        # Sin reseñas la valoración aporta cero, que es distinto de aportar mal.
        + 40.0 * np.where(nota > 0, (nota - 1.0) / 4.0, 0.0)
        - 20.0 * np.minimum(1.0, competencia / max_competencia)
    )

    # Las celdas sin evidencia no compiten: se les da el promedio y se cuentan.
    sin_evidencia = actividad < MINIMO_ANTECEDENTES

    recta = LinearRegression().fit(
        puntaje[entrenamiento].reshape(-1, 1), y_tr
    )
    prediccion = recta.predict(puntaje[prueba].reshape(-1, 1))
    prediccion = np.where(sin_evidencia[prueba], float(np.mean(y_tr)), prediccion)
    return prediccion, int(sin_evidencia[prueba].sum())




# ---------------------------------------------------------------------------
# Cómo se mide: varios cortes en el tiempo, no uno
# ---------------------------------------------------------------------------
#: Cuántos trimestres se evalúan, cada uno entrenando solo con su pasado.
#:
#: Con un solo corte quedaban 138 eventos de prueba, y con esa cantidad el error
#: estándar del MAE ronda **1,4 personas**: o sea que una diferencia de una
#: persona entre dos baselines no se distingue del azar. La tabla se podía leer
#: como si dijera algo y no decía nada.
#:
#: Con origen móvil se evalúan cuatro trimestres seguidos —entrenando cada vez
#: solo con lo anterior, nunca con lo posterior— y el conjunto de prueba pasa de
#: 138 a unos 500. Es además como se usaría de verdad: el modelo se reentrena
#: cada tanto y contesta sobre los meses siguientes.
CUANTOS_CORTES = 4
MESES_POR_CORTE = 3


def _cortes(ordenadas: list[dict], cuantos: int, meses: int):
    """Los (entrenamiento, prueba) de cada corte, como índices."""
    dias = round(meses * 30.44)
    ultima = ordenadas[-1]["publicado"]
    publicaciones = np.array([f["publicado"] for f in ordenadas])

    for k in range(cuantos - 1, -1, -1):
        fin = ultima - timedelta(days=k * dias)
        inicio = fin - timedelta(days=dias)
        entrenamiento = np.flatnonzero(publicaciones < inicio)
        prueba = np.flatnonzero((publicaciones >= inicio) & (publicaciones < fin))
        # Un corte sin suficiente pasado no enseña nada: el primer año no tiene
        # con qué entrenar y sus números serían ruido presentado como resultado.
        if len(entrenamiento) < 200 or len(prueba) < 20:
            continue
        yield inicio, entrenamiento, prueba


def _predicciones(X, y, nombres, ordenadas, entrenamiento, prueba, verdad):
    """Lo que predice cada baseline para un corte."""
    filas_tr = [ordenadas[i] for i in entrenamiento]
    filas_te = [ordenadas[i] for i in prueba]
    y_tr = y[entrenamiento]
    media_global = float(np.mean(y_tr))

    salida: dict[str, np.ndarray] = {}
    salida["B0 · el promedio de todo"] = np.full(len(filas_te), media_global)
    salida["B1 · promedio por categoría"] = _predecir_por_grupo(
        filas_te, _promedios_por(filas_tr, y_tr, lambda f: f["categoria"]),
        lambda f: f["categoria"], media_global,
    )
    salida["B2 · promedio por celda"] = _predecir_por_grupo(
        filas_te, _promedios_por(filas_tr, y_tr, lambda f: f["celda"]),
        lambda f: f["celda"], media_global,
    )
    salida["B3 · categoría × celda suavizado"] = baseline_suavizado(filas_tr, y_tr, filas_te)

    # Dos Ridge, y la diferencia entre los dos es media tabla.
    #
    # **B4 solo ve los indicadores**: categoría, celda, mes, día, franja, cada
    # uno como su propia columna de ceros y unos. Es la versión que el plan pide,
    # y lo que demuestra es concreto: una regresión lineal sobre indicadores
    # **suma** efectos —«música +4, Ñuñoa +3»— y no puede representar que la
    # música funcione en Ñuñoa y la gastronomía no. La interacción categoría ×
    # zona, que es toda la señal sembrada, le queda fuera por construcción.
    #
    # **B4b ve además la historia**, empezando por `historia_celda_categoria`.
    # Y esa columna **es la interacción, ya calculada**: se la damos hecha. Por
    # eso B4b sube tanto, y por eso las dos filas tienen que estar juntas — con
    # solo B4b, «el lineal también gana» parecería contradecir lo anterior,
    # cuando lo que pasa es que dejó de ser un modelo aditivo sobre indicadores.
    indicadores = [i for i, nombre in enumerate(nombres) if "=" in nombre]
    salida["B4 · Ridge sobre one-hot"] = (
        Ridge(alpha=1.0)
        .fit(X[np.ix_(entrenamiento, indicadores)], y_tr)
        .predict(X[np.ix_(prueba, indicadores)])
    )
    salida["B4b · Ridge + historia"] = (
        Ridge(alpha=1.0).fit(X[entrenamiento], y_tr).predict(X[prueba])
    )

    heuristica, sin_evidencia = baseline_heuristica(X, nombres, y_tr, entrenamiento, prueba)
    salida["B5 · heurística de spots.js"] = heuristica

    # El oráculo, con la única constante que se le concede.
    #
    # `mu_verdadero` es la suma de las probabilidades de cada persona **sin** la
    # sorpresa de cada evento ni el factor de fracaso, así que no es el valor
    # esperado del conteo: el tope por persona hace que multiplicar por una
    # sorpresa mayor que uno no suba tanto como baja una menor. En los datos,
    # lo observado es un 82% de `mu`, no el 91% que saldría de la cuenta de los
    # fracasos sola.
    #
    # Se corrige con una constante estimada **en el entrenamiento**, igual que a
    # B5 se le concede su recta. Sin eso el oráculo sale sesgado hacia arriba y el
    # techo que define queda más bajo de lo que es.
    mu_tr = np.array([verdad[f["id"]] for f in filas_tr])
    mu_te = np.array([verdad[f["id"]] for f in filas_te])
    factor = media_global / float(np.mean(mu_tr)) if np.mean(mu_tr) else 1.0
    salida["B6 · oráculo (techo)"] = mu_te * factor

    return salida, sin_evidencia


def _intervalo_pareado(y, referencia, prediccion, repeticiones: int = 2000, semilla: int = 42):
    """
    Cuánto mejor es una predicción que la de referencia, con su margen de error.

    **Pareado**, que es lo que lo hace utilizable: se compara evento por evento
    —cuánto se equivocó cada una en el mismo evento— en vez de comparar dos
    promedios calculados por separado. Los dos errores están muy correlacionados
    (los eventos difíciles lo son para todos), así que la diferencia tiene mucha
    menos varianza que cualquiera de los dos MAE por su cuenta.

    Sin esto, la tabla es ilegible: con ~500 eventos de prueba el error estándar
    de un MAE ronda las 0,8 personas, y casi todas las diferencias entre
    baselines caen dentro de eso. Pareado, el margen baja a la décima y se puede
    decir cuáles son diferencias de verdad.
    """
    diferencias = np.abs(y - referencia) - np.abs(y - prediccion)
    generador = np.random.default_rng(semilla)
    n = len(diferencias)
    muestras = np.array(
        [np.mean(diferencias[generador.integers(0, n, n)]) for _ in range(repeticiones)]
    )
    return {
        "mejora": float(np.mean(diferencias)),
        "abajo": float(np.percentile(muestras, 2.5)),
        "arriba": float(np.percentile(muestras, 97.5)),
    }


def _bucket(antecedentes: float) -> str:
    if antecedentes == 0:
        return "sin historia"
    if antecedentes < MINIMO_ANTECEDENTES:
        return "casi nada"
    if antecedentes < 10:
        return "poca"
    if antecedentes < 30:
        return "bastante"
    return "mucha"


ORDEN_DE_BUCKETS = ["sin historia", "casi nada", "poca", "bastante", "mucha"]

REFERENCIA = "B3 · categoría × celda suavizado"


def evaluar(cuantos_cortes: int = CUANTOS_CORTES, meses: int = MESES_POR_CORTE) -> dict:
    """Corre todos los baselines en varios cortes y junta los resultados."""
    filas = cargar()
    X, y, nombres, ordenadas = construir(filas)
    verdad = cargar_verdad()
    columna_antecedentes = nombres.index("antecedentes")

    y_todo: list[float] = []
    antecedentes_todo: list[float] = []
    predicciones_todo: dict[str, list[float]] = {}
    cortes_usados = []
    sin_evidencia_total = 0

    for inicio, entrenamiento, prueba in _cortes(ordenadas, cuantos_cortes, meses):
        predicciones, sin_evidencia = _predicciones(
            X, y, nombres, ordenadas, entrenamiento, prueba, verdad
        )
        sin_evidencia_total += sin_evidencia
        y_todo.extend(y[prueba].tolist())
        antecedentes_todo.extend(X[prueba, columna_antecedentes].tolist())
        for etiqueta, valores in predicciones.items():
            predicciones_todo.setdefault(etiqueta, []).extend(np.asarray(valores).tolist())
        cortes_usados.append(
            {
                "desde": inicio.date().isoformat(),
                "entrenamiento": int(len(entrenamiento)),
                "prueba": int(len(prueba)),
            }
        )

    if not cortes_usados:
        raise RuntimeError("ningún corte tenía suficiente pasado para evaluar")

    y_te = np.array(y_todo)
    buckets = [_bucket(a) for a in antecedentes_todo]
    referencia = np.array(predicciones_todo[REFERENCIA])

    tabla = []
    for etiqueta, valores in predicciones_todo.items():
        prediccion = np.array(valores)
        por_bucket = {}
        for nombre_bucket in ORDEN_DE_BUCKETS:
            indices = [i for i, b in enumerate(buckets) if b == nombre_bucket]
            if indices:
                por_bucket[nombre_bucket] = {
                    "n": len(indices),
                    "mae": mae(y_te[indices], prediccion[indices]),
                }
        fila = {
            "baseline": etiqueta,
            "mae": mae(y_te, prediccion),
            "rmse": rmse(y_te, prediccion),
            "spearman": spearman(y_te, prediccion),
            "por_historia": por_bucket,
        }
        if etiqueta != REFERENCIA:
            fila["contra_b3"] = _intervalo_pareado(y_te, referencia, prediccion)
        tabla.append(fila)

    mae_b3 = next(t["mae"] for t in tabla if t["baseline"] == REFERENCIA)
    mae_oraculo = next(t["mae"] for t in tabla if t["baseline"].startswith("B6"))

    return {
        "generado": datetime.now().isoformat(timespec="seconds"),
        "eventos": len(ordenadas),
        "cortes": cortes_usados,
        "prueba": len(y_te),
        "sin_evidencia_en_prueba": sin_evidencia_total,
        "mae_b3": mae_b3,
        "mae_oraculo": mae_oraculo,
        "margen_disponible": mae_b3 - mae_oraculo,
        "tabla": tabla,
        "buckets": ORDEN_DE_BUCKETS,
    }


def comparar_particiones() -> dict:
    """
    Lo que se gana «gratis» partiendo al azar, que es exactamente la fuga.

    El mismo Ridge, dos veces: partiendo por fecha y partiendo al azar. El azar
    sale mejor, y no porque el modelo sea mejor — porque vio el futuro. Dos
    eventos de la misma celda la misma semana son casi duplicados, y el cambio
    de régimen del último trimestre queda repartido a los dos lados.

    Es el argumento de por qué todo lo de arriba usa cortes temporales, con un
    número en vez de con una cita del manual.
    """
    filas = cargar()
    X, y, nombres, ordenadas = construir(filas)
    corte = particion_temporal(ordenadas, MESES_POR_CORTE)

    temporal = Ridge(alpha=1.0).fit(X[:corte], y[:corte])
    mae_temporal = mae(y[corte:], temporal.predict(X[corte:]))

    azar = np.random.default_rng(42).permutation(len(ordenadas))
    tr, te = azar[:corte], azar[corte:]
    aleatorio = Ridge(alpha=1.0).fit(X[tr], y[tr])
    mae_aleatorio = mae(y[te], aleatorio.predict(X[te]))

    return {
        "mae_split_temporal": mae_temporal,
        "mae_split_aleatorio": mae_aleatorio,
        "optimismo": mae_temporal - mae_aleatorio,
    }


def como_markdown(resultado: dict, particiones: dict) -> str:
    cortes = resultado["cortes"]
    lineas = [
        "# Baselines del recomendador de zonas",
        "",
        f"Generado el {resultado['generado']} · {resultado['eventos']} eventos del dataset "
        f"sintético · **{resultado['prueba']} eventos de prueba** repartidos en "
        f"{len(cortes)} cortes temporales.",
        "",
        "## Cómo se mide",
        "",
        "Origen móvil: cada corte entrena **solo con lo publicado antes** y predice el trimestre "
        "siguiente. Con un corte solo quedaban 138 eventos de prueba, y con esa cantidad el error "
        "estándar del MAE ronda 1,4 personas — o sea que una diferencia de una persona entre dos "
        "baselines no se distinguía del azar.",
        "",
        "| Corte | Entrena con | Prueba sobre |",
        "|---|---|---|",
    ]
    for corte in cortes:
        lineas.append(
            f"| desde el {corte['desde']} | {corte['entrenamiento']} eventos | "
            f"{corte['prueba']} eventos |"
        )

    lineas += [
        "",
        "## La tabla",
        "",
        "«Mejor que B3» es la diferencia **pareada** de error absoluto, evento por evento, con su "
        "intervalo al 95 % por bootstrap. Positivo = mejor que B3. Si el intervalo cruza el cero, "
        "no hay diferencia que defender.",
        "",
        "| | MAE | RMSE | Spearman | Mejor que B3 |",
        "|---|---|---|---|---|",
    ]
    for fila in resultado["tabla"]:
        if "contra_b3" in fila:
            c = fila["contra_b3"]
            contra = f"{c['mejora']:+.2f} ({c['abajo']:+.2f} a {c['arriba']:+.2f})"
        else:
            contra = "—"
        lineas.append(
            f"| {fila['baseline']} | {fila['mae']:.2f} | {fila['rmse']:.2f} | "
            f"{fila['spearman']:+.3f} | {contra} |"
        )

    lineas += [
        "",
        f"El margen entre el baseline fuerte (B3, MAE {resultado['mae_b3']:.2f}) y el techo "
        f"alcanzable (B6, MAE {resultado['mae_oraculo']:.2f}) es de "
        f"**{resultado['margen_disponible']:.2f} personas**. Eso es todo lo que un modelo puede "
        "ganar: lo que queda por debajo del oráculo es azar por construcción del generador.",
        "",
        "## Error según cuánta historia tenía la zona",
        "",
        "Un modelo que acierta donde hay cuarenta antecedentes y falla donde hay dos tiene un "
        "promedio decente y es inútil: la pregunta que le hacen de verdad es casi siempre sobre "
        "una zona de la que sabe poco.",
        "",
        "| | " + " | ".join(resultado["buckets"]) + " |",
        "|---" * (len(resultado["buckets"]) + 1) + "|",
    ]
    for fila in resultado["tabla"]:
        celdas = []
        for bucket in resultado["buckets"]:
            dato = fila["por_historia"].get(bucket)
            celdas.append(f"{dato['mae']:.1f}" if dato else "—")
        lineas.append(f"| {fila['baseline']} | " + " | ".join(celdas) + " |")

    conteos = resultado["tabla"][0]["por_historia"]
    lineas += [
        "",
        "Eventos de prueba en cada tramo: "
        + " · ".join(f"{b} = {conteos[b]['n']}" for b in resultado["buckets"] if b in conteos)
        + ".",
        "",
        f"De los {resultado['prueba']} de prueba, **{resultado['sin_evidencia_en_prueba']} caen en "
        f"zonas con menos de {MINIMO_ANTECEDENTES} antecedentes**, donde la heurística de "
        "`spots.js` dice «sin evidencia» en vez de arriesgar un número.",
        "",
        "## Por qué los cortes son temporales y no aleatorios",
        "",
        f"El mismo Ridge, partiendo al azar: MAE {particiones['mae_split_aleatorio']:.2f}. "
        f"Partiendo por fecha: MAE {particiones['mae_split_temporal']:.2f}.",
        "",
        f"La diferencia de **{abs(particiones['optimismo']):.2f} personas** no es mejor modelo, es "
        "fuga: dos eventos de la misma celda la misma semana son casi duplicados, y el cambio de "
        "régimen del último trimestre queda repartido entre entrenamiento y prueba. El split "
        "aleatorio deja ver el futuro que se pide predecir.",
        "",
    ]
    return "\n".join(lineas)


def main() -> None:
    partes = argparse.ArgumentParser(description="Mide los baselines del recomendador.")
    partes.add_argument("--cortes", type=int, default=CUANTOS_CORTES)
    partes.add_argument("--meses", type=int, default=MESES_POR_CORTE)
    partes.add_argument("--carpeta", type=Path, default=CARPETA_ARTEFACTOS)
    args = partes.parse_args()

    resultado = evaluar(args.cortes, args.meses)
    particiones = comparar_particiones()

    ancho = max(len(f["baseline"]) for f in resultado["tabla"])
    print(f"{len(resultado['cortes'])} cortes · {resultado['prueba']} eventos de prueba")
    print()
    print(f"{'':{ancho}}   MAE    RMSE  Spearman   mejor que B3 (95%)")
    for fila in resultado["tabla"]:
        if "contra_b3" in fila:
            c = fila["contra_b3"]
            contra = f"{c['mejora']:+6.2f}  ({c['abajo']:+.2f} a {c['arriba']:+.2f})"
        else:
            contra = "  — referencia —"
        print(f"{fila['baseline']:{ancho}}  {fila['mae']:5.2f}  {fila['rmse']:6.2f}   "
              f"{fila['spearman']:+.3f}   {contra}")
    print()
    print(f"margen entre B3 y el oráculo: {resultado['margen_disponible']:.2f} personas")
    print(f"split aleatorio vs temporal:  {particiones['mae_split_aleatorio']:.2f} vs "
          f"{particiones['mae_split_temporal']:.2f} "
          f"({abs(particiones['optimismo']):.2f} de optimismo regalado)")

    args.carpeta.mkdir(parents=True, exist_ok=True)
    (args.carpeta / "informe_baselines.md").write_text(
        como_markdown(resultado, particiones), encoding="utf-8"
    )
    (args.carpeta / "baselines.json").write_text(
        json.dumps({**resultado, "particiones": particiones}, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    print(f"\nescrito en {args.carpeta}")


if __name__ == "__main__":
    main()
