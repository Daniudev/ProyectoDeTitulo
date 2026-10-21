"""
El clasificador del buscador: entrenarlo, medirlo contra el test externo y guardarlo.

    python -m app.ml.buscador.entrenar

------------------------------------------------------------------------
Lo que se mide, y por qué en este orden
------------------------------------------------------------------------
1. **Se elige con el entrenamiento y nada más.** Validación cruzada estratificada de
   cinco pliegues sobre las consultas de entrenamiento; el test externo no se abre
   hasta que el modelo está elegido.
2. **Se mide una sola vez sobre el test externo**: 84 consultas escritas por ocho
   personas que no son el equipo, sin ejemplos previos, y etiquetadas con la misma
   guía (`ETIQUETAS.md`).
3. **Contra dos baselines**: la clase mayoritaria —contestar siempre lo más frecuente
   del entrenamiento— y un buscador de palabras clave escrito por la misma persona
   que escribió el entrenamiento, sin ver el test.
4. **Y el número optimista al lado**: el acierto en validación cruzada sobre las
   propias consultas de entrenamiento. La distancia entre ese número y el del test
   externo es lo que cuesta que escriba otra gente, y es el resultado más honesto
   del bloque.
"""
from __future__ import annotations

import argparse
import csv
import json
import re
from collections import Counter
from datetime import datetime
from pathlib import Path

import joblib
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, confusion_matrix, f1_score, precision_recall_fscore_support
from sklearn.model_selection import StratifiedKFold, cross_val_predict
from sklearn.pipeline import FeatureUnion, Pipeline

from app.ml.buscador.reglas import normalizar

CARPETA = Path(__file__).resolve().parent
DATOS = CARPETA / "datos"
ARTEFACTOS = CARPETA.parent / "artefactos"
VERSION = "v1"

SIN_CATEGORIA = "sin categoría"
ETIQUETAS = [
    "Música", "Arte y Cultura", "Gastronomía", "Deportes", "Tecnología",
    "Educación", "Negocios", "Familiar", SIN_CATEGORIA,
]
SEMILLA = 42


def leer(ruta: Path, columna_etiqueta: str) -> tuple[list[str], list[str]]:
    with ruta.open(encoding="utf-8") as f:
        filas = list(csv.DictReader(f))
    consultas = [f["consulta"] for f in filas]
    etiquetas = [f[columna_etiqueta].strip() for f in filas]
    fuera = sorted(set(etiquetas) - set(ETIQUETAS))
    if fuera:
        raise ValueError(f"{ruta.name}: etiquetas que no están en la guía: {fuera}")
    return consultas, etiquetas


# ---------------------------------------------------------------------------
# El modelo
# ---------------------------------------------------------------------------


def construir(c: float, con_letras: bool) -> Pipeline:
    """
    TF-IDF sobre palabras y, si se pide, sobre trozos de letras.

    Los trozos de letras (`char_wb`, de 2 a 5) están por cómo escribe la gente en el
    celular: «tokata», «concierto» y «conciertos», «teatro» y «teatros» comparten la
    mayoría de sus trozos aunque no sean la misma palabra. Con solo palabras, una
    falta de ortografía es una palabra que el modelo nunca vio.

    `class_weight="balanced"` porque las clases no pesan lo mismo: sin él, el modelo
    aprende que contestar «sin categoría» casi siempre sale barato.
    """
    partes = [("palabras", TfidfVectorizer(preprocessor=normalizar, ngram_range=(1, 2), sublinear_tf=True))]
    if con_letras:
        partes.append(
            ("letras", TfidfVectorizer(preprocessor=normalizar, analyzer="char_wb", ngram_range=(2, 5), sublinear_tf=True))
        )
    return Pipeline(
        [
            ("texto", FeatureUnion(partes)),
            ("clasificador", LogisticRegression(C=c, class_weight="balanced", max_iter=5000, random_state=SEMILLA)),
        ]
    )


CONFIGURACIONES = [{"c": c, "con_letras": letras} for letras in (False, True) for c in (0.3, 1.0, 3.0, 10.0, 30.0)]


def elegir(x: list[str], y: list[str]) -> tuple[dict, list[dict]]:
    """La configuración con mejor F1 macro en validación cruzada. Solo entrenamiento."""
    pliegues = StratifiedKFold(n_splits=5, shuffle=True, random_state=SEMILLA)
    tabla = []
    for config in CONFIGURACIONES:
        prediccion = cross_val_predict(construir(**config), x, y, cv=pliegues)
        tabla.append(
            {
                **config,
                "accuracy": accuracy_score(y, prediccion),
                "f1_macro": f1_score(y, prediccion, average="macro"),
            }
        )
    tabla.sort(key=lambda t: t["f1_macro"], reverse=True)
    return tabla[0], tabla


def elegir_umbral(x: list[str], y: list[str], config: dict) -> tuple[float, list[dict]]:
    """
    Por debajo de qué confianza el clasificador contesta «sin categoría» en vez de
    adivinar.

    Lo destapó probarlo: ante una palabra que nunca vio, el modelo igual elige alguna
    categoría —«pulgas este mes» salía Música con un 24 %—, y esa adivinanza se
    convertía en un filtro que escondía lo que se buscaba. La guía ya lo dice para
    las personas: en duda, `sin categoría`.

    Se elige como todo lo demás, **solo con el entrenamiento**: probabilidades de
    validación cruzada y el umbral con mejor F1 macro. Ni mirando el test ni
    ajustándolo a las frases que fallaron al probar.
    """
    pliegues = StratifiedKFold(n_splits=5, shuffle=True, random_state=SEMILLA)
    modelo = construir(**config)
    probas = cross_val_predict(modelo, x, y, cv=pliegues, method="predict_proba")
    clases = sorted(set(y))
    tabla = []
    for umbral in [round(u * 0.05, 2) for u in range(0, 13)]:
        prediccion = [
            clases[int(np.argmax(p))] if p.max() >= umbral else SIN_CATEGORIA for p in probas
        ]
        tabla.append(
            {
                "umbral": umbral,
                "accuracy": accuracy_score(y, prediccion),
                "f1_macro": f1_score(y, prediccion, average="macro"),
            }
        )
    mejor = max(tabla, key=lambda t: (round(t["f1_macro"], 4), -t["umbral"]))
    return mejor["umbral"], tabla


def predecir(modelo, consultas: list[str], umbral: float) -> list[str]:
    """La categoría, o `sin categoría` si la confianza no llega al umbral."""
    probas = modelo.predict_proba(consultas)
    clases = list(modelo.classes_)
    return [clases[int(np.argmax(p))] if p.max() >= umbral else SIN_CATEGORIA for p in probas]


# ---------------------------------------------------------------------------
# Los baselines
# ---------------------------------------------------------------------------


def por_palabras_clave(consultas: list[str], palabras: dict[str, list[str]]) -> list[str]:
    """
    El buscador tonto: la primera categoría que tenga una palabra clave en la consulta.

    Las palabras no las eligió quien diseñó el modelo mirando el test: las escribió
    quien escribió el entrenamiento, sin ver el test, como lo haría alguien en diez
    minutos. Se busca por comienzo de palabra, que es lo que haría un regex razonable
    («concierto» encuentra «conciertos»).
    """
    salida = []
    for consulta in consultas:
        texto = normalizar(consulta)
        elegida = SIN_CATEGORIA
        for categoria, lista in palabras.items():
            if any(re.search(r"(?<![a-z0-9])" + re.escape(normalizar(p)), texto) for p in lista):
                elegida = categoria
                break
        salida.append(elegida)
    return salida


# ---------------------------------------------------------------------------
# Medir
# ---------------------------------------------------------------------------


def metricas(y: list[str], prediccion: list[str]) -> dict:
    presentes = [e for e in ETIQUETAS if e in set(y)]
    p, r, f, n = precision_recall_fscore_support(y, prediccion, labels=presentes, zero_division=0)
    con_categoria = [i for i, e in enumerate(y) if e != SIN_CATEGORIA]
    return {
        "n": len(y),
        "accuracy": accuracy_score(y, prediccion),
        # Macro sobre las clases que el test tiene de verdad. Una clase sin ejemplos
        # no se puede medir, y promediarla como cero sería castigar al modelo por
        # algo que el test no preguntó.
        "f1_macro": float(np.mean(f)) if len(f) else 0.0,
        "accuracy_con_categoria": (
            accuracy_score([y[i] for i in con_categoria], [prediccion[i] for i in con_categoria])
            if con_categoria
            else None
        ),
        "por_clase": {
            e: {"precision": float(p[i]), "recall": float(r[i]), "f1": float(f[i]), "n": int(n[i])}
            for i, e in enumerate(presentes)
        },
    }


def diferencia_pareada(y, a, b, veces: int = 2000) -> dict:
    """Acierto de `b` menos acierto de `a`, consulta por consulta, con su intervalo por bootstrap."""
    rng = np.random.default_rng(SEMILLA)
    aciertos_a = np.array([p == v for p, v in zip(a, y)], dtype=float)
    aciertos_b = np.array([p == v for p, v in zip(b, y)], dtype=float)
    d = aciertos_b - aciertos_a
    remuestras = [d[rng.integers(0, len(d), len(d))].mean() for _ in range(veces)]
    return {
        "diferencia": float(d.mean()),
        "abajo": float(np.percentile(remuestras, 2.5)),
        "arriba": float(np.percentile(remuestras, 97.5)),
    }


# ---------------------------------------------------------------------------
# El informe
# ---------------------------------------------------------------------------


def _pct(x: float | None) -> str:
    return "—" if x is None else f"{x * 100:.0f} %".replace(".", ",")


def informe(r: dict) -> str:
    l = []
    l.append(f"# El clasificador del buscador {VERSION}\n")
    l.append(
        f"Generado el {r['generado']} · semilla {SEMILLA} · TF-IDF + regresión logística "
        f"con `{r['elegida']}`\n"
    )
    l.append("## El resultado\n")
    l.append(
        f"Sobre **{r['test']['modelo']['n']} consultas escritas por otras personas**, "
        "etiquetadas con la guía y medidas una sola vez:\n"
    )
    l.append("| | Acierto | F1 macro | Acierto en las que tienen categoría |")
    l.append("|---|---|---|---|")
    for nombre, clave in (("El clasificador", "modelo"), ("Palabras clave", "palabras_clave"), ("Clase mayoritaria", "mayoritaria")):
        m = r["test"][clave]
        l.append(f"| {nombre} | {_pct(m['accuracy'])} | {m['f1_macro']:.2f} | {_pct(m['accuracy_con_categoria'])} |")
    l.append("")
    for nombre, clave in (("palabras clave", "contra_palabras_clave"), ("clase mayoritaria", "contra_mayoritaria")):
        d = r["test"][clave]
        cruza = d["abajo"] <= 0 <= d["arriba"]
        l.append(
            f"- Frente a {nombre}: **{d['diferencia'] * 100:+.0f} puntos** de acierto "
            f"(intervalo al 95 % de {d['abajo'] * 100:+.0f} a {d['arriba'] * 100:+.0f})"
            + (" — **cruza el cero: no hay diferencia que defender**." if cruza else ".")
        )
    l.append("")
    l.append("## Lo que cuesta que escriba otra gente\n")
    l.append(
        f"En validación cruzada sobre sus propias consultas, el mismo clasificador acierta el "
        f"**{_pct(r['validacion']['accuracy'])}** (F1 macro {r['validacion']['f1_macro']:.2f}). "
        f"Sobre las de otras personas, el **{_pct(r['test']['modelo']['accuracy'])}**. "
        "La distancia es la diferencia entre aprender una forma de escribir y aprender a leer "
        "consultas: el primer número es el que se obtendría si el equipo escribiera también el test.\n"
    )
    l.append("## Por clase, en el test externo\n")
    l.append("| Clase | Consultas | Precisión | Exhaustividad | F1 |")
    l.append("|---|---|---|---|---|")
    for e, m in r["test"]["modelo"]["por_clase"].items():
        l.append(f"| {e} | {m['n']} | {m['precision']:.2f} | {m['recall']:.2f} | {m['f1']:.2f} |")
    sin = [e for e in ETIQUETAS if e not in r["test"]["modelo"]["por_clase"]]
    if sin:
        l.append(f"\nSin consultas en el test, así que no se pueden medir: {', '.join(sin)}.")
    l.append("\n## Cómo se repartió el test\n")
    l.append(", ".join(f"{e}: {n}" for e, n in r["reparto_test"].items()) + ".")
    l.append("\n## Cómo se eligió\n")
    l.append("Validación cruzada de 5 pliegues sobre el entrenamiento, sin abrir el test:\n")
    l.append("| C | Trozos de letras | Acierto | F1 macro |")
    l.append("|---|---|---|---|")
    for t in r["seleccion"]:
        l.append(f"| {t['c']} | {'sí' if t['con_letras'] else 'no'} | {_pct(t['accuracy'])} | {t['f1_macro']:.3f} |")
    l.append("")
    return "\n".join(l)


def main() -> int:
    parser = argparse.ArgumentParser(description="Entrena y mide el clasificador del buscador.")
    parser.add_argument("--entrenamiento", type=Path, default=DATOS / "consultas_entrenamiento.csv")
    parser.add_argument("--test", type=Path, default=DATOS / "consultas_externas.csv")
    parser.add_argument("--palabras", type=Path, default=DATOS / "palabras_clave.json")
    args = parser.parse_args()

    x, y = leer(args.entrenamiento, "etiqueta")
    elegida, seleccion = elegir(x, y)
    config = {"c": elegida["c"], "con_letras": elegida["con_letras"]}
    umbral, tabla_umbral = elegir_umbral(x, y, config)
    modelo = construir(**config).fit(x, y)

    resultado = {
        "version": VERSION,
        "generado": datetime.now().isoformat(timespec="seconds"),
        "elegida": config,
        "entrenamiento": {"n": len(y), "reparto": dict(Counter(y))},
        "validacion": {"accuracy": elegida["accuracy"], "f1_macro": elegida["f1_macro"]},
        "seleccion": seleccion,
        "umbral": umbral,
        "seleccion_umbral": tabla_umbral,
    }

    # El modelo se guarda antes de abrir el test, y sin depender de él: la API puede
    # contestar con un modelo que todavía no se midió, pero lo que se mida después
    # tiene que ser sobre este mismo modelo y no sobre uno reentrenado mirando.
    ARTEFACTOS.mkdir(exist_ok=True)
    joblib.dump(
        {"modelo": modelo, "version": VERSION, "etiquetas": ETIQUETAS, "umbral": umbral},
        ARTEFACTOS / f"buscador_{VERSION}.joblib",
    )
    print(f"validación cruzada (propias): {_pct(elegida['accuracy'])} · F1 {elegida['f1_macro']:.2f}")
    sin = next(t for t in tabla_umbral if t["umbral"] == 0)
    con = next(t for t in tabla_umbral if t["umbral"] == umbral)
    print(f"umbral de confianza {umbral}: F1 {sin['f1_macro']:.3f} → {con['f1_macro']:.3f}")

    if not args.test.exists():
        print(f"sin test externo en {args.test}: modelo guardado, sin medir")
        (ARTEFACTOS / f"buscador_{VERSION}.json").write_text(
            json.dumps(resultado, indent=2, ensure_ascii=False), encoding="utf-8"
        )
        return 0

    # Recién acá se abre el test.
    xt, yt = leer(args.test, "etiqueta")
    palabras = json.loads(args.palabras.read_text(encoding="utf-8"))
    mayoritaria = Counter(y).most_common(1)[0][0]

    pred_modelo = predecir(modelo, xt, umbral)
    pred_palabras = por_palabras_clave(xt, palabras)
    pred_mayoritaria = [mayoritaria] * len(xt)

    resultado["reparto_test"] = dict(Counter(yt).most_common())
    resultado["test"] = {
        "modelo": metricas(yt, pred_modelo),
        "palabras_clave": metricas(yt, pred_palabras),
        "mayoritaria": metricas(yt, pred_mayoritaria),
        "contra_palabras_clave": diferencia_pareada(yt, pred_palabras, pred_modelo),
        "contra_mayoritaria": diferencia_pareada(yt, pred_mayoritaria, pred_modelo),
        "matriz": {
            "etiquetas": ETIQUETAS,
            "valores": confusion_matrix(yt, pred_modelo, labels=ETIQUETAS).tolist(),
        },
        "errores": [
            {"consulta": c, "real": r, "modelo": p}
            for c, r, p in zip(xt, yt, pred_modelo)
            if r != p
        ],
    }

    (ARTEFACTOS / f"buscador_{VERSION}.json").write_text(
        json.dumps(resultado, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    (ARTEFACTOS / "informe_buscador.md").write_text(informe(resultado), encoding="utf-8")

    m = resultado["test"]
    print(
        f"test externo · modelo {_pct(m['modelo']['accuracy'])} · palabras clave "
        f"{_pct(m['palabras_clave']['accuracy'])} · mayoritaria {_pct(m['mayoritaria']['accuracy'])}"
    )
    print(f"escrito en {ARTEFACTOS}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
