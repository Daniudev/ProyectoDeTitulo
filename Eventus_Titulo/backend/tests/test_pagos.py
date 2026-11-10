"""
La pasarela de pago: el flujo de Webpay Plus contra el simulador.

Lo que se comprueba aquí es lo que el modelo de negocio pedía poder demostrar
(`Documentacion/MODELO_DE_NEGOCIO_2026-08-23.md` §5), más las reglas de qué se
puede comprar:

  - Lo comprado se entrega **después de confirmar**, no al volver de Webpay.
  - Confirmar dos veces —recargar la página de vuelta— no entrega dos veces.
  - Un token vencido se rechaza y la orden queda como vencida.
  - Un pago rechazado queda registrado y no entrega nada.

La base es un SQLite en memoria, como en el resto de los tests: un test que
dependa de los datos sembrados hoy pasa o falla según el día.
"""
from datetime import timedelta

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core import planes
from app.core.database import Base, get_db
from app.core.time import utcnow
from app.core.webpay import ErrorDeWebpay, WebpayHttp
# Todos los modelos, como en `main.py`: las relaciones se resuelven por nombre.
from app.models import (  # noqa: F401
    attendance, category, comment, event, event_document, event_image, like,
    pago, review, saved_event, support_ticket, user,
)
from app.models.category import Category
from app.models.event import EN_REVISION, PUBLICADO, Event
from app.models.pago import ANULADO, APROBADO, RECHAZADO, VENCIDO, Pago
from app.models.user import User
from app.schemas.event import EventCreate
from app.services.event_service import EventService
from app.services.pago_service import PagoService
from app.simulador_webpay import modelo as modelo_webpay  # noqa: F401
from app.simulador_webpay import servicio as simulador
from app.simulador_webpay.modelo import TransaccionWebpay

URL_DE_PAGO = "http://testserver/webpay-simulado/pagar"
RETORNO = "http://localhost:5173/"
VISA = "4051 8856 0044 6623"          # aprueba
MASTERCARD = "5186 0595 5959 0568"    # rechaza


@pytest.fixture()
def db():
    # `StaticPool`: una sola conexión, para que el cliente HTTP del último test
    # vea la misma base en memoria que el resto.
    motor = create_engine(
        "sqlite:///:memory:", connect_args={"check_same_thread": False}, poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=motor)
    sesion = sessionmaker(bind=motor)()
    try:
        yield sesion
    finally:
        sesion.close()


def _organizador(db, nombre, plan="gratis"):
    persona = User(
        username=nombre, email=f"{nombre}@eventus.cl", first_name=nombre, last_name="Prueba",
        hashed_password="x", is_organizer=True, documents_verified=True, plan=plan,
    )
    db.add(persona)
    db.commit()
    return persona


def _evento(db, organizador, nombre, dias=10, estado=PUBLICADO, destacado=False):
    categoria = db.query(Category).first()
    evento = Event(
        name=nombre, description="Un evento de prueba para la pasarela.",
        date=utcnow() + timedelta(days=dias), location="Plaza de Maipú, Maipú",
        latitude=-33.5107, longitude=-70.7580, category_id=categoria.id,
        organizer_id=organizador.id, estado=estado, destacado=destacado,
    )
    db.add(evento)
    db.commit()
    return evento


@pytest.fixture()
def mundo(db):
    db.add(Category(name="Música", description=""))
    db.commit()
    gratis = _organizador(db, "vecina")
    return {
        "db": db,
        "gratis": gratis,
        "productora": _organizador(db, "productora", plan=planes.PRODUCTORA),
        "publicado": _evento(db, gratis, "Tocata en la plaza"),
    }


def _pagar(db, token, numero=VISA, acepta=True):
    """Lo que hace la persona en la pantalla de Webpay: tarjeta y banco."""
    tarjeta = simulador.TARJETAS[simulador.solo_digitos(numero)]
    simulador.registrar_tarjeta(db, token, numero, "12/29", tarjeta["cvv"] or "", 1)
    return simulador.autenticar_en_el_banco(db, token, "11.111.111-1", "123", acepta)


def _promocion(mundo):
    db, gratis, evento = mundo["db"], mundo["gratis"], mundo["publicado"]
    return PagoService.iniciar_promocion(db, gratis, evento.id, RETORNO, URL_DE_PAGO)


# ------------------------------------------------------------------------------
# Las cuatro reglas del paso 5
# ------------------------------------------------------------------------------

def test_lo_comprado_se_entrega_despues_de_confirmar(mundo):
    db, gratis, evento = mundo["db"], mundo["gratis"], mundo["publicado"]
    iniciado = _promocion(mundo)
    assert iniciado["url"] == URL_DE_PAGO and len(iniciado["token"]) == 64

    retorno = _pagar(db, iniciado["token"])
    assert retorno.startswith(RETORNO) and f"token_ws={iniciado['token']}" in retorno
    db.refresh(evento)
    assert evento.destacado is False, "volver de Webpay no es pagar: falta confirmar"

    comprobante = PagoService.confirmar(db, gratis, iniciado["token"], URL_DE_PAGO)
    db.refresh(evento)
    assert comprobante["estado"] == APROBADO
    assert comprobante["tarjeta"] == "6623"
    assert len(comprobante["codigo_autorizacion"]) == 6
    assert evento.destacado is True


def test_confirmar_dos_veces_no_entrega_dos_veces(mundo):
    db, gratis = mundo["db"], mundo["gratis"]
    iniciado = _promocion(mundo)
    _pagar(db, iniciado["token"])

    primero = PagoService.confirmar(db, gratis, iniciado["token"], URL_DE_PAGO)
    segundo = PagoService.confirmar(db, gratis, iniciado["token"], URL_DE_PAGO)

    assert primero["ya_resuelto"] is False and segundo["ya_resuelto"] is True
    assert segundo["orden_compra"] == primero["orden_compra"]
    assert segundo["codigo_autorizacion"] == primero["codigo_autorizacion"]
    assert db.query(Pago).filter(Pago.estado == APROBADO).count() == 1
    # Y a Webpay se le preguntó una sola vez: una segunda confirmación ahí es un error.
    with pytest.raises(simulador.ErrorWebpay):
        simulador.confirmar(db, iniciado["token"])


def test_un_token_vencido_se_rechaza(mundo):
    db, gratis, evento = mundo["db"], mundo["gratis"], mundo["publicado"]
    iniciado = _promocion(mundo)
    transaccion = db.query(TransaccionWebpay).filter_by(token=iniciado["token"]).one()
    transaccion.created_at = utcnow() - simulador.VIGENCIA_PARA_PAGAR - timedelta(minutes=1)
    db.commit()

    with pytest.raises(simulador.ErrorWebpay):
        simulador.para_pagar(db, iniciado["token"])
    comprobante = PagoService.confirmar(db, gratis, iniciado["token"], URL_DE_PAGO)
    db.refresh(evento)
    assert comprobante["estado"] == VENCIDO
    assert evento.destacado is False


def test_un_pago_que_no_se_confirma_a_tiempo_se_reversa(mundo):
    db, gratis, evento = mundo["db"], mundo["gratis"], mundo["publicado"]
    iniciado = _promocion(mundo)
    _pagar(db, iniciado["token"])
    transaccion = db.query(TransaccionWebpay).filter_by(token=iniciado["token"]).one()
    transaccion.authorized_at = utcnow() - simulador.VIGENCIA_PARA_CONFIRMAR - timedelta(minutes=1)
    db.commit()

    comprobante = PagoService.confirmar(db, gratis, iniciado["token"], URL_DE_PAGO)
    db.refresh(evento)
    assert comprobante["estado"] == VENCIDO
    assert evento.destacado is False


@pytest.mark.parametrize("numero, acepta", [(MASTERCARD, True), (VISA, False)])
def test_un_pago_rechazado_queda_registrado_y_no_entrega(mundo, numero, acepta):
    """Rechaza la tarjeta (la Mastercard de prueba) o la persona en el banco."""
    db, gratis, evento = mundo["db"], mundo["gratis"], mundo["publicado"]
    iniciado = _promocion(mundo)
    _pagar(db, iniciado["token"], numero=numero, acepta=acepta)

    comprobante = PagoService.confirmar(db, gratis, iniciado["token"], URL_DE_PAGO)
    db.refresh(evento)
    assert comprobante["estado"] == RECHAZADO
    assert "No se cobró nada" in comprobante["motivo"]
    assert evento.destacado is False
    assert db.query(Pago).filter_by(orden_compra=comprobante["orden_compra"]).count() == 1


def test_anular_en_webpay_queda_registrado(mundo):
    db, gratis = mundo["db"], mundo["gratis"]
    iniciado = _promocion(mundo)
    retorno = simulador.anular(db, iniciado["token"])
    assert "TBK_TOKEN=" in retorno and "token_ws" not in retorno

    comprobante = PagoService.abandonar(db, gratis, token=iniciado["token"])
    assert comprobante["estado"] == ANULADO
    # Y confirmar después no lo resucita.
    assert PagoService.confirmar(db, gratis, iniciado["token"], URL_DE_PAGO)["estado"] == ANULADO


def test_el_simulador_solo_acepta_tarjetas_de_prueba(mundo):
    iniciado = _promocion(mundo)
    with pytest.raises(simulador.ErrorWebpay) as error:
        simulador.registrar_tarjeta(mundo["db"], iniciado["token"], "4111 1111 1111 1111", "12/29", "123", 1)
    assert error.value.mensaje == simulador.AVISO_SIMULADOR


def test_una_orden_de_otro_no_se_confirma(mundo):
    iniciado = _promocion(mundo)
    with pytest.raises(HTTPException) as error:
        PagoService.confirmar(mundo["db"], mundo["productora"], iniciado["token"], URL_DE_PAGO)
    assert error.value.status_code == 404


# ------------------------------------------------------------------------------
# Qué se puede promocionar
# ------------------------------------------------------------------------------

def test_solo_se_promociona_lo_publicado_y_por_venir(mundo):
    db, gratis = mundo["db"], mundo["gratis"]
    en_revision = _evento(db, gratis, "Feria esperando permiso", estado=EN_REVISION)
    pasado = _evento(db, gratis, "Feria de la semana pasada", dias=-7)
    for evento in (en_revision, pasado):
        for intento in (
            lambda: PagoService.iniciar_promocion(db, gratis, evento.id, RETORNO, URL_DE_PAGO),
            lambda: EventService.promocionar(db, evento.id, gratis),
        ):
            with pytest.raises(HTTPException) as error:
                intento()
            assert error.value.status_code == 409


def test_la_productora_no_paga_por_promocionar(mundo):
    db, productora = mundo["db"], mundo["productora"]
    suyo = _evento(db, productora, "Festival de la productora")
    with pytest.raises(HTTPException) as error:
        PagoService.iniciar_promocion(db, productora, suyo.id, RETORNO, URL_DE_PAGO)
    assert error.value.status_code == 409
    assert EventService.promocionar(db, suyo.id, productora).destacado is True


def test_sin_pagar_promocionar_pide_el_pago(mundo):
    with pytest.raises(HTTPException) as error:
        EventService.promocionar(mundo["db"], mundo["publicado"].id, mundo["gratis"])
    assert error.value.status_code == 402


def test_una_promocion_pagada_se_reactiva_sin_volver_a_pagar(mundo):
    db, gratis, evento = mundo["db"], mundo["gratis"], mundo["publicado"]
    iniciado = _promocion(mundo)
    _pagar(db, iniciado["token"])
    PagoService.confirmar(db, gratis, iniciado["token"], URL_DE_PAGO)

    assert EventService.quitar_promocion(db, evento.id, gratis).destacado is False
    assert EventService.promocionar(db, evento.id, gratis).destacado is True


# ------------------------------------------------------------------------------
# El plan Productora y el evento adicional
# ------------------------------------------------------------------------------

def test_pagar_el_plan_productora(mundo):
    db, gratis, evento = mundo["db"], mundo["gratis"], mundo["publicado"]
    iniciado = PagoService.iniciar_plan(db, gratis, planes.PRODUCTORA, RETORNO, URL_DE_PAGO)
    assert iniciado["monto"] == planes.PRECIO_PRODUCTORA_MENSUAL_CLP
    _pagar(db, iniciado["token"])
    comprobante = PagoService.confirmar(db, gratis, iniciado["token"], URL_DE_PAGO)

    db.refresh(gratis)
    db.refresh(evento)
    assert comprobante["estado"] == APROBADO and comprobante["plan_hasta"]
    assert gratis.plan == planes.PRODUCTORA
    dias = (gratis.plan_hasta.replace(tzinfo=None) - utcnow().replace(tzinfo=None)).days
    assert 29 <= dias <= 30
    assert evento.destacado is True, "«todos tus eventos salen destacados» incluye los que ya estaban"

    with pytest.raises(HTTPException) as error:
        PagoService.iniciar_plan(db, gratis, planes.PRODUCTORA, RETORNO, URL_DE_PAGO)
    assert error.value.status_code == 409


# ------------------------------------------------------------------------------
# El plan Productora es mensual
# ------------------------------------------------------------------------------

def _productora_hasta(db, nombre, dias):
    """Una cuenta Productora a la que le quedan `dias` (negativos: ya venció)."""
    persona = _organizador(db, nombre, plan=planes.PRODUCTORA)
    persona.plan_hasta = utcnow() + timedelta(days=dias)
    db.commit()
    return persona


def test_al_vencer_el_plan_la_cuenta_vuelve_al_gratuito(mundo):
    db = mundo["db"]
    persona = _organizador(db, "vence")
    pagado = _evento(db, persona, "Promocionado aparte")
    iniciado = PagoService.iniciar_promocion(db, persona, pagado.id, RETORNO, URL_DE_PAGO)
    _pagar(db, iniciado["token"])
    PagoService.confirmar(db, persona, iniciado["token"], URL_DE_PAGO)
    # Después contrató Productora, que destacó el resto, y se le acabó el mes.
    del_plan = _evento(db, persona, "Destacado por el plan", destacado=True)
    persona.plan = planes.PRODUCTORA
    persona.plan_hasta = utcnow() - timedelta(days=1)
    db.commit()

    assert PagoService.vencer_planes(db) == 1
    for cosa in (persona, del_plan, pagado):
        db.refresh(cosa)
    assert persona.plan == planes.GRATIS
    assert persona.plan_hasta is not None, "la fecha se queda: es cuándo venció"
    assert del_plan.destacado is False
    assert pagado.destacado is True, "lo que se pagó aparte es de ese evento"


def test_un_plan_vigente_o_sin_fecha_no_vence(mundo):
    db = mundo["db"]
    vigente = _productora_hasta(db, "vigente", 5)
    sin_fecha = mundo["productora"]   # sin `plan_hasta`: sembrada o de cortesía
    evento = _evento(db, vigente, "Sigue destacado", destacado=True)

    assert PagoService.vencer_planes(db) == 0
    for cosa in (vigente, sin_fecha, evento):
        db.refresh(cosa)
    assert vigente.plan == sin_fecha.plan == planes.PRODUCTORA
    assert evento.destacado is True


def test_en_la_ultima_semana_se_renueva_y_el_mes_se_suma(mundo):
    db = mundo["db"]
    persona = _productora_hasta(db, "renueva", 3)
    antes = persona.plan_hasta
    iniciado = PagoService.iniciar_plan(db, persona, planes.PRODUCTORA, RETORNO, URL_DE_PAGO)
    _pagar(db, iniciado["token"])
    PagoService.confirmar(db, persona, iniciado["token"], URL_DE_PAGO)

    db.refresh(persona)
    sumados = persona.plan_hasta.replace(tzinfo=None) - antes.replace(tzinfo=None)
    assert sumados.days == 30, "el mes nuevo empieza cuando termina el que queda"


def test_con_mas_de_una_semana_por_delante_no_se_renueva(mundo):
    persona = _productora_hasta(mundo["db"], "temprano", 20)
    with pytest.raises(HTTPException) as error:
        PagoService.iniciar_plan(mundo["db"], persona, planes.PRODUCTORA, RETORNO, URL_DE_PAGO)
    assert error.value.status_code == 409


def _evento_nuevo(categoria_id, nombre="Segunda tocata del mes"):
    return EventCreate(
        name=nombre, description="Una segunda tocata, la que se pagó aparte.",
        date=utcnow() + timedelta(days=20), location="Plaza Ñuñoa, Ñuñoa",
        latitude=-33.456, longitude=-70.5966, category_id=categoria_id,
    )


def test_el_evento_adicional_se_paga_antes_y_se_gasta_al_crear(mundo):
    db, gratis = mundo["db"], mundo["gratis"]
    categoria = db.query(Category).first()

    with pytest.raises(HTTPException) as error:
        EventService.create_event(db, _evento_nuevo(categoria.id), gratis.id)
    assert error.value.status_code == 402

    iniciado = PagoService.iniciar_evento_adicional(db, gratis, RETORNO, URL_DE_PAGO)
    _pagar(db, iniciado["token"])
    PagoService.confirmar(db, gratis, iniciado["token"], URL_DE_PAGO)
    assert PagoService.cupo(db, gratis)["credito"] is True

    segundo = EventService.create_event(db, _evento_nuevo(categoria.id), gratis.id)
    assert segundo.destacado is True
    credito = db.query(Pago).filter_by(orden_compra=iniciado["orden_compra"]).one()
    assert credito.event_id == segundo.id and credito.usado_at is not None
    # El pagado no ocupa el cupo gratuito: sigue habiendo uno activo que cuenta.
    assert EventService.contar_activos(db, gratis.id) == 1

    with pytest.raises(HTTPException) as error:
        EventService.create_event(db, _evento_nuevo(categoria.id, "Tercera tocata del mes"), gratis.id)
    assert error.value.status_code == 402


def test_un_evento_adicional_sin_publicar_que_se_borra_devuelve_el_credito(mundo):
    db, gratis = mundo["db"], mundo["gratis"]
    categoria = db.query(Category).first()
    iniciado = PagoService.iniciar_evento_adicional(db, gratis, RETORNO, URL_DE_PAGO)
    _pagar(db, iniciado["token"])
    PagoService.confirmar(db, gratis, iniciado["token"], URL_DE_PAGO)

    segundo = EventService.create_event(db, _evento_nuevo(categoria.id), gratis.id)
    EventService.delete_event(db, segundo.id, gratis.id)
    assert PagoService.cupo(db, gratis)["credito"] is True


def test_no_se_paga_un_evento_adicional_con_cupo_libre(mundo):
    db, productora = mundo["db"], mundo["productora"]
    vecino = _organizador(db, "vecino")
    for persona in (productora, vecino):
        with pytest.raises(HTTPException) as error:
            PagoService.iniciar_evento_adicional(db, persona, RETORNO, URL_DE_PAGO)
        assert error.value.status_code == 409


def test_la_vuelta_de_webpay_tiene_que_ser_a_eventus():
    assert PagoService.validar_retorno(RETORNO, "http://127.0.0.1:8000") == RETORNO
    for ajena in ("https://otro-sitio.cl/", "javascript:alert(1)", ""):
        with pytest.raises(HTTPException) as error:
            PagoService.validar_retorno(ajena, "http://127.0.0.1:8000")
        assert error.value.status_code == 400


# ------------------------------------------------------------------------------
# Por HTTP: el mismo contrato que Transbank
# ------------------------------------------------------------------------------

@pytest.fixture()
def cliente(db):
    import main

    main.app.dependency_overrides[get_db] = lambda: db
    try:
        # Sin `with`: así no corre el arranque, que crearía tablas en la base de
        # desarrollo.
        yield TestClient(main.app)
    finally:
        main.app.dependency_overrides.clear()


def test_el_cliente_http_habla_con_el_simulador_por_su_api(db, cliente):
    from app.core.config import settings

    webpay = WebpayHttp(
        "http://testserver/webpay-simulado", settings.WEBPAY_CODIGO_COMERCIO,
        settings.WEBPAY_API_KEY, cliente=cliente,
    )
    creada = webpay.crear("EV-PRUEBA-1", "sesion-1", 12990, RETORNO)
    assert creada["url"] == URL_DE_PAGO

    _pagar(db, creada["token"])
    resultado = webpay.confirmar(creada["token"])
    assert resultado["status"] == "AUTHORIZED" and resultado["response_code"] == 0
    assert resultado["amount"] == 12990 and resultado["card_detail"]["card_number"] == "6623"

    with pytest.raises(ErrorDeWebpay) as error:
        webpay.confirmar(creada["token"])
    assert error.value.tipo == "confirmada"

    intruso = WebpayHttp("http://testserver/webpay-simulado", "597000000000", "otra", cliente=cliente)
    with pytest.raises(ErrorDeWebpay):
        intruso.crear("EV-PRUEBA-2", "sesion-2", 1000, RETORNO)


def test_la_pantalla_de_pago_de_punta_a_punta(db, cliente):
    creada = simulador.crear(db, "EV-PRUEBA-3", "sesion-3", 39990, RETORNO, URL_DE_PAGO)
    token = creada["token"]

    pantalla = cliente.post("/webpay-simulado/pagar", data={"token_ws": token})
    assert pantalla.status_code == 200 and "$39.990" in pantalla.text

    falsa = cliente.post("/webpay-simulado/pagar/tarjeta", data={
        "token_ws": token, "numero": "4111111111111111", "vencimiento": "12/29", "cvv": "123",
    })
    assert "simulador" in falsa.text and "Banco de prueba" not in falsa.text

    banco = cliente.post("/webpay-simulado/pagar/tarjeta", data={
        "token_ws": token, "numero": VISA, "vencimiento": "12/29", "cvv": "123", "cuotas": "3",
    })
    assert "Banco de prueba" in banco.text and "3 cuotas" in banco.text

    vuelta = cliente.post("/webpay-simulado/pagar/banco", data={
        "token_ws": token, "rut": "11.111.111-1", "clave": "123", "accion": "aceptar",
    }, follow_redirects=False)
    assert vuelta.status_code == 303
    assert vuelta.headers["location"] == f"{RETORNO}?token_ws={token}"


def test_quien_entra_con_el_plan_vencido_ya_es_gratuito(db, cliente):
    """
    `get_current_user` vence el plan al pedir: quien entra no espera a la vuelta
    que el servidor da cada diez minutos.
    """
    from app.core.auth import create_access_token

    persona = _productora_hasta(db, "entra", -1)
    token = create_access_token({"sub": persona.username})
    respuesta = cliente.get("/api/users/me", headers={"Authorization": f"Bearer {token}"})
    assert respuesta.status_code == 200
    assert respuesta.json()["plan"] == planes.GRATIS


def test_el_login_tampoco_devuelve_un_plan_vencido(db, cliente):
    """El login entrega la cuenta sin pasar por `get_current_user`."""
    from app.core.auth import get_password_hash

    persona = _productora_hasta(db, "inicia", -1)
    persona.hashed_password = get_password_hash("Clave-de-prueba-1")
    db.commit()
    respuesta = cliente.post(
        "/api/users/login", data={"username": persona.email, "password": "Clave-de-prueba-1"},
    )
    assert respuesta.status_code == 200
    assert respuesta.json()["user"]["plan"] == planes.GRATIS
