"""
El recomendador contesta aunque no haya modelo, y no compara peras con manzanas.

Los dos primeros tests son los que pide §2.7 del plan, y los dos protegen contra
el mismo desastre: que el día de la defensa falte el `.joblib` —no se copió a la
imagen, la versión de scikit-learn no coincide— y la pantalla se caiga entera por
un archivo. Con estos, lo que pasa es que enseña la heurística y avisa.
"""
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core import planes
from app.core.database import Base, get_db
from app.core.time import utcnow
from app.ml.modelo import obtener_modelo, olvidar_modelo
from app.models import (  # noqa: F401  (para que SQLAlchemy resuelva las relaciones)
    attendance, category, comment, event, event_document, event_image, like,
    review, saved_event, support_ticket, user,
)
from app.models.category import Category
from app.services import spots_service
from scripts.generador import LUGARES_HISTORICOS


@pytest.fixture()
def db():
    motor = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(bind=motor)
    sesion = sessionmaker(bind=motor)()
    # Las ocho categorías reales, que es lo que el recomendador traduce.
    for nombre in (
        "Arte y Cultura", "Deportes", "Tecnología", "Gastronomía",
        "Música", "Educación", "Negocios", "Familiar",
    ):
        sesion.add(Category(name=nombre, description=""))
    sesion.commit()
    try:
        yield sesion
    finally:
        sesion.close()


@pytest.fixture(autouse=True)
def sin_cache():
    """Cada test empieza sin modelo cargado en memoria."""
    olvidar_modelo()
    yield
    olvidar_modelo()


def _id_de(db, nombre: str) -> int:
    return db.query(Category).filter(Category.name == nombre).first().id


# ---------------------------------------------------------------------------
# §2.7 punto 5
# ---------------------------------------------------------------------------
def test_sin_archivo_el_modelo_es_none_y_no_lanza(tmp_path):
    """
    Una carpeta vacía no es un error, es un estado.

    `obtener_modelo` tiene que devolver `None` y seguir. Si lanzara, cualquier
    endpoint que lo consulte devolvería 500 y la pantalla se quedaría sin nada
    que enseñar por un archivo que falta.
    """
    assert obtener_modelo(tmp_path) is None


def test_un_archivo_ilegible_tampoco_lanza(tmp_path):
    """
    El caso que de verdad pasa: el archivo está, y no sirve.

    Una versión de scikit-learn distinta, una copia a medias, un `joblib` de otra
    máquina. Es más probable que la carpeta vacía y rompe más feo, porque el
    fallo ocurre **dentro** de la carga y no antes.
    """
    (tmp_path / "modelo_v1.joblib").write_bytes(b"esto no es un modelo")
    assert obtener_modelo(tmp_path) is None


# ---------------------------------------------------------------------------
# §2.7 punto 6
# ---------------------------------------------------------------------------
def test_sin_modelo_el_recomendador_contesta_con_la_heuristica(db, monkeypatch, tmp_path):
    """
    Degradación elegante: 200 con `estado: "heuristica"`, nunca un 503.

    Un 503 el día de la presentación por un archivo que no se copió al contenedor
    sería la peor forma posible de perder una pantalla que funciona. La
    heurística de tres términos ya existía y ordena razonablemente; lo que no
    hace es predecir cuánta gente, y por eso la respuesta lo dice en
    `advertencias` en vez de dejar que alguien lea el número como si fuera una
    predicción.
    """
    monkeypatch.setattr(spots_service, "obtener_modelo", lambda: None)

    respuesta = spots_service.recomendar(db, category_id=_id_de(db, "Gastronomía"), limite=3)

    assert respuesta["estado"] == "heuristica"
    assert respuesta["candidatos"], "sin modelo tiene que seguir habiendo candidatos"
    # Lo que importa es que avise que no predice asistencia. Desde el 9 de
    # noviembre de 2026 lo dice sin la palabra «heurística», que no le decía nada
    # a quien organiza.
    assert any("no calcula cuánta gente irá" in a for a in respuesta["advertencias"])
    for candidato in respuesta["candidatos"]:
        assert candidato["nivel"] in ("bajo", "medio", "alto")
        assert candidato["antecedentes"] >= spots_service.MINIMO_ANTECEDENTES


def test_con_modelo_el_estado_lo_dice(db):
    """Y cuando el modelo sí está, la respuesta no finge ser otra cosa."""
    if obtener_modelo() is None:
        pytest.skip("no hay modelo entrenado en artefactos/")
    respuesta = spots_service.recomendar(db, category_id=_id_de(db, "Gastronomía"), limite=3)
    assert respuesta["estado"] == "modelo"
    assert respuesta["modelo"]["familia"]
    assert respuesta["modelo"]["mae"] < respuesta["modelo"]["mae_b3"], (
        "el modelo publicado debería ser mejor que B3; si no, no debería estar publicado"
    )


# ---------------------------------------------------------------------------
# Lo que hace que la recomendación sirva
# ---------------------------------------------------------------------------
def test_para_un_evento_pequeno_no_recomienda_un_estadio(db):
    """
    Un sitio bueno para ochenta personas no es un sitio bueno para cinco mil.

    Este test existe por un fallo que se vio en pantalla: sin filtrar la historia
    por tramo de público, el recomendador contestaba **«haz tu feria de comida
    para 200 personas en el Santander Arena»**. El promedio de esa celda es alto
    porque ahí se hacen conciertos de tres mil personas, y comparar eso con una
    feria de barrio no compara nada.

    Lo que **no** se comprueba acá, y conviene decir por qué: que para una feria
    chica gane una plaza de la periferia, que es donde el catálogo sembró la
    afinidad de la gastronomía. Se intentó y falla, y falla por una razón que es
    el resultado y no un error — ver el test de abajo.
    """
    gastronomia = _id_de(db, "Gastronomía")
    chica = spots_service.recomendar(db, category_id=gastronomia, escala="pequeno", limite=5)
    nombres = [c["ancla"]["nombre"] for c in chica["candidatos"]]

    # Los recintos de miles de personas, según el aforo que declara el catálogo y
    # no según el nombre: buscar «Arena» o «Estadio» se rompe en cuanto un
    # recinto real se llama distinto de lo que es, y el Caupolicán es un teatro
    # de cuatro mil personas.
    de_miles = {
        l["n"] for l in LUGARES_HISTORICOS
        if min(a for a in l["aforos"] if a is not None) >= 1500
    }
    assert de_miles, "el catálogo no tiene ningún recinto grande: el test no comprueba nada"
    assert nombres, "no hay candidatos para un evento pequeño"
    assert not de_miles & set(nombres), (
        f"para un evento pequeño recomendó {nombres}: {de_miles & set(nombres)} son de miles de personas"
    )


def test_cuando_la_zona_con_mas_gente_esta_mal_valorada_lo_dice(db):
    """
    El confusor que el modelo no puede deshacer, dicho en pantalla.

    ------------------------------------------------------------------------
    Lo que pasa, medido
    ------------------------------------------------------------------------
    Para una feria de comida el recomendador pone arriba los parques del centro,
    con notas de 2,8, por delante de la Plaza de Maipú que tiene 4,5. La afinidad
    de la gastronomía está sembrada en la periferia, así que parece un error.

    **No lo es.** El modelo predice interés, y al centro va más gente porque vive
    más gente cerca: eso es cierto y es lo que se le pidió predecir. Lo que no
    puede ver es que quien fue lo pasó peor, porque la calidad del organizador
    —la otra mitad de por qué el centro sale alto— no es una columna que exista
    ni pueda existir: nadie la mide antes de que el evento ocurra.

    O sea que es el confusor de siempre, sobreviviendo hasta la pantalla. La
    respuesta correcta no es forzar el ranking, es **decirlo**: acá llega más
    gente, no necesariamente lo pasa mejor. Son dos cosas distintas y quien
    organiza tiene derecho a elegir cuál quiere.
    """
    gastronomia = _id_de(db, "Gastronomía")
    respuesta = spots_service.recomendar(
        db, category_id=gastronomia, escala="pequeno", limite=5
    )
    con_nota_baja = [
        c for c in respuesta["candidatos"]
        if c["nota_de_la_zona"] and c["nota_de_la_zona"] < spots_service.NOTA_QUE_PREOCUPA
    ]
    if not con_nota_baja:
        pytest.skip("en esta tanda ninguna zona recomendada tiene nota baja")

    for candidato in con_nota_baja:
        assert any("no necesariamente lo pasa mejor" in r for r in candidato["porque"]), (
            f"{candidato['ancla']['nombre']} sale recomendada con nota "
            f"{candidato['nota_de_la_zona']} y no lleva el aviso"
        )


def test_una_categoria_sin_historia_dice_que_no_sabe(db):
    """
    Negocios, Educación y Familiar no tienen historial, y eso se dice.

    Inventar un número para una categoría sin antecedentes es peor que una
    pantalla vacía: la pantalla vacía es verdad y el número no. El estado
    `sin_historia` existe para que la pantalla pueda decirlo con esas palabras.
    """
    respuesta = spots_service.recomendar(db, category_id=_id_de(db, "Negocios"))
    assert respuesta["estado"] == "sin_historia"
    assert respuesta["candidatos"] == []
    assert respuesta["advertencias"]


def test_las_zonas_sin_evidencia_se_cuentan_en_vez_de_puntuarse(db):
    """
    Menos de tres antecedentes no compite, y se dice cuántas quedaron fuera.

    Si compitieran, el recomendador estaría premiando o castigando sitios casi
    vacíos, y las dos cosas son falsas: de un sitio donde apenas se hizo nada no
    se sabe si funciona.
    """
    respuesta = spots_service.recomendar(
        db, category_id=_id_de(db, "Gastronomía"), escala="pequeno", limite=20
    )
    assert respuesta["sin_evidencia"] > 0
    assert all(
        c["antecedentes"] >= spots_service.MINIMO_ANTECEDENTES for c in respuesta["candidatos"]
    )
    assert any(str(respuesta["sin_evidencia"]) in a for a in respuesta["advertencias"])


def test_se_dice_con_que_esta_alimentado(db):
    """
    Cuántos eventos sembrados y cuántos reales, separados.

    Decir con qué está alimentada una recomendación es parte de la
    recomendación: un organizador que ve «6 reales» sabe cuánto fiarse, y uno que
    no lo ve tiene que confiar a ciegas.
    """
    respuesta = spots_service.recomendar(db, category_id=_id_de(db, "Música"), limite=1)
    alimentado = respuesta["alimentado_con"]
    assert alimentado["sinteticos"] > 1000
    # La base de este test está vacía de eventos, así que los reales son cero y
    # la suma tiene que cuadrar igual.
    assert alimentado["reales"] == 0
    assert alimentado["eventos"] == alimentado["sinteticos"] + alimentado["reales"]
    assert alimentado["celdas"] > 0


def test_sin_categoria_no_recomienda_nada(db):
    """
    La categoría es la pregunta, no un filtro.

    Lo probó Daniel en pantalla y su objeción es la correcta: si alguien se
    dedica a los eventos de comida y el recomendador le ofrece un teatro, no le
    sirve de nada. Sin categoría, lo que se estaba contestando era el promedio de
    todas juntas — y ahí la señal se cancela, porque toda la que este
    recomendador puede encontrar es de la forma «la música funciona acá, la
    gastronomía allá». Lo que queda al promediar es dónde hay más gente, que el
    organizador ya sabe.
    """
    respuesta = spots_service.recomendar(db, category_id=None)
    assert respuesta["estado"] == "falta_categoria"
    assert respuesta["candidatos"] == []
    assert "Elige de qué es tu evento" in respuesta["advertencias"][0]


def test_cada_candidato_trae_su_intervalo(db):
    """
    Entre cuántas y cuántas, no un número solo.

    Quien lea «24 personas» va a planificar para 24. El intervalo sale de los
    residuos medidos sobre cortes que el modelo no vio, así que es ancho — y ese
    ancho es el honesto: el intervalo estrecho que salía de la dispersión entre
    los árboles cubría el 28 % cuando decía cubrir el 80.
    """
    if obtener_modelo() is None:
        pytest.skip("no hay modelo entrenado en artefactos/")
    respuesta = spots_service.recomendar(
        db, category_id=_id_de(db, "Gastronomía"), escala="pequeno", limite=3
    )
    for candidato in respuesta["candidatos"]:
        intervalo = candidato["intervalo"]
        assert intervalo, "un candidato sin intervalo enseña una precisión que no existe"
        assert intervalo["desde"] <= candidato["prediccion"] <= intervalo["hasta"]
        assert intervalo["desde"] >= 0, "no se puede esperar un número negativo de personas"


def test_sin_fecha_no_se_afirma_nada_sobre_la_competencia(db):
    """
    «Esa semana ya hay dos eventos cerca» necesita una semana.

    Lo cazó Daniel usándola: la pantalla afirmaba con qué competirías sin que
    nadie hubiera dicho cuándo era el evento, porque el servidor usaba **hoy**.
    Y no era solo la frase — el mes entra en la predicción, así que estaba
    contestando para septiembre sin que nadie lo pidiera.

    Sin fecha: competencia en cero, y un aviso de que la cifra es la de un mes
    cualquiera. Con fecha: la ventana es la del evento.
    """
    musica = _id_de(db, "Música")
    sin_fecha = spots_service.recomendar(db, category_id=musica, limite=3)

    assert sin_fecha["fecha"] is None
    assert all(c["competencia"] == 0 for c in sin_fecha["candidatos"])
    assert any("Sin una fecha" in a for a in sin_fecha["advertencias"])


def test_la_fecha_cambia_la_prediccion(db):
    """
    Diciembre no es septiembre, y el modelo lo sabe.

    La estacionalidad está sembrada en el generador —enero y febrero la ciudad se
    vacía, septiembre son las Fiestas Patrias— y el mes es una característica del
    modelo. Si mover la fecha no moviera la predicción, o la estacionalidad no
    llegó al modelo o la fecha no llega al servidor, y las dos son fallos.
    """
    if obtener_modelo() is None:
        pytest.skip("no hay modelo entrenado en artefactos/")
    musica = _id_de(db, "Música")
    septiembre = spots_service.recomendar(
        db, category_id=musica, fecha=date(2026, 9, 18), limite=3
    )
    diciembre = spots_service.recomendar(
        db, category_id=musica, fecha=date(2026, 12, 19), limite=3
    )

    assert septiembre["fecha"] == "2026-09-18"
    de_septiembre = [c["prediccion"] for c in septiembre["candidatos"]]
    de_diciembre = [c["prediccion"] for c in diciembre["candidatos"]]
    assert de_septiembre != de_diciembre, (
        "cambiar la fecha no movió ninguna predicción: la estacionalidad no está llegando"
    )


def test_un_recinto_no_aparece_dos_veces(db):
    """
    La lista enseñaba dos y hasta cuatro veces el mismo sitio.

    La causa es del generador: a las coordenadas se les pone un desplazamiento de
    ±80 m —para que la celda no acabe siendo el recinto disfrazado de zona— y eso
    cruza el borde cuando el recinto está cerca de uno. La Plaza de Puente Alto
    queda repartida en cuatro celdas, y cada una competía por su cuenta.

    Para el modelo son cuatro zonas y está bien que lo sean: la rejilla es su
    unidad de medida. Para quien lee la pantalla son **la Plaza de Puente Alto**,
    y verla cuatro veces no es un detalle estético — ocupa cuatro de los cinco
    puestos y esconde cuatro sitios que sí eran distintos.
    """
    for escala in ("pequeno", "mediano", "grande"):
        respuesta = spots_service.recomendar(
            db, category_id=_id_de(db, "Gastronomía"), escala=escala, limite=5
        )
        nombres = [c["ancla"]["nombre"] for c in respuesta["candidatos"]]
        assert len(nombres) == len(set(nombres)), (
            f"con escala «{escala}» se repite un recinto: {nombres}"
        )


def test_los_hechos_hablan_del_recinto_entero(db):
    """
    Si un recinto ocupa dos celdas, sus eventos se cuentan juntos.

    Enseñar los de una sola celda diría «20 eventos» de un sitio que tiene 61, y
    el organizador no tiene forma de saber que existe una rejilla por debajo.
    """
    respuesta = spots_service.recomendar(
        db, category_id=_id_de(db, "Gastronomía"), escala="pequeno", limite=5
    )
    repartidos = [c for c in respuesta["candidatos"] if (c["sostiene"] or {}).get("celdas", 1) > 1]
    if not repartidos:
        pytest.skip("en esta tanda ningún recinto recomendado ocupa más de una celda")
    for candidato in repartidos:
        sostiene = candidato["sostiene"]
        assert candidato["antecedentes"] == sostiene["eventos"], (
            f"{candidato['ancla']['nombre']} dice {candidato['antecedentes']} eventos y sus "
            f"{sostiene['celdas']} celdas suman {sostiene['eventos']}"
        )


# ---------------------------------------------------------------------------
# Quién lo puede usar: es del plan Productora
# ---------------------------------------------------------------------------

@pytest.fixture()
def cliente():
    """
    La API de verdad, con su propia base en memoria y una cuenta por plan.

    `StaticPool` porque el cliente HTTP corre en otro hilo, y sin él ese hilo
    abriría su propia base en memoria, vacía.
    """
    import main
    from app.models.user import User
    from app.routes.users import get_current_user

    motor = create_engine(
        "sqlite:///:memory:", connect_args={"check_same_thread": False}, poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=motor)
    sesion = sessionmaker(bind=motor)()
    sesion.add(Category(name="Música", description=""))
    cuentas = {
        plan: User(
            username=plan, email=f"{plan}@eventus.cl", first_name=plan, last_name="Prueba",
            hashed_password="x", is_organizer=True, documents_verified=True, plan=plan,
        )
        for plan in (planes.GRATIS, planes.PRODUCTORA)
    }
    sesion.add_all(cuentas.values())
    sesion.commit()

    quien = {}
    main.app.dependency_overrides[get_db] = lambda: sesion
    main.app.dependency_overrides[get_current_user] = lambda: quien["cuenta"]

    def como(plan):
        quien["cuenta"] = cuentas[plan]
        # Sin `with`: así no corre el arranque, que crearía tablas en la base de
        # desarrollo.
        return TestClient(main.app)

    try:
        yield como
    finally:
        main.app.dependency_overrides.clear()
        sesion.close()


def test_donde_publicar_es_del_plan_productora(cliente):
    """
    Sin el plan, 402 con el precio, igual que promocionar sin pagar.

    La pantalla de Planes lo vendía como de Productora y la ruta le contestaba a
    cualquiera con sesión. Lo decidió Daniel el 9 de noviembre de 2026.
    """
    respuesta = cliente(planes.GRATIS).get(
        "/api/analytics/recomendaciones", params={"category_id": 1}
    )
    assert respuesta.status_code == 402
    detalle = respuesta.json()["detail"]
    assert "Productora" in detalle and "$39.990" in detalle


def test_el_detalle_de_una_zona_tambien_es_del_plan(cliente):
    respuesta = cliente(planes.GRATIS).get("/api/analytics/zona/resenas", params={"celda": "0:0"})
    assert respuesta.status_code == 402


def test_la_productora_si_lo_usa(cliente):
    productora = cliente(planes.PRODUCTORA)
    assert productora.get(
        "/api/analytics/recomendaciones", params={"category_id": 1}
    ).status_code == 200
    assert productora.get(
        "/api/analytics/zona/resenas", params={"celda": "0:0"}
    ).status_code == 200


def test_lo_que_la_gente_busca_sigue_abierto(cliente):
    """
    «Crecer» enseña a cualquier organizador qué categorías se buscan más.

    Es información de mercado agregada, no el recomendador: restringir uno no
    tiene que llevarse el otro por delante.
    """
    assert cliente(planes.GRATIS).get("/api/analytics/brecha").status_code == 200
