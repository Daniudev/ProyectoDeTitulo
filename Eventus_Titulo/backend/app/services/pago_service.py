"""
Los pagos de Eventus: iniciar una compra, confirmarla y entregar lo comprado.

------------------------------------------------------------------------
Dónde se paga
------------------------------------------------------------------------
Hay tres compras, y son los tres sitios donde la app pide dinero:

    promoción          Promocionar un evento propio ya publicado, con el plan
                       gratuito. Es el 402 de `EventService.promocionar`: con la
                       pasarela deja de ser el final del camino y pasa a ser el
                       principio.
    evento adicional   Publicar un evento más cuando el plan gratuito ya tiene
                       su cupo lleno. Es el 402 de `comprobar_cupo`. Se paga
                       antes de crear el evento y queda como crédito.
    plan               Un mes del plan Productora.

Las dos primeras son la misma compra del catálogo (`por_evento`, $12.990): un
evento suelto que sale destacado y que se publica **además** del gratuito.

------------------------------------------------------------------------
Las cuatro reglas del paso 5
------------------------------------------------------------------------
Son las que pedía el modelo de negocio, y cada una tiene su test:

  1. **Lo comprado se entrega después de confirmar**, nunca contra la intención
     de pagar. Volver de Webpay no es pagar: hay que preguntar.
  2. **Confirmar es idempotente.** Si la persona recarga la página de vuelta, la
     orden ya está resuelta y se devuelve tal cual, sin volver a preguntarle a
     Webpay ni entregar dos veces.
  3. **Un token vencido se rechaza** y la orden queda como vencida.
  4. **Un pago rechazado queda registrado**, no entrega nada y dice por qué.
"""
import secrets
from datetime import timedelta
from typing import Optional
from urllib.parse import urlsplit

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import planes
from app.core.config import settings
from app.core.time import as_aware, utcnow
from app.core.webpay import ErrorDeWebpay, cliente_webpay
from app.models.event import PUBLICADO, Event
from app.models.pago import ANULADO, APROBADO, INICIADO, RECHAZADO, VENCIDO, Pago
from app.models.user import User
from app.services.event_service import EventService

DURACION_DEL_PLAN = timedelta(days=30)

# Una orden que se quedó «iniciada» más que esto es que la persona cerró la
# pestaña de Webpay sin volver: no hay retorno que la resuelva, así que se da
# por vencida al mirarla. Holgado sobre los minutos que da Webpay para pagar y
# confirmar, para no vencer nunca una que todavía puede terminar.
ORDEN_HUERFANA = timedelta(minutes=30)

TIPOS_DE_PAGO = {"VN": "Crédito", "VC": "Crédito en cuotas", "VD": "Débito", "VP": "Prepago"}

MOTIVOS = {
    RECHAZADO: "El banco rechazó el pago. No se cobró nada.",
    ANULADO: "Anulaste el pago en Webpay. No se cobró nada.",
    VENCIDO: "Se acabó el tiempo para pagar. No se cobró nada.",
}


def _conflicto(mensaje: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_409_CONFLICT, detail=mensaje)


def _descripcion(pago: Pago) -> str:
    if pago.concepto == planes.PRODUCTORA:
        return "Plan Productora · un mes"
    if pago.evento is not None and pago.usado_at is None:
        return f"Promoción de «{pago.evento.name}»"
    if pago.evento is not None:
        return f"Evento adicional · «{pago.evento.name}»"
    return "Un evento adicional al plan gratuito"


class PagoService:

    # --------------------------------------------------------------------------
    # Iniciar
    # --------------------------------------------------------------------------

    @staticmethod
    def validar_retorno(url: str, origen_propio: str) -> str:
        """
        Que la vuelta de Webpay sea a la app de Eventus y a ningún otro sitio.

        Sin esto, cualquiera podría crear una compra cuyo retorno mande a otra
        página con el token en la dirección: una redirección abierta con la marca
        de la pasarela encima. Valen los orígenes de CORS —la app en desarrollo— y
        el propio, que es el de la imagen de producción, donde todo sale de uno.
        """
        partes = urlsplit(url or "")
        origen = f"{partes.scheme}://{partes.netloc}"
        permitidos = {o.rstrip("/") for o in settings.cors_origins_list} | {origen_propio.rstrip("/")}
        if partes.scheme not in ("http", "https") or origen not in permitidos:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="La dirección de retorno no es de Eventus.",
            )
        return url

    @staticmethod
    def _iniciar(
        db: Session,
        usuario: User,
        concepto: str,
        monto: int,
        evento: Optional[Event],
        url_retorno: str,
        url_de_pago: str,
    ) -> dict:
        pago = Pago(
            # Hasta 26 caracteres, como la `buy_order` de Webpay. La fecha
            # delante para que se lea y se ordene; el resto, al azar.
            orden_compra=f"EV{utcnow():%y%m%d}{secrets.token_hex(4).upper()}",
            sesion=f"usuario-{usuario.id}",
            user_id=usuario.id,
            concepto=concepto,
            event_id=evento.id if evento else None,
            monto=monto,
            estado=INICIADO,
            created_at=utcnow(),
        )
        db.add(pago)
        db.flush()
        try:
            creada = cliente_webpay(db, url_de_pago).crear(
                pago.orden_compra, pago.sesion, monto, url_retorno,
            )
        except ErrorDeWebpay as error:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"No se pudo iniciar el pago en Webpay: {error.mensaje}",
            ) from None
        pago.token = creada["token"]
        db.commit()
        return {
            "token": creada["token"],
            "url": creada["url"],
            "orden_compra": pago.orden_compra,
            "monto": monto,
        }

    @staticmethod
    def iniciar_promocion(
        db: Session, usuario: User, event_id: int, url_retorno: str, url_de_pago: str
    ) -> dict:
        """Pagar la promoción de un evento propio, publicado y por venir."""
        evento = EventService._evento_propio(db, event_id, usuario.id)
        EventService.comprobar_promocionable(evento)
        if evento.destacado:
            raise _conflicto(f"«{evento.name}» ya está promocionado.")
        plan = usuario.plan or planes.GRATIS
        if planes.PLANES.get(plan, planes.PLANES[planes.GRATIS])["destaca_eventos"]:
            raise _conflicto("Tu plan ya incluye promocionar: actívalo sin pagar.")
        if EventService.promocion_pagada(db, evento.id):
            raise _conflicto(
                f"La promoción de «{evento.name}» ya está pagada: vuelve a activarla sin costo."
            )
        return PagoService._iniciar(
            db, usuario, planes.POR_EVENTO, planes.PRECIO_POR_EVENTO_CLP, evento,
            url_retorno, url_de_pago,
        )

    @staticmethod
    def iniciar_evento_adicional(
        db: Session, usuario: User, url_retorno: str, url_de_pago: str
    ) -> dict:
        """Pagar un evento más cuando el cupo del plan gratuito está lleno."""
        cupo = PagoService.cupo(db, usuario)
        if cupo["limite"] is None:
            raise _conflicto("Tu plan no tiene límite de eventos: no hace falta pagar uno adicional.")
        if cupo["credito"]:
            raise _conflicto("Ya tienes un evento adicional pagado sin usar. Úsalo al crear tu próximo evento.")
        if not cupo["lleno"]:
            raise _conflicto("Todavía te queda cupo gratis: puedes publicar sin pagar.")
        return PagoService._iniciar(
            db, usuario, planes.POR_EVENTO, planes.PRECIO_POR_EVENTO_CLP, None,
            url_retorno, url_de_pago,
        )

    @staticmethod
    def iniciar_plan(
        db: Session, usuario: User, plan: str, url_retorno: str, url_de_pago: str
    ) -> dict:
        """Pagar un mes de un plan de cuenta. Hoy solo se vende Productora."""
        if plan != planes.PRODUCTORA:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="El único plan que se contrata es Productora; el gratuito no se paga.",
            )
        hasta = as_aware(usuario.plan_hasta)
        if usuario.plan == planes.PRODUCTORA:
            # Vigente, se renueva solo en su última semana: el mes nuevo se suma
            # al que queda (ver `_entregar`). Sin fecha no vence, así que no hay
            # nada que renovar.
            renovable = timedelta(days=planes.PLANES[planes.PRODUCTORA]["renovable_dias_antes"])
            if hasta is None:
                raise _conflicto("Ya tienes el plan Productora.")
            if hasta - utcnow() > renovable:
                raise _conflicto(
                    f"Ya tienes el plan Productora vigente. Se puede renovar en los "
                    f"últimos {renovable.days} días antes de que venza."
                )
        return PagoService._iniciar(
            db, usuario, planes.PRODUCTORA, planes.PRECIO_PRODUCTORA_MENSUAL_CLP, None,
            url_retorno, url_de_pago,
        )

    # --------------------------------------------------------------------------
    # Confirmar
    # --------------------------------------------------------------------------

    @staticmethod
    def _orden_propia(db: Session, usuario: User, token: str = None, orden: str = None) -> Pago:
        consulta = db.query(Pago).filter(Pago.user_id == usuario.id)
        pago = (
            consulta.filter(Pago.token == token).first() if token
            else consulta.filter(Pago.orden_compra == orden).first() if orden
            else None
        )
        if pago is None:
            # 404 también para la orden de otro: no se confirma ni se enumera lo ajeno.
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No encontramos ese pago.")
        return pago

    @staticmethod
    def confirmar(db: Session, usuario: User, token: str, url_de_pago: str) -> dict:
        """
        El paso 5: preguntarle a Webpay cómo terminó y, si se pagó, entregar.

        Idempotente: una orden ya resuelta se devuelve tal cual. Es lo que pasa
        cuando la persona recarga la página de vuelta, y es justo el momento en
        que no se puede cobrar ni entregar dos veces.
        """
        pago = PagoService._orden_propia(db, usuario, token=token)
        if pago.estado != INICIADO:
            return PagoService.comprobante(pago, ya_resuelto=True)

        try:
            resultado = cliente_webpay(db, url_de_pago).confirmar(token)
        except ErrorDeWebpay as error:
            if error.tipo == "sin_pagar":
                raise _conflicto("El pago todavía no se completó en Webpay.") from None
            pago.estado = {"vencida": VENCIDO, "anulada": ANULADO}.get(error.tipo, RECHAZADO)
            pago.motivo = MOTIVOS[pago.estado] if pago.estado != RECHAZADO else error.mensaje
            pago.resuelto_at = utcnow()
            db.commit()
            return PagoService.comprobante(pago)

        detalle = resultado.get("card_detail") or {}
        pago.tarjeta = detalle.get("card_number")
        pago.codigo_autorizacion = resultado.get("authorization_code")
        pago.tipo_pago = resultado.get("payment_type_code")
        pago.cuotas = resultado.get("installments_number") or 0
        pago.resuelto_at = utcnow()

        # Lo que recomienda Transbank: comprobar que la respuesta es de **esta**
        # orden y por **este** monto antes de entregar nada.
        coincide = (
            resultado.get("buy_order") == pago.orden_compra
            and resultado.get("amount") == pago.monto
        )
        if resultado.get("response_code") == 0 and resultado.get("status") == "AUTHORIZED" and coincide:
            pago.estado = APROBADO
            PagoService._entregar(db, pago)
        else:
            pago.estado = RECHAZADO
            pago.motivo = (
                MOTIVOS[RECHAZADO] if coincide
                else "La respuesta de Webpay no corresponde a esta orden. No se entregó nada."
            )
        db.commit()
        return PagoService.comprobante(pago)

    @staticmethod
    def _entregar(db: Session, pago: Pago) -> None:
        """
        Lo comprado, en la misma transacción que aprueba la orden.

        Una sola escritura para las dos cosas: si se cae a la mitad no queda una
        orden aprobada sin entregar, ni un evento destacado sin orden.
        """
        if pago.concepto == planes.POR_EVENTO and pago.evento is not None:
            if pago.evento.deleted_at is None:
                pago.evento.destacado = True
            return

        if pago.concepto == planes.PRODUCTORA:
            usuario = pago.usuario
            ahora = utcnow()
            hasta = as_aware(usuario.plan_hasta)
            base = hasta if usuario.plan == planes.PRODUCTORA and hasta and hasta > ahora else ahora
            usuario.plan = planes.PRODUCTORA
            usuario.plan_hasta = base + DURACION_DEL_PLAN
            # «Todos tus eventos salen destacados» es lo que se compró, también
            # los que ya estaban publicados y por venir.
            (
                db.query(Event)
                .filter(
                    Event.organizer_id == usuario.id,
                    Event.deleted_at.is_(None),
                    Event.estado == PUBLICADO,
                    Event.date > ahora,
                )
                .update({Event.destacado: True}, synchronize_session=False)
            )
        # El evento adicional (`por_evento` sin evento) no entrega nada todavía:
        # queda como crédito y se gasta al crear el evento.

    @staticmethod
    def vencer_planes(db: Session, usuario: Optional[User] = None) -> int:
        """
        El plan Productora es mensual: al vencer, la cuenta vuelve al gratuito.

        ------------------------------------------------------------------------
        Por qué existe
        ------------------------------------------------------------------------
        `plan_hasta` se escribía al pagar y nadie lo leía después. Todas las
        reglas de planes —el cupo, las imágenes, la promoción, «dónde
        publicar»— deciden con `usuario.plan`, así que un mes después de pagar
        la cuenta seguía con todo. Daniel, el 9 de noviembre de 2026: «debería
        ser mensual». Con esto, `usuario.plan` dice siempre el plan vigente y
        ninguna de esas reglas tiene que mirar la fecha.

        ------------------------------------------------------------------------
        Qué se retira y qué no
        ------------------------------------------------------------------------
        Es lo inverso de `_entregar`: el plan destacó todos los eventos de la
        cuenta, así que al vencer dejan de estarlo, **salvo los que se
        promocionaron pagando aparte**, que se compraron sueltos y ya son de ese
        evento (la misma regla que `promocion_pagada`). Lo publicado no se
        despublica ni pierde fotos: el plan gratuito limita lo que se crea o se
        agrega desde ahora.

        `plan_hasta` se queda como está: es la fecha en que venció, y la
        pantalla de Planes la dice. Un plan sin fecha (las cuentas sembradas,
        una cortesía) no vence.

        ------------------------------------------------------------------------
        Cuándo corre
        ------------------------------------------------------------------------
        Con `usuario`, para esa cuenta: lo llama `get_current_user` en cada
        petición, así que quien pide nunca ve un plan que ya venció. Sin
        `usuario`, para todas: lo corre el servidor al arrancar y cada pocos
        minutos (`main.py`), para que los eventos de quien no vuelve a entrar
        también dejen de salir destacados.

        Devuelve cuántas cuentas vencieron.
        """
        ahora = utcnow()

        def vencida(cuenta: User) -> bool:
            hasta = as_aware(cuenta.plan_hasta)
            return cuenta.plan == planes.PRODUCTORA and hasta is not None and hasta <= ahora

        if usuario is not None:
            # El atajo de cada petición: casi nunca hay nada que hacer, y se sabe
            # sin preguntarle a la base.
            cuentas = [usuario] if vencida(usuario) else []
        else:
            cuentas = [
                cuenta
                for cuenta in db.query(User).filter(
                    User.plan == planes.PRODUCTORA, User.plan_hasta.isnot(None)
                )
                if vencida(cuenta)
            ]
        if not cuentas:
            return 0

        # Sin nulos: un `NOT IN` con un nulo en la lista no deja pasar ninguna fila.
        pagados = select(Pago.event_id).where(
            Pago.concepto == planes.POR_EVENTO,
            Pago.estado == APROBADO,
            Pago.event_id.isnot(None),
        )
        for cuenta in cuentas:
            cuenta.plan = planes.GRATIS
            (
                db.query(Event)
                .filter(
                    Event.organizer_id == cuenta.id,
                    Event.destacado.is_(True),
                    Event.id.not_in(pagados),
                )
                .update({Event.destacado: False}, synchronize_session=False)
            )
        db.commit()
        return len(cuentas)

    @staticmethod
    def abandonar(db: Session, usuario: User, token: str = None, orden: str = None) -> dict:
        """
        La vuelta sin pagar: anulada en el formulario (`TBK_TOKEN`) o vencida
        (solo `TBK_ORDEN_COMPRA`). Se registra, no se entrega nada.
        """
        pago = PagoService._orden_propia(db, usuario, token=token, orden=orden)
        if pago.estado == INICIADO:
            pago.estado = ANULADO if token else VENCIDO
            pago.motivo = MOTIVOS[pago.estado]
            pago.resuelto_at = utcnow()
            db.commit()
            return PagoService.comprobante(pago)
        return PagoService.comprobante(pago, ya_resuelto=True)

    # --------------------------------------------------------------------------
    # Consultar
    # --------------------------------------------------------------------------

    @staticmethod
    def _vencer_huerfanas(db: Session, consulta) -> None:
        limite = utcnow() - ORDEN_HUERFANA
        cambio = False
        for pago in consulta.filter(Pago.estado == INICIADO).all():
            if as_aware(pago.created_at) < limite:
                pago.estado = VENCIDO
                pago.motivo = "No se volvió de Webpay y el pago no se completó. No se cobró nada."
                pago.resuelto_at = utcnow()
                cambio = True
        if cambio:
            db.commit()

    @staticmethod
    def cupo(db: Session, usuario: User) -> dict:
        """Lo que puede publicar ahora, y si tiene un evento adicional pagado."""
        plan = usuario.plan or planes.GRATIS
        limite = planes.limite_de_eventos_activos(plan)
        activos = EventService.contar_activos(db, usuario.id)
        return {
            "plan": plan,
            "limite": limite,
            "activos": activos,
            "lleno": limite is not None and activos >= limite,
            "credito": EventService.credito_disponible(db, usuario.id) is not None,
            "precio_evento": planes.PRECIO_POR_EVENTO_CLP,
            "precio_plan": planes.PRECIO_PRODUCTORA_MENSUAL_CLP,
        }

    @staticmethod
    def comprobante(pago: Pago, ya_resuelto: bool = False) -> dict:
        """Lo que se le enseña a la persona, y lo que ve el equipo en el panel."""
        fecha = as_aware(pago.resuelto_at or pago.created_at)
        hasta = as_aware(pago.usuario.plan_hasta) if pago.usuario else None
        return {
            "orden_compra": pago.orden_compra,
            "estado": pago.estado,
            "concepto": pago.concepto,
            "descripcion": _descripcion(pago),
            "monto": pago.monto,
            "monto_texto": planes.en_pesos(pago.monto),
            "tarjeta": pago.tarjeta,
            "codigo_autorizacion": pago.codigo_autorizacion,
            "tipo_pago": TIPOS_DE_PAGO.get(pago.tipo_pago or "", None),
            "cuotas": pago.cuotas or 0,
            "fecha": fecha.isoformat() if fecha else None,
            "motivo": pago.motivo,
            "event_id": pago.event_id,
            "usuario": pago.usuario.email if pago.usuario else None,
            "plan_hasta": (
                hasta.isoformat()
                if hasta and pago.concepto == planes.PRODUCTORA and pago.estado == APROBADO
                else None
            ),
            "ya_resuelto": ya_resuelto,
        }

    @staticmethod
    def de_usuario(db: Session, usuario: User) -> list[dict]:
        PagoService._vencer_huerfanas(db, db.query(Pago).filter(Pago.user_id == usuario.id))
        pagos = (
            db.query(Pago).filter(Pago.user_id == usuario.id)
            .order_by(Pago.created_at.desc()).limit(50).all()
        )
        return [PagoService.comprobante(p) for p in pagos]

    @staticmethod
    def todos(db: Session) -> list[dict]:
        PagoService._vencer_huerfanas(db, db.query(Pago))
        pagos = db.query(Pago).order_by(Pago.created_at.desc()).limit(200).all()
        return [PagoService.comprobante(p) for p in pagos]

