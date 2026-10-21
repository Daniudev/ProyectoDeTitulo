"""
Las reglas del buscador: fechas, comunas, precio y lo que sobra.

Cada caso salió de probar el buscador y verlo fallar, o de buscar a propósito
dónde podía fallar. Las frases son del equipo y no del test externo: el test
externo mide el clasificador, y usarlo para afinar reglas lo contaminaría.

El día de referencia es fijo —miércoles 21 de octubre de 2026— porque la fecha
es parte de la pregunta: «este finde» dicho un miércoles y un sábado son dos
rangos distintos.
"""
from datetime import date

import pytest

from app.ml.buscador.reglas import interpretar, terminos_libres

MIERCOLES = date(2026, 10, 21)
SABADO = date(2026, 10, 24)


def _cuando(q, hoy=MIERCOLES):
    r = interpretar(q, hoy)
    return r.desde, r.hasta


# --- fechas --------------------------------------------------------------------


@pytest.mark.parametrize(
    "consulta, desde, hasta",
    [
        ("hoy", date(2026, 10, 21), date(2026, 10, 21)),
        ("mañana", date(2026, 10, 22), date(2026, 10, 22)),
        ("pasado mañana", date(2026, 10, 23), date(2026, 10, 23)),
        # El finde va de viernes a domingo (decisión de Daniel, 21 oct).
        ("carrete este finde", date(2026, 10, 23), date(2026, 10, 25)),
        ("fin de semana largo", date(2026, 10, 23), date(2026, 10, 25)),
        ("el sabado en la noche", date(2026, 10, 24), date(2026, 10, 24)),
        ("la proxima semana", date(2026, 10, 26), date(2026, 11, 1)),
        ("este mes", date(2026, 10, 21), date(2026, 10, 31)),
        # «el próximo mes» contiene «próximo» y se leía como dos semanas.
        ("feria el proximo mes", date(2026, 11, 1), date(2026, 11, 30)),
        ("teatro en diciembre", date(2026, 12, 1), date(2026, 12, 31)),
        ("conciertos en marzo", date(2027, 3, 1), date(2027, 3, 31)),
        ("el 31 de octubre", date(2026, 10, 31), date(2026, 10, 31)),
        ("el 15", date(2026, 11, 15), date(2026, 11, 15)),
        ("para navidad", date(2026, 12, 24), date(2026, 12, 25)),
        ("año nuevo", date(2026, 12, 31), date(2027, 1, 1)),
        ("fiestas patrias", date(2027, 9, 17), date(2027, 9, 19)),
        ("fin de mes", date(2026, 10, 25), date(2026, 10, 31)),
    ],
)
def test_las_fechas(consulta, desde, hasta):
    assert _cuando(consulta) == (desde, hasta)


def test_en_la_manana_es_la_franja_y_no_el_dia_siguiente():
    assert _cuando("taller en la mañana") == (None, None)


def test_el_finde_dicho_un_sabado_es_el_que_esta_pasando():
    assert _cuando("algo este finde", SABADO) == (date(2026, 10, 24), date(2026, 10, 25))


# --- comunas -------------------------------------------------------------------


@pytest.mark.parametrize(
    "consulta, comuna",
    [
        ("conciertos este finde en providencia", "Providencia"),
        ("nunoa", "Ñuñoa"),
        ("pac", "Pedro Aguirre Cerda"),
        ("teatro en santiago centro", "Santiago"),
        ("concierto en independencia", "Independencia"),
        ("feria en colina", "Colina"),
        ("metro la florida", "La Florida"),
        # Las que son también palabras comunes, dichas como palabra y no como lugar.
        ("dia de la independencia", None),
        ("una colina para ver la ciudad", None),
        ("la reina del sur", None),
        ("san pedro de atacama", None),
        # Un lugar con nombre de comuna no es la comuna.
        ("parque padre hurtado", None),
        ("avenida providencia", None),
        # «Santiago» solo es la ciudad: se dice, pero no filtra.
        ("eventos en santiago", None),
    ],
)
def test_las_comunas(consulta, comuna):
    assert interpretar(consulta, MIERCOLES).comuna == comuna


def test_santiago_a_secas_es_la_ciudad():
    assert interpretar("feria en santiago", MIERCOLES).en_la_ciudad


# --- precio --------------------------------------------------------------------


def test_gratis_y_barato_son_cosas_distintas():
    assert interpretar("algo gratis", MIERCOLES).gratis
    barato = interpretar("algo barato en maipu", MIERCOLES)
    assert barato.barato and not barato.gratis
    assert interpretar("menos de 5 lucas", MIERCOLES).barato


# --- lo que sobra --------------------------------------------------------------


@pytest.mark.parametrize(
    "consulta, libres",
    [
        # La compañía, el relleno y lo que acompaña a una fecha no filtran: cada
        # una de estas vaciaba el mapa al buscarse en el nombre de los eventos.
        ("con mi polola", []),
        ("el finde que viene", []),
        ("feria de las pulgas el proximo lunes", ["feria", "pulgas"]),
        ("harto carrete", ["carrete"]),
        ("menos de 5 lucas", []),
    ],
)
def test_lo_que_sobra(consulta, libres):
    r = interpretar(consulta, MIERCOLES)
    assert terminos_libres(consulta, r.usados) == libres
