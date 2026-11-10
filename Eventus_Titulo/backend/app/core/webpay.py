"""
Cómo habla Eventus con Webpay Plus: el contrato, y nada más.

------------------------------------------------------------------------
Tres operaciones, las de Transbank
------------------------------------------------------------------------
    crear(orden, sesión, monto, url de retorno)  → {token, url}
    confirmar(token)                              → el resultado del pago
    estado(token)                                 → lo mismo, sin cambiar nada

Son las tres de la API REST de Webpay Plus, con sus mismos datos de entrada y de
salida. El servicio de pagos (`pago_service.py`) solo conoce esto: no sabe si del
otro lado hay un simulador o un banco.

------------------------------------------------------------------------
Dos formas de llegar, una sola forma de hablar
------------------------------------------------------------------------
`WebpaySimulado` llama al simulador dentro del mismo proceso: sin red y sin
nada que configurar, que es lo que hace falta en desarrollo, en los tests y en
la defensa. `WebpayHttp` habla por HTTP con quien esté en `WEBPAY_URL_BASE`: el
simulador publicado en `/webpay-simulado`, o el ambiente de integración de
Transbank. Elegir una u otra es configuración.

Por eso se puede decir, y es verdad, que **pasar a Transbank es cambiar una
dirección y unas credenciales**: el cliente HTTP ya existe y se prueba contra el
simulador por su API, con las mismas cabeceras de comercio que pide Transbank.
"""
from typing import Optional, Protocol

import httpx
from sqlalchemy.orm import Session

from app.core.config import settings
from app.simulador_webpay import servicio as simulador

RUTA = "/rswebpaytransaction/api/webpay/v1.2/transactions"


class ErrorDeWebpay(Exception):
    """
    Webpay dijo que no, o no se le pudo preguntar.

    `tipo` resume qué pasó cuando la respuesta lo dice (`vencida`, `anulada`,
    `sin_pagar`, `confirmada`, `desconocida`), y `red` cuando ni siquiera hubo
    respuesta. El comercio decide con eso, no leyendo el texto.
    """

    def __init__(self, mensaje: str, tipo: str = "desconocida"):
        super().__init__(mensaje)
        self.mensaje = mensaje
        self.tipo = tipo


class Webpay(Protocol):
    def crear(self, buy_order: str, session_id: str, amount: int, return_url: str) -> dict: ...
    def confirmar(self, token: str) -> dict: ...
    def estado(self, token: str) -> dict: ...


class WebpaySimulado:
    """El simulador, en el mismo proceso y con la misma base de datos."""

    def __init__(self, db: Session, url_de_pago: str):
        self.db = db
        self.url_de_pago = url_de_pago

    def _llamar(self, funcion, *argumentos):
        try:
            return funcion(self.db, *argumentos)
        except simulador.ErrorWebpay as error:
            raise ErrorDeWebpay(error.mensaje, error.tipo) from None

    def crear(self, buy_order, session_id, amount, return_url):
        return self._llamar(simulador.crear, buy_order, session_id, amount, return_url, self.url_de_pago)

    def confirmar(self, token):
        return self._llamar(simulador.confirmar, token)

    def estado(self, token):
        return self._llamar(simulador.estado, token)


class WebpayHttp:
    """Webpay Plus por HTTP: el simulador publicado, o Transbank."""

    def __init__(
        self,
        url_base: str,
        codigo_comercio: str,
        api_key: str,
        cliente: Optional[httpx.Client] = None,
    ):
        self.url = url_base.rstrip("/") + RUTA
        self.cabeceras = {
            "Tbk-Api-Key-Id": codigo_comercio,
            "Tbk-Api-Key-Secret": api_key,
            "Content-Type": "application/json",
        }
        self.cliente = cliente or httpx.Client(timeout=15)

    def _pedir(self, metodo: str, url: str, cuerpo: Optional[dict] = None) -> dict:
        try:
            respuesta = self.cliente.request(metodo, url, headers=self.cabeceras, json=cuerpo)
        except httpx.HTTPError as error:
            raise ErrorDeWebpay(f"No se pudo hablar con Webpay: {error}", "red") from None
        if respuesta.status_code >= 400:
            try:
                datos = respuesta.json()
            except ValueError:
                datos = {}
            raise ErrorDeWebpay(
                datos.get("error_message") or f"Webpay respondió {respuesta.status_code}.",
                datos.get("tipo", "desconocida"),
            )
        return respuesta.json()

    def crear(self, buy_order, session_id, amount, return_url):
        return self._pedir("POST", self.url, {
            "buy_order": buy_order,
            "session_id": session_id,
            "amount": amount,
            "return_url": return_url,
        })

    def confirmar(self, token):
        return self._pedir("PUT", f"{self.url}/{token}")

    def estado(self, token):
        return self._pedir("GET", f"{self.url}/{token}")


def cliente_webpay(db: Session, url_de_pago: str) -> Webpay:
    """El cliente que toca según la configuración. Ver `WEBPAY_URL_BASE`."""
    if settings.WEBPAY_URL_BASE:
        return WebpayHttp(
            settings.WEBPAY_URL_BASE, settings.WEBPAY_CODIGO_COMERCIO, settings.WEBPAY_API_KEY,
        )
    return WebpaySimulado(db, url_de_pago)
