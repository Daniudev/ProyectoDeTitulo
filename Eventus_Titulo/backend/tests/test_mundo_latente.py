"""
El mundo latente da el mundo que dice dar.

Estos tests no comprueban aritmética: comprueban **afirmaciones sobre el
dominio**. Si alguien retoca la tabla de estacionalidad y sin querer pone el
verano en julio, o cambia los pesos y deja a Vitacura con más público que
Maipú, aquí se ve. Sin ellos, un error así solo aparecería al final, como un
modelo que aprende una ciudad que no existe.
"""
import statistics as st

import pytest

from app.ml.datos.catalogo import Azar
from app.ml.datos.mundo import (
    CATEGORIAS,
    CUANTOS_ORGANIZADORES_PEQUENOS,
    CUANTOS_USUARIOS,
    ESTACIONALIDAD,
    NOMBRE_DE_CATEGORIA,
    comunas,
    estacionalidad,
    generar_usuarios,
    organizadores_latentes,
)

MUSICA, DEPORTES, ARTE, GASTRONOMIA, TECNOLOGIA, TEATRO = CATEGORIAS


def test_el_calendario_es_del_hemisferio_sur():
    """
    Enero y febrero son bajos, septiembre es alto.

    Es la comprobación que atrapa el error más caro de esta tabla: copiar una
    estacionalidad del hemisferio norte. En Santiago el verano es enero y la
    ciudad se vacía; las Fiestas Patrias son en septiembre y son el mes del año
    para la gastronomía. Una tabla invertida no daría ningún error, solo un
    modelo que recomienda festivales al aire libre en pleno invierno.
    """
    for categoria in CATEGORIAS:
        nombre = NOMBRE_DE_CATEGORIA[categoria]
        enero, febrero = estacionalidad(categoria, 1), estacionalidad(categoria, 2)
        assert enero < 0.9 and febrero < 0.9, f"{nombre} no baja en vacaciones"

    # Septiembre manda en gastronomía y en música, que es lo que hacen las
    # Fiestas Patrias.
    for categoria in (GASTRONOMIA, MUSICA):
        septiembre = estacionalidad(categoria, 9)
        resto = [estacionalidad(categoria, m) for m in range(1, 13) if m != 9]
        assert septiembre == max(resto + [septiembre]), (
            f"{NOMBRE_DE_CATEGORIA[categoria]}: septiembre debería ser el pico del año"
        )

    # El teatro y las salas viven bajo techo: el invierno no los hunde.
    for categoria in (TEATRO, ARTE):
        invierno = min(estacionalidad(categoria, m) for m in (6, 7, 8))
        assert invierno >= 1.0, f"{NOMBRE_DE_CATEGORIA[categoria]} no debería caer en invierno"


def test_ninguna_categoria_infla_el_año_entero():
    """
    La estacionalidad reparte, no regala.

    Una fila cuya media fuera 1,4 no estaría modelando una temporada: estaría
    subiendo esa categoría todo el año, y el modelo lo aprendería como «la
    tecnología funciona» en vez de «la tecnología tiene temporada».
    """
    for categoria in CATEGORIAS:
        fila = ESTACIONALIDAD[categoria]
        assert len(fila) == 12
        media = sum(fila) / 12
        assert media == pytest.approx(1.0, abs=0.05), (
            f"{NOMBRE_DE_CATEGORIA[categoria]}: media anual {media:.3f}"
        )
        # Y que haya temporada de verdad: una fila plana no distingue nada.
        assert max(fila) / min(fila) >= 1.5


def test_el_mes_se_cuenta_desde_uno():
    """
    El origen es JavaScript, donde los meses empiezan en cero.

    Mezclar los dos criterios desplazaría las Fiestas Patrias a octubre sin dar
    ningún error, así que la función rechaza lo que no es un mes de verdad.
    """
    assert estacionalidad(MUSICA, 9) == ESTACIONALIDAD[MUSICA][8]
    with pytest.raises(ValueError):
        estacionalidad(MUSICA, 0)
    with pytest.raises(ValueError):
        estacionalidad(MUSICA, 13)


def test_el_tipo_de_organizador_no_es_el_dato():
    """
    Hay dispersión dentro de cada tipo, y por eso el tipo no basta.

    Si todos los colectivos tuvieran la misma calidad, «tipo» sería un proxy
    perfecto de la latente y el confusor de la semana 8 se podría resolver
    mirando una sola columna. Dos organizadores del mismo tipo tienen que poder
    diferir más de lo que difieren dos tipos.
    """
    orgs = organizadores_latentes(Azar(42))
    # Los ocho del catálogo más la cola de colectivos pequeños.
    assert len(orgs) == 8 + CUANTOS_ORGANIZADORES_PEQUENOS
    assert len({o.nombre for o in orgs}) == len(orgs), "dos organizadores con el mismo nombre"
    assert all(o.calidad >= 0.5 for o in orgs)

    # La cola tiene que ser claramente peor que la cabeza, que es lo que le da
    # fuerza al confusor: si los que se quedan fuera del centro fueran igual de
    # buenos, concentrar a los buenos en el centro no inflaría nada.
    cabeza = [o.calidad for o in orgs[:8]]
    cola = [o.calidad for o in orgs[8:]]
    assert st.mean(cola) < st.mean(cabeza) * 0.75

    por_tipo = {}
    for o in orgs:
        por_tipo.setdefault(o.tipo, []).append(o.calidad)
    assert any(max(v) - min(v) > 0.15 for v in por_tipo.values() if len(v) > 1), (
        "ningún tipo tiene dispersión interna: el tipo sería un proxy perfecto"
    )

    # Y con la misma semilla, la misma gente. Sin esto no se puede volver a
    # medir nada.
    assert [o.calidad for o in organizadores_latentes(Azar(42))] == [o.calidad for o in orgs]


def test_la_gente_vive_donde_vive_la_gente():
    """
    El reparto sigue a la población, no a los recintos.

    Sin pesos, Vitacura tendría tanto público como Maipú porque cada una tiene un
    recinto en el catálogo, y la señal espacial acabaría midiendo dónde hay
    recintos en vez de dónde hay gente.
    """
    lista = comunas()
    assert len(lista) >= 20
    por_nombre = {c["comuna"]: c for c in lista}
    assert por_nombre["Maipú"]["peso"] > por_nombre["Vitacura"]["peso"] * 4

    usuarios = generar_usuarios(Azar(42))
    assert len(usuarios) == CUANTOS_USUARIOS

    cuantos_en = {}
    for u in usuarios:
        cuantos_en[u.comuna] = cuantos_en.get(u.comuna, 0) + 1
    assert cuantos_en.get("Maipú", 0) > cuantos_en.get("Vitacura", 0)

    # Dentro de una comuna la gente no está toda en el mismo punto: si lo
    # estuviera, sus vecinos compartirían celda y la señal espacial saldría en
    # escalones.
    celdas_de_maipu = {u.celda.clave for u in usuarios if u.comuna == "Maipú"}
    assert len(celdas_de_maipu) > 1


def test_cada_persona_tiene_una_forma_y_no_le_gusta_todo():
    """
    Un vector de preferencias plano no informa de nada.

    La afinidad categoría × zona solo se puede notar en los datos si hay gente
    que prefiere una categoría sobre las demás. Si a todo el mundo le gustara
    todo por igual, el conteo mediría densidad de población y ya está — que es
    justo el error que el recomendador tiene que poder evitar.
    """
    usuarios = generar_usuarios(Azar(7))
    for u in usuarios[:50]:
        gustos = sorted((u.gusto_por(c) for c in CATEGORIAS), reverse=True)
        assert gustos[0] >= 1.0
        assert gustos[-1] <= 0.15

    # Y la actividad tiene cola: la mayoría sale poco, unos pocos salen mucho.
    actividades = sorted(u.actividad for u in usuarios)
    mediana = actividades[len(actividades) // 2]
    assert max(actividades) > mediana * 3

    # Reproducible, como todo lo demás.
    assert [u.comuna for u in generar_usuarios(Azar(7))] == [u.comuna for u in usuarios]
