"""
Las rutas del simulador: la API de Transbank y la pantalla de pago.

La API vive en el **mismo camino** que la de Webpay Plus
(`/rswebpaytransaction/api/webpay/v1.2/transactions`), debajo de
`/webpay-simulado`, y pide las mismas cabeceras de comercio. Así un cliente
escrito contra la documentación de Transbank funciona aquí sin cambios, y al
revés: el de Eventus (`app/core/webpay.py`) se apunta a Transbank cambiando la
dirección base.
"""
from typing import Optional

from fastapi import APIRouter, Depends, Form, Header, Query, Request
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.simulador_webpay import paginas, servicio
from app.simulador_webpay.servicio import ErrorWebpay

router = APIRouter(prefix=paginas.PREFIJO, tags=["simulador webpay"], include_in_schema=True)

RUTA_API = "/rswebpaytransaction/api/webpay/v1.2/transactions"


def url_de_pago(request: Request) -> str:
    """Dónde está la pantalla de pago, vista desde el navegador."""
    return f"{str(request.base_url).rstrip('/')}{paginas.PREFIJO}/pagar"


# ------------------------------------------------------------------------------
# La API, con las cabeceras de comercio de Transbank
# ------------------------------------------------------------------------------

class NuevaTransaccion(BaseModel):
    buy_order: str = Field(..., max_length=26)
    session_id: str = Field(..., max_length=61)
    amount: int = Field(..., gt=0)
    return_url: str = Field(..., max_length=500)


def _comercio(
    tbk_api_key_id: Optional[str] = Header(None, alias="Tbk-Api-Key-Id"),
    tbk_api_key_secret: Optional[str] = Header(None, alias="Tbk-Api-Key-Secret"),
):
    """Las mismas dos cabeceras que exige Transbank, contra las de integración."""
    if (
        tbk_api_key_id != settings.WEBPAY_CODIGO_COMERCIO
        or tbk_api_key_secret != settings.WEBPAY_API_KEY
    ):
        return JSONResponse(
            status_code=401,
            content={"error_message": "Not Authorized: código de comercio o llave inválidos"},
        )
    return None


def _negativa(error: ErrorWebpay) -> JSONResponse:
    # `tipo` no está en la API de Transbank: es un dato extra del simulador que
    # el cliente usa si llega y no echa de menos si no.
    return JSONResponse(status_code=422, content={"error_message": error.mensaje, "tipo": error.tipo})


@router.post(RUTA_API)
def api_crear(
    cuerpo: NuevaTransaccion,
    request: Request,
    negativa=Depends(_comercio),
    db: Session = Depends(get_db),
):
    if negativa:
        return negativa
    try:
        return servicio.crear(
            db, cuerpo.buy_order, cuerpo.session_id, cuerpo.amount, cuerpo.return_url,
            url_de_pago(request),
        )
    except ErrorWebpay as error:
        return _negativa(error)


@router.put(RUTA_API + "/{token}")
def api_confirmar(token: str, negativa=Depends(_comercio), db: Session = Depends(get_db)):
    if negativa:
        return negativa
    try:
        return servicio.confirmar(db, token)
    except ErrorWebpay as error:
        return _negativa(error)


@router.get(RUTA_API + "/{token}")
def api_estado(token: str, negativa=Depends(_comercio), db: Session = Depends(get_db)):
    if negativa:
        return negativa
    try:
        return servicio.estado(db, token)
    except ErrorWebpay as error:
        return _negativa(error)


# ------------------------------------------------------------------------------
# La pantalla de pago
# ------------------------------------------------------------------------------

def _no_disponible(db: Session, token: str, error: ErrorWebpay) -> HTMLResponse:
    """Explicarlo, y ofrecer volver por el camino que corresponde."""
    volver = None
    try:
        if error.tipo == "vencida":
            volver = servicio.retorno_por_tiempo(db, token)
        elif error.tipo == "anulada":
            volver = servicio.anular(db, token)
    except ErrorWebpay:
        pass
    return HTMLResponse(paginas.pantalla_no_disponible(error.mensaje, volver), status_code=200)


@router.post("/pagar", response_class=HTMLResponse)
def pagar(token_ws: str = Form(...), db: Session = Depends(get_db)):
    """Adonde llega el usuario desde el comercio, con `token_ws` en un formulario."""
    try:
        return HTMLResponse(paginas.pantalla_tarjeta(servicio.para_pagar(db, token_ws)))
    except ErrorWebpay as error:
        return _no_disponible(db, token_ws, error)


@router.get("/pagar", response_class=HTMLResponse)
def pagar_por_get(token_ws: str = Query(...), db: Session = Depends(get_db)):
    """Lo mismo, si se recarga la página o se llega con el token en la dirección."""
    return pagar(token_ws, db)


@router.post("/pagar/tarjeta", response_class=HTMLResponse)
def pagar_tarjeta(
    token_ws: str = Form(...),
    numero: str = Form(""),
    vencimiento: str = Form(""),
    cvv: str = Form(""),
    cuotas: int = Form(1),
    db: Session = Depends(get_db),
):
    try:
        tarjeta = servicio.registrar_tarjeta(db, token_ws, numero, vencimiento, cvv, cuotas)
    except ErrorWebpay as error:
        if error.tipo != "tarjeta":
            return _no_disponible(db, token_ws, error)
        transaccion = servicio.para_pagar(db, token_ws)
        return HTMLResponse(paginas.pantalla_tarjeta(transaccion, error.mensaje, numero))
    transaccion = servicio.para_pagar(db, token_ws)
    return HTMLResponse(paginas.pantalla_banco(transaccion, tarjeta))


@router.post("/pagar/banco")
def pagar_banco(
    token_ws: str = Form(...),
    rut: str = Form(""),
    clave: str = Form(""),
    accion: str = Form("aceptar"),
    db: Session = Depends(get_db),
):
    try:
        destino = servicio.autenticar_en_el_banco(db, token_ws, rut, clave, accion == "aceptar")
    except ErrorWebpay as error:
        if error.tipo != "banco":
            return _no_disponible(db, token_ws, error)
        transaccion = servicio.para_pagar(db, token_ws)
        tarjeta = next(
            t for numero, t in servicio.TARJETAS.items()
            if numero.endswith(transaccion.card_number or "-")
        )
        return HTMLResponse(paginas.pantalla_banco(transaccion, tarjeta, error.mensaje))
    # 303: el navegador vuelve al comercio con un GET, que es lo que una app de
    # una sola página puede recibir.
    return RedirectResponse(destino, status_code=303)


@router.post("/pagar/anular")
def pagar_anular(token_ws: str = Form(...), db: Session = Depends(get_db)):
    try:
        return RedirectResponse(servicio.anular(db, token_ws), status_code=303)
    except ErrorWebpay as error:
        return HTMLResponse(paginas.pantalla_no_disponible(error.mensaje))


@router.get("/pagar/expirar")
def pagar_expirar(token_ws: str = Query(...), db: Session = Depends(get_db)):
    """Lo llama la cuenta atrás de la pantalla al llegar a cero."""
    try:
        return RedirectResponse(servicio.retorno_por_tiempo(db, token_ws), status_code=303)
    except ErrorWebpay as error:
        return HTMLResponse(paginas.pantalla_no_disponible(error.mensaje))
