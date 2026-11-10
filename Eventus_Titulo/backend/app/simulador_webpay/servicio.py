"""
Lo que hace el simulador: crear, cobrar, anular y confirmar transacciones.

Las respuestas tienen **la forma de las de Webpay Plus** —los mismos campos, con
los mismos nombres—, porque esa forma es el contrato. El comercio no puede notar
si del otro lado está este simulador o Transbank.
"""
import re
import secrets
from datetime import timedelta
from typing import Optional
from urllib.parse import urlencode, urlsplit, urlunsplit, parse_qsl

from sqlalchemy.orm import Session

from app.core.time import as_aware, en_local, utcnow
from app.simulador_webpay.modelo import (
    AUTORIZADA, FALLIDA, INICIADA, REVERSADA, TransaccionWebpay,
)

# Cuánto tiene el usuario para pagar desde que se crea la transacción, y cuánto
# tiene el comercio para confirmarla desde que se pagó. Webpay corta el
# formulario por inactividad en unos minutos y reversa lo que no se confirma; los
# números exactos no importan aquí, importa que **existan**: sin ellos no hay
# caso de «token vencido» que demostrar.
VIGENCIA_PARA_PAGAR = timedelta(minutes=5)
VIGENCIA_PARA_CONFIRMAR = timedelta(minutes=5)

# Las tarjetas de prueba que publica Transbank para su ambiente de integración, y
# lo que responde el banco con cada una. **Ningún otro número se acepta.**
#
#   tipo      «credito» pide CVV y admite cuotas; «debito» y «prepago» no.
#   aprueba   si el banco simulado autoriza o rechaza el pago.
TARJETAS = {
    "4051885600446623": {"marca": "Visa", "tipo": "credito", "cvv": "123", "aprueba": True},
    "370000000002032": {"marca": "American Express", "tipo": "credito", "cvv": "1234", "aprueba": True},
    "5186059559590568": {"marca": "Mastercard", "tipo": "credito", "cvv": "123", "aprueba": False},
    "4051884239937763": {"marca": "Redcompra", "tipo": "debito", "cvv": None, "aprueba": True},
    "4511346660037060": {"marca": "Prepago", "tipo": "prepago", "cvv": None, "aprueba": True},
    "5186008541233829": {"marca": "Redcompra", "tipo": "debito", "cvv": None, "aprueba": False},
}

# La autenticación del banco en el ambiente de integración de Transbank.
RUT_DE_PRUEBA = "111111111"
CLAVE_DE_PRUEBA = "123"

AVISO_SIMULADOR = (
    "Esto es un simulador de Webpay y solo acepta las tarjetas de prueba de "
    "Transbank. No escribas una tarjeta real."
)


class ErrorWebpay(Exception):
    """
    Una negativa del simulador, como las 422 de Transbank.

    `tipo` dice qué pasó en una palabra, para que el comercio no tenga que
    interpretar el texto: `desconocida`, `sin_pagar`, `vencida`, `anulada` o
    `confirmada`.
    """

    def __init__(self, mensaje: str, tipo: str = "desconocida"):
        super().__init__(mensaje)
        self.mensaje = mensaje
        self.tipo = tipo


def solo_digitos(texto: Optional[str]) -> str:
    return re.sub(r"\D", "", texto or "")


def _con_parametros(url: str, parametros: dict) -> str:
    """La URL de retorno con estos parámetros añadidos a los que ya tuviera."""
    partes = urlsplit(url)
    consulta = parse_qsl(partes.query, keep_blank_values=True) + list(parametros.items())
    return urlunsplit(partes._replace(query=urlencode(consulta)))


def _buscar(db: Session, token: str) -> TransaccionWebpay:
    transaccion = (
        db.query(TransaccionWebpay).filter(TransaccionWebpay.token == token).first()
        if token else None
    )
    if transaccion is None:
        raise ErrorWebpay("No existe una transacción con ese token.", "desconocida")
    return transaccion


def vencio_sin_pagar(transaccion: TransaccionWebpay) -> bool:
    return (
        transaccion.status == INICIADA
        and utcnow() > as_aware(transaccion.created_at) + VIGENCIA_PARA_PAGAR
    )


def segundos_para_pagar(transaccion: TransaccionWebpay) -> int:
    restante = as_aware(transaccion.created_at) + VIGENCIA_PARA_PAGAR - utcnow()
    return max(0, int(restante.total_seconds()))


# ------------------------------------------------------------------------------
# La API: lo que llama el comercio
# ------------------------------------------------------------------------------

def crear(
    db: Session, buy_order: str, session_id: str, amount: int, return_url: str, url_de_pago: str
) -> dict:
    """
    `POST /transactions`: crear la transacción y decir adónde mandar al usuario.

    `url_de_pago` es la dirección de la pantalla de pago, que el simulador no
    puede adivinar porque depende de dónde esté publicado.
    """
    if amount <= 0:
        raise ErrorWebpay("El monto tiene que ser mayor que cero.")
    transaccion = TransaccionWebpay(
        # 64 caracteres hexadecimales, como el `token_ws` de Webpay. Al azar de
        # verdad: con el token se puede confirmar, así que no debe adivinarse.
        token=secrets.token_hex(32),
        buy_order=buy_order,
        session_id=session_id,
        amount=amount,
        return_url=return_url,
        status=INICIADA,
        created_at=utcnow(),
    )
    db.add(transaccion)
    db.commit()
    return {"token": transaccion.token, "url": url_de_pago}


def _respuesta(transaccion: TransaccionWebpay) -> dict:
    """El cuerpo de la confirmación y de la consulta, con los campos de Webpay."""
    pagada = as_aware(transaccion.authorized_at)
    return {
        "vci": transaccion.vci,
        "amount": transaccion.amount,
        "status": transaccion.status,
        "buy_order": transaccion.buy_order,
        "session_id": transaccion.session_id,
        "card_detail": {"card_number": transaccion.card_number},
        "accounting_date": en_local(pagada).strftime("%m%d") if pagada else None,
        "transaction_date": pagada.isoformat() if pagada else None,
        "authorization_code": transaccion.authorization_code,
        "payment_type_code": transaccion.payment_type_code,
        "response_code": transaccion.response_code,
        "installments_number": transaccion.installments_number or 0,
    }


def confirmar(db: Session, token: str) -> dict:
    """
    `PUT /transactions/{token}`: el paso 5, el que decide.

    Se confirma **una sola vez**. Una segunda llamada es un error, igual que en
    Transbank, y por eso la idempotencia es responsabilidad del comercio: tiene
    que acordarse de que ya confirmó y no volver a preguntar.
    """
    transaccion = _buscar(db, token)

    if transaccion.committed_at is not None:
        raise ErrorWebpay("Esta transacción ya fue confirmada.", "confirmada")
    if transaccion.aborted_at is not None:
        raise ErrorWebpay("El usuario anuló el pago en el formulario.", "anulada")
    if transaccion.status == REVERSADA:
        raise ErrorWebpay("La transacción venció antes de confirmarse y se reversó.", "vencida")
    if transaccion.status == INICIADA:
        if vencio_sin_pagar(transaccion):
            raise ErrorWebpay("La transacción venció sin que se pagara.", "vencida")
        raise ErrorWebpay("La transacción todavía no se ha pagado.", "sin_pagar")

    if transaccion.status == AUTORIZADA and utcnow() > (
        as_aware(transaccion.authorized_at) + VIGENCIA_PARA_CONFIRMAR
    ):
        transaccion.status = REVERSADA
        db.commit()
        raise ErrorWebpay("La transacción venció antes de confirmarse y se reversó.", "vencida")

    # Autorizada a tiempo, o rechazada: las dos se confirman y devuelven su
    # resultado. Un rechazo también es una respuesta, con su `response_code`.
    transaccion.committed_at = utcnow()
    db.commit()
    return _respuesta(transaccion)


def estado(db: Session, token: str) -> dict:
    """`GET /transactions/{token}`: cómo está, sin cambiar nada."""
    return _respuesta(_buscar(db, token))


# ------------------------------------------------------------------------------
# La pantalla: lo que hace el usuario
# ------------------------------------------------------------------------------

def para_pagar(db: Session, token: str) -> TransaccionWebpay:
    """La transacción, si todavía se puede pagar."""
    transaccion = _buscar(db, token)
    if transaccion.aborted_at is not None:
        raise ErrorWebpay("Esta compra se anuló.", "anulada")
    if transaccion.status != INICIADA:
        raise ErrorWebpay("Esta compra ya se pagó o se rechazó.", "confirmada")
    if vencio_sin_pagar(transaccion):
        raise ErrorWebpay("Se acabó el tiempo para pagar esta compra.", "vencida")
    return transaccion


def registrar_tarjeta(
    db: Session, token: str, numero: str, vencimiento: str, cvv: str, cuotas: int
) -> dict:
    """
    El paso de la tarjeta. Devuelve la tarjeta reconocida, o lanza el motivo.

    Del número solo se guardan los cuatro últimos dígitos, y nada del CVV ni del
    vencimiento: con eso se pinta el comprobante, que es lo único que hace falta.
    """
    transaccion = para_pagar(db, token)
    digitos = solo_digitos(numero)
    tarjeta = TARJETAS.get(digitos)
    if tarjeta is None:
        raise ErrorWebpay(AVISO_SIMULADOR, "tarjeta")

    if tarjeta["tipo"] == "credito":
        if not re.fullmatch(r"(0[1-9]|1[0-2])/\d{2}", (vencimiento or "").strip()):
            raise ErrorWebpay("El vencimiento va como MM/AA. Con las de prueba sirve cualquiera.", "tarjeta")
        if solo_digitos(cvv) != tarjeta["cvv"]:
            raise ErrorWebpay(f"El CVV de la tarjeta de prueba {tarjeta['marca']} es {tarjeta['cvv']}.", "tarjeta")
        cuotas = max(1, min(int(cuotas or 1), 12))
        tipo_de_pago = "VC" if cuotas > 1 else "VN"
    else:
        cuotas = 1
        tipo_de_pago = "VD" if tarjeta["tipo"] == "debito" else "VP"

    transaccion.card_number = digitos[-4:]
    transaccion.payment_type_code = tipo_de_pago
    transaccion.installments_number = cuotas if cuotas > 1 else 0
    transaccion.tarjeta_aprueba = tarjeta["aprueba"]
    db.commit()
    return tarjeta


def autenticar_en_el_banco(db: Session, token: str, rut: str, clave: str, acepta: bool) -> str:
    """
    El paso del banco, y el que cierra el pago. Devuelve la URL de retorno.

    Se autoriza solo si la persona acepta, el RUT y la clave son los de prueba y
    la tarjeta elegida es de las que aprueban. Cualquier otra cosa es un pago
    rechazado: queda `FAILED`, y el comercio lo sabrá al confirmar.
    """
    transaccion = para_pagar(db, token)
    if transaccion.card_number is None:
        raise ErrorWebpay("Falta elegir la tarjeta.", "tarjeta")

    if acepta and (solo_digitos(rut) != RUT_DE_PRUEBA or (clave or "").strip() != CLAVE_DE_PRUEBA):
        raise ErrorWebpay("Para el banco de prueba, el RUT es 11.111.111-1 y la clave 123.", "banco")

    aprobado = acepta and bool(transaccion.tarjeta_aprueba)
    transaccion.status = AUTORIZADA if aprobado else FALLIDA
    transaccion.response_code = 0 if aprobado else -1
    transaccion.vci = "TSY" if aprobado else "TSN"
    transaccion.authorization_code = f"{secrets.randbelow(10**6):06d}" if aprobado else "000000"
    transaccion.authorized_at = utcnow()
    db.commit()
    return _con_parametros(transaccion.return_url, {"token_ws": transaccion.token})


def anular(db: Session, token: str) -> str:
    """
    «Anular compra y volver al comercio». Devuelve la URL de retorno.

    Vuelve con `TBK_TOKEN` y no con `token_ws`, que es como distingue Webpay una
    compra anulada de una que se intentó pagar.
    """
    transaccion = _buscar(db, token)
    if transaccion.status == INICIADA and transaccion.aborted_at is None:
        transaccion.aborted_at = utcnow()
        db.commit()
    return _con_parametros(transaccion.return_url, {
        "TBK_TOKEN": transaccion.token,
        "TBK_ORDEN_COMPRA": transaccion.buy_order,
        "TBK_ID_SESION": transaccion.session_id,
    })


def retorno_por_tiempo(db: Session, token: str) -> str:
    """
    Se acabó el tiempo en el formulario. Devuelve la URL de retorno.

    Vuelve **sin token**, solo con la orden y la sesión: es la forma en que Webpay
    avisa de que la compra expiró en su pantalla.
    """
    transaccion = _buscar(db, token)
    # Y ya no se puede pagar: si no, la misma compra seguiría abierta en otra
    # pestaña después de que el comercio la dio por vencida.
    if transaccion.status == INICIADA and transaccion.aborted_at is None:
        transaccion.aborted_at = utcnow()
        db.commit()
    return _con_parametros(transaccion.return_url, {
        "TBK_ORDEN_COMPRA": transaccion.buy_order,
        "TBK_ID_SESION": transaccion.session_id,
    })
