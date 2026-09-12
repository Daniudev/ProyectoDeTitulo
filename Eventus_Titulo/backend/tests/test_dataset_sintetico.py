"""
El dataset sintético tiene las trampas que dice tener.

------------------------------------------------------------------------------
Estos tests son la defensa metodológica, ejecutable
------------------------------------------------------------------------------
La objeción evidente al dataset sintético es que es circular: generas datos con
reglas y entrenas un modelo para redescubrirlas. Lo que la responde no es un
párrafo del informe, son siete decisiones de diseño del generador — y un párrafo
no se puede comprobar. Esto sí.

Cada test de aquí abajo corresponde a una de esas decisiones, y su valor es que
**se pone rojo si alguien las deshace sin querer**. Pasó dos veces mientras se
escribía el generador: el confusor no llegaba a formarse porque el centro casi
no hacía gastronomía, y el cambio de régimen no le pasaba a ningún evento porque
la categoría que se mudaba tenía nueve en dos años. Las dos veces los datos lo
dijeron y el texto del plan no.
"""
import csv
import json
import math
import statistics as st
from collections import defaultdict
from datetime import datetime

import pytest

from app.ml.datos.generador import (
    COLUMNAS_OBSERVABLES,
    COLUMNAS_OCULTAS,
    COMUNAS_DEL_CENTRO,
    PLACEBOS,
    Configuracion,
    escribir,
    generar,
)

GASTRONOMIA = 4
#: Cuántos eventos necesita una combinación para que su media signifique algo.
#: Es el `MINIMO_ANTECEDENTES` de `spots.js`, y se reusa a propósito: el umbral
#: con el que se juzga aquí tiene que ser el mismo con el que la pantalla decide
#: si enseña una recomendación o dice que no hay historia suficiente.
MINIMO_ANTECEDENTES = 3


@pytest.fixture(scope="module")
def dataset():
    """El dataset entero, generado una vez para todos los tests (~2,5 s)."""
    eventos, manifest = generar(Configuracion())
    return eventos, manifest


def _comuna(lugar: str) -> str:
    return lugar.split(",")[-1].strip()


def _media_por_celda(eventos, categoria, filtro=None):
    por_celda = defaultdict(list)
    for e in eventos:
        if e.categoria != categoria:
            continue
        if filtro and not filtro(e):
            continue
        por_celda[e.celda].append(e)
    return {
        celda: grupo
        for celda, grupo in por_celda.items()
        if len(grupo) >= MINIMO_ANTECEDENTES
    }


# ---------------------------------------------------------------------------
# 1. La pieza más valiosa: el confusor
# ---------------------------------------------------------------------------
def test_el_confusor_pone_al_centro_arriba_sin_que_el_centro_sea_mejor(dataset):
    """
    El promedio en bruto recomienda el centro para una feria de comida.

    Es la trampa tipo Simpson, y es lo que se enseña en la defensa. El centro
    concentra los recintos grandes y los organizadores buenos, así que acumula
    mejor engagement bruto **para todas las categorías**, incluida una en la que
    sus recintos son malos: la afinidad de la gastronomía está sembrada en las
    plazas de la periferia y en ninguna otra parte.

    Así que un baseline que promedia por celda recomienda el Movistar Arena o el
    Parque O'Higgins para una feria de comida, y el catálogo dice Maipú.
    """
    eventos, _ = dataset

    en_bruto = _media_por_celda(eventos, GASTRONOMIA)
    mejor_en_bruto = max(en_bruto, key=lambda c: st.mean([e.interes_7d for e in en_bruto[c]]))
    comuna_en_bruto = _comuna(en_bruto[mejor_en_bruto][0].lugar)
    assert comuna_en_bruto in COMUNAS_DEL_CENTRO, (
        f"el promedio en bruto debería caer en el centro y eligió {comuna_en_bruto}: "
        "sin eso no hay confusor que demostrar"
    )

    # Y la afinidad, que es lo que el recomendador tendría que descubrir, está
    # donde el catálogo la sembró: fuera del centro.
    afines = {
        _comuna(e.lugar) for e in eventos if e.categoria == GASTRONOMIA and e.afinidad == 1
    }
    assert afines and not (afines & COMUNAS_DEL_CENTRO), (
        f"la gastronomía tiene afinidad en {afines}: se sembró en la periferia"
    )


def test_el_aforo_explica_buena_parte_de_la_ventaja_del_centro(dataset):
    """
    Cuánto de la ventaja del centro se deshace condicionando en lo observable.

    Esto empezó siendo una afirmación mía más fuerte —«a aforo comparable gana la
    periferia»— y **los datos la desmintieron**. Lo que pasa de verdad es más
    interesante y es lo que queda medido acá: el aforo explica una parte grande
    de la ventaja, y lo que sobra viene de la calidad del organizador, que el
    modelo **no puede observar**.

    Es la situación real de cualquier recomendador construido sobre datos
    observacionales, y por eso vale más como resultado que la versión limpia:
    condicionar en lo que se puede medir acerca a la verdad y no llega del todo.
    Si este número se desploma, el dataset dejó de tener el confusor; si sube a
    casi todo, dejó de tener la parte inobservable.
    """
    eventos, _ = dataset
    de_gastronomia = [e for e in eventos if e.categoria == GASTRONOMIA]

    def media(filtro):
        centro = [e.interes_7d for e in de_gastronomia
                  if _comuna(e.lugar) in COMUNAS_DEL_CENTRO and filtro(e)]
        periferia = [e.interes_7d for e in de_gastronomia
                     if _comuna(e.lugar) not in COMUNAS_DEL_CENTRO and filtro(e)]
        return st.mean(centro) - st.mean(periferia), len(centro), len(periferia)

    bruto, _, _ = media(lambda e: True)
    # Mismo aforo exacto: es lo único que el modelo puede igualar de verdad.
    igualado, n_centro, n_periferia = media(lambda e: e.aforo == 400)

    assert n_centro >= 20 and n_periferia >= 20, "no hay con qué comparar a aforo igualado"
    assert bruto > 2.0, f"el centro solo saca {bruto:.2f} en bruto: no hay confusor"
    assert igualado < bruto, (
        f"igualar el aforo no redujo la ventaja del centro ({bruto:.2f} -> {igualado:.2f})"
    )
    # Y no la deshace del todo: lo que queda es el organizador, que es latente.
    assert igualado > 0, (
        f"a aforo igualado la ventaja del centro desapareció entera ({igualado:.2f}): "
        "entonces el aforo era todo el confusor y la parte inobservable no existe"
    )


# ---------------------------------------------------------------------------
# 2. Los conteos son conteos, con la dispersión correcta
# ---------------------------------------------------------------------------
def test_los_conteos_estan_sobredispersos(dataset):
    """
    Varianza muy por encima de la media: binomial negativa, no Poisson.

    Sale de multiplicar la media de cada evento por una gamma —«cuánta gente se
    enteró»—, y esa mezcla gamma-Poisson **es** una binomial negativa. Sin ella
    los conteos saldrían con la dispersión de una binomial, demasiado limpia, y
    el modelo parecería mejor de lo que es sobre datos que no se parecen a los
    reales.
    """
    eventos, _ = dataset
    valores = [e.interes_7d for e in eventos]
    razon = st.pvariance(valores) / st.mean(valores)
    assert razon > 3.0, f"varianza/media = {razon:.2f}: esto es casi un Poisson"
    # Y que no sea un objetivo aplastado contra el cero, que convertiría el
    # problema en «adivinar si es cero» en vez de en ordenar zonas.
    assert st.mean(valores) > 10
    assert sum(1 for v in valores if v == 0) / len(valores) < 0.10


# ---------------------------------------------------------------------------
# 3. El soporte desigual, que es lo que hace honesto el MAE estratificado
# ---------------------------------------------------------------------------
def test_hay_combinaciones_con_mucha_historia_y_con_casi_ninguna(dataset):
    """
    Treinta observaciones, tres y ninguna, todas en el mismo dataset.

    Un dataset donde todas las combinaciones tienen el mismo soporte esconde el
    problema que de verdad tiene un recomendador: que casi siempre le preguntan
    por una zona de la que apenas sabe nada. Los dos teatros están sembrados
    pobres a propósito —3 y 1 evento al año— y **no se escalan** con el resto.
    """
    eventos, _ = dataset
    combos = defaultdict(int)
    for e in eventos:
        combos[(e.celda, e.categoria)] += 1
    cuentas = list(combos.values())
    assert sum(1 for c in cuentas if c >= 30) >= 5, "ninguna combinación tiene historia de sobra"
    assert sum(1 for c in cuentas if c <= 3) >= 10, "ninguna combinación está casi vacía"

    # Los teatros siguen siendo el caso pobre.
    de_teatros = [e for e in eventos if "Teatro Municipal" in e.lugar]
    assert 0 < len(de_teatros) <= 15, (
        f"{len(de_teatros)} eventos de teatro: se escalaron con el resto y se perdió "
        "el caso de «no hay historia suficiente para recomendar aquí»"
    )


# ---------------------------------------------------------------------------
# 4. El cambio de régimen, que es lo que obliga al split temporal
# ---------------------------------------------------------------------------
def test_el_ultimo_trimestre_no_se_parece_al_resto(dataset):
    """
    Las ferias de comida se van del centro en los últimos tres meses.

    Sin esto, un split aleatorio y uno temporal darían lo mismo y la decisión de
    partir por fecha sería una formalidad. Con esto, el split aleatorio reparte
    el cambio entre entrenamiento y prueba y el modelo «acierta» un futuro que ya
    vio — que es exactamente la fuga que hay que evitar.

    Y tiene que pasarle a **suficientes eventos**: el primer intento mudaba la
    tecnología, que hace nueve eventos en esas zonas en dos años, y el cambio no
    le pasaba a nadie.
    """
    eventos, manifest = dataset
    corte = datetime.fromisoformat(manifest["inicio_del_nuevo_regimen"]).date()

    def medias(dentro_del_centro: bool):
        antes, despues = [], []
        for e in eventos:
            if e.categoria != GASTRONOMIA:
                continue
            if (_comuna(e.lugar) in COMUNAS_DEL_CENTRO) != dentro_del_centro:
                continue
            (despues if e.fecha.date() >= corte else antes).append(e.interes_7d)
        return antes, despues

    centro_antes, centro_despues = medias(True)
    periferia_antes, periferia_despues = medias(False)

    for nombre, muestra in (
        ("centro antes", centro_antes), ("centro después", centro_despues),
        ("periferia antes", periferia_antes), ("periferia después", periferia_despues),
    ):
        assert len(muestra) >= 20, f"solo {len(muestra)} eventos en «{nombre}»: el cambio no le pasa a nadie"

    assert st.mean(centro_despues) < st.mean(centro_antes) * 0.9
    assert st.mean(periferia_despues) > st.mean(periferia_antes) * 1.1


# ---------------------------------------------------------------------------
# 5. Los placebos no significan nada
# ---------------------------------------------------------------------------
def test_las_features_placebo_no_dicen_nada_del_objetivo(dataset):
    """
    Tres columnas sin efecto, para que la importancia por permutación tenga
    contra qué compararse.

    Si alguna sube en el ranking de importancias del modelo entrenado, hay
    sobreajuste o hay fuga. Es una verificación falsable y barata, que es la
    clase que más vale.

    Salvedad medida y no escondida: `largo_del_nombre` correlaciona +0,08 con el
    objetivo, porque los nombres salen de una bolsa por categoría y la categoría
    sí importa. O sea que es un placebo **con una traza débil de una variable de
    verdad**, lo que vuelve la prueba más exigente, no menos: si ni siquiera con
    esa ventaja sube en el ranking, el resultado es más fuerte.
    """
    eventos, _ = dataset
    y = [e.interes_7d for e in eventos]

    def correlacion(xs):
        mx, my = st.mean(xs), st.mean(y)
        num = sum((x - mx) * (v - my) for x, v in zip(xs, y))
        den = math.sqrt(sum((x - mx) ** 2 for x in xs) * sum((v - my) ** 2 for v in y))
        return num / den if den else 0.0

    for columna in PLACEBOS:
        r = correlacion([float(getattr(e, columna)) for e in eventos])
        assert abs(r) < 0.12, f"{columna} correlaciona {r:+.3f} con el objetivo: no es un placebo"


# ---------------------------------------------------------------------------
# 6. La separación latente / observable, que es la que sostiene todo
# ---------------------------------------------------------------------------
def test_lo_latente_no_viaja_en_el_archivo_observable(dataset, tmp_path):
    """
    Ninguna columna de la verdad oculta aparece en el CSV que se entrena.

    Son dos archivos precisamente para que entrenar sobre la respuesta exija
    **abrir otro archivo a propósito**. Este test es el que impide que alguien
    añada `mu_verdadero` a las columnas observables «para depurar» y se le
    quede ahí.
    """
    eventos, manifest = dataset
    latentes = set(COLUMNAS_OCULTAS) - {"id"}
    assert latentes.isdisjoint(COLUMNAS_OBSERVABLES), (
        f"columnas latentes en el archivo observable: {latentes & set(COLUMNAS_OBSERVABLES)}"
    )

    escribir(eventos, manifest, tmp_path)
    with (tmp_path / "eventos_sinteticos.csv").open(encoding="utf-8") as f:
        cabecera = next(csv.reader(f))
    assert latentes.isdisjoint(cabecera)
    assert "interes_7d" in cabecera, "el objetivo sí va: es lo que se predice"

    # Y el manifest tiene con qué reproducirlo.
    escrito = json.loads((tmp_path / "manifest.json").read_text(encoding="utf-8"))
    assert escrito["configuracion"]["semilla"] == Configuracion().semilla
    assert escrito["hash_de_configuracion"] == manifest["hash_de_configuracion"]


# ---------------------------------------------------------------------------
# 7. Reproducible, que es lo que permite volver a medir
# ---------------------------------------------------------------------------
def test_la_misma_semilla_da_el_mismo_dataset():
    """
    Dos corridas, el mismo archivo. Sin esto no se puede saber si un cambio
    mejoró algo, que es la única forma de trabajar en esto.
    """
    config = Configuracion(eventos_objetivo=300)
    unos, manifest_uno = generar(config)
    otros, manifest_otro = generar(config)
    assert [e.interes_7d for e in unos] == [e.interes_7d for e in otros]
    assert [e.celda for e in unos] == [e.celda for e in otros]
    assert manifest_uno["hash_de_configuracion"] == manifest_otro["hash_de_configuracion"]

    # Y otra semilla da otro dataset: si no, la semilla no estaría haciendo nada.
    distintos, _ = generar(Configuracion(semilla=7, eventos_objetivo=300))
    assert [e.interes_7d for e in distintos] != [e.interes_7d for e in unos]

    # El hash cambia cuando cambia la configuración, aunque la semilla sea igual.
    assert Configuracion(proporcion_de_fracasos=0.2).hash() != config.hash()
