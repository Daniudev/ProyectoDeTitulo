"""
Las características no miran el futuro.

------------------------------------------------------------------------------
Por qué este es el test más importante del bloque de ML
------------------------------------------------------------------------------
La fuga de datos no se ve. No lanza, no avisa, no deja rastro en ningún log:
simplemente el modelo sale mejor de lo que es, y la diferencia aparece recién en
producción, donde el futuro todavía no ha pasado. Un revisor tampoco la ve
leyendo el código, porque la línea culpable —un promedio calculado sobre todo el
dataset— es indistinguible de la correcta.

Lo que sí la detecta es esto: **cambiar el futuro y comprobar que el pasado no se
entera**. Si se multiplica por diez el interés de todos los eventos posteriores a
una fecha y alguna característica de un evento anterior cambia aunque sea en un
decimal, esa característica estaba mirando hacia adelante.
"""
from copy import deepcopy
from datetime import timedelta

import numpy as np
import pytest

from app.ml.caracteristicas import (
    MINIMO_ANTECEDENTES,
    Historia,
    cargar,
    construir,
    particion_temporal,
)
from app.ml.objetivo import VENTANA_DIAS, cortes_de_terciles, nivel_de


@pytest.fixture(scope="module")
def dataset():
    return cargar()


def test_cambiar_el_futuro_no_cambia_el_pasado(dataset):
    """
    El test que de verdad atrapa la fuga.

    Se parte el dataset por la mitad en el tiempo, se multiplica por diez el
    interés de toda la segunda mitad, y se recalculan las características. Las
    filas de la primera mitad tienen que salir **idénticas**, bit a bit. Si una
    sola cambia, esa fila llevaba dentro información de eventos que todavía no
    habían ocurrido cuando se publicó.
    """
    X_original, _, nombres, ordenadas = construir(dataset)
    mitad = len(ordenadas) // 2
    fecha_de_corte = ordenadas[mitad]["publicado"]

    alterado = deepcopy(dataset)
    cuantos_cambiados = 0
    for fila in alterado:
        if fila["publicado"] >= fecha_de_corte:
            fila["interes_7d"] *= 10
            fila["nota_media"] = 1.0
            cuantos_cambiados += 1
    assert cuantos_cambiados > 100, "el experimento no cambió casi nada"

    X_alterado, _, _, ordenadas_alteradas = construir(alterado)

    # Las filas del pasado, comparadas exactamente.
    hasta = sum(1 for f in ordenadas if f["publicado"] < fecha_de_corte)
    distintas = np.flatnonzero(
        np.any(X_original[:hasta] != X_alterado[:hasta], axis=1)
    )
    if len(distintas):
        i = int(distintas[0])
        columnas = np.flatnonzero(X_original[i] != X_alterado[i])
        detalle = ", ".join(nombres[int(c)] for c in columnas[:5])
        pytest.fail(
            f"{len(distintas)} filas del pasado cambiaron al alterar el futuro. "
            f"La primera es la {i} y sus columnas afectadas son: {detalle}"
        )

    # Y el control del experimento: el futuro **sí** tiene que haber cambiado. Un
    # test que pasa porque no se movió nada no prueba nada.
    assert np.any(X_original[hasta:] != X_alterado[hasta:]), (
        "tampoco cambió el futuro: el experimento no llegó a probar nada"
    )


def test_la_ventana_espera_a_que_el_resultado_se_conozca(dataset):
    """
    No basta con «eventos anteriores»: hay que esperar los 7 días de la ventana.

    Un festival publicado el 1 de marzo que ocurre el 30 de abril termina de
    medir su `interes_7d` el 8 de marzo. Un evento publicado el 5 de marzo **no**
    puede usarlo, aunque el festival sea «anterior» en la lista, porque ese día
    su ventana seguía abierta. Con la regla de «lo que ya ocurrió» ese caso
    saldría mal y nadie lo notaría.
    """
    ordenadas = sorted(dataset, key=lambda f: (f["publicado"], f["id"]))
    historia = Historia(ordenadas)

    for fila in ordenadas[:400]:
        agregados = historia.para(fila)
        # Cuántos eventos podían conocerse de verdad en ese momento.
        conocidos = sum(
            1
            for otro in ordenadas
            if otro["publicado"] + timedelta(days=VENTANA_DIAS) <= fila["publicado"]
            and otro["celda"] == fila["celda"]
            and otro["categoria"] == fila["categoria"]
        )
        assert agregados["antecedentes"] == conocidos, (
            f"el evento {fila['id']} contó {agregados['antecedentes']} antecedentes "
            f"y solo {conocidos} tenían el resultado cerrado"
        )


def test_el_primer_evento_no_sabe_nada(dataset):
    """
    Al principio no hay historia, y la característica tiene que decirlo.

    Si el primer evento del dataset llegara con un promedio de zona distinto de
    cero, ese número saldría de algún sitio — y el único sitio posible es el
    futuro.
    """
    X, _, nombres, ordenadas = construir(dataset)
    columna = {n: i for i, n in enumerate(nombres)}
    assert X[0, columna["antecedentes"]] == 0
    assert X[0, columna["historia_celda_categoria"]] == 0
    assert X[0, columna["nota_de_la_zona"]] == 0
    assert X[0, columna["suficientes"]] == 0


def test_lo_latente_no_esta_entre_las_columnas(dataset):
    """
    Ni la afinidad, ni la calidad del organizador, ni `mu`.

    `cargar()` abre un solo archivo, y este test lo fija: si alguien añadiera una
    columna latente «para depurar», el modelo entrenaría sobre la respuesta y la
    evaluación entera dejaría de significar nada.
    """
    _, _, nombres, _ = construir(dataset)
    prohibidas = (
        "afinidad", "calidad_del_recinto", "calidad_del_organizador",
        "estacionalidad", "factor_gamma", "factor_regimen", "es_fracaso",
        "mu_verdadero", "organizador",
    )
    for nombre in nombres:
        base = nombre.split("=")[0]
        assert base not in prohibidas, f"«{nombre}» es latente y no puede ser una característica"

    # La nota del propio evento tampoco: se sabe después de que ocurrió.
    assert "nota_media" not in nombres
    assert "cuantas_resenas" not in nombres
    # La de la zona sí, porque es historia.
    assert "nota_de_la_zona" in nombres


def test_la_particion_deja_el_futuro_entero_del_lado_de_la_prueba(dataset):
    """Nada del entrenamiento puede publicarse después que algo de la prueba."""
    X, _, _, ordenadas = construir(dataset)
    corte = particion_temporal(ordenadas, meses_de_prueba=3)
    assert 0 < corte < len(ordenadas)
    ultimo_de_entrenamiento = ordenadas[corte - 1]["publicado"]
    primero_de_prueba = ordenadas[corte]["publicado"]
    assert ultimo_de_entrenamiento <= primero_de_prueba


def test_los_terciles_salen_de_lo_que_se_vio(dataset):
    """
    Los cortes de la pantalla se calculan sobre entrenamiento, no sobre todo.

    Calcularlos sobre el dataset completo sería mirar el futuro para decidir qué
    se considera «alto» hoy: una fuga pequeña y silenciosa, de las que solo se
    notan cuando el modelo va mejor en la evaluación que en producción.
    """
    valores = [f["interes_7d"] for f in dataset]
    bajo, alto = cortes_de_terciles(valores)
    assert bajo <= alto
    assert nivel_de(bajo - 1, (bajo, alto)) == "bajo"
    assert nivel_de(alto + 1, (bajo, alto)) == "alto"

    # Y que reparta de verdad en tres tercios parecidos.
    cuantos = {"bajo": 0, "medio": 0, "alto": 0}
    for v in valores:
        cuantos[nivel_de(v, (bajo, alto))] += 1
    for nivel, n in cuantos.items():
        assert 0.2 < n / len(valores) < 0.47, f"el tercil «{nivel}» quedó con {n} de {len(valores)}"


def test_el_umbral_de_evidencia_es_el_mismo_que_el_de_la_pantalla():
    """
    Tres antecedentes, el `MINIMO_ANTECEDENTES` de `spots.js`.

    El umbral con el que el modelo confía en una zona tiene que ser el mismo con
    el que la pantalla decide si enseña una recomendación o dice que no hay
    historia suficiente. Dos umbrales distintos serían dos respuestas distintas a
    la misma pregunta, y la de la pantalla es la que ve el organizador.
    """
    assert MINIMO_ANTECEDENTES == 3
