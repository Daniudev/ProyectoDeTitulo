"""
Los pagos: iniciar una compra, volver de Webpay y ver lo pagado.

El flujo entero, visto desde la app:

    1. POST /api/pagos/promocion/{id}   (o /evento-adicional, o /plan)
         → {token, url}: la app manda al navegador a `url` con `token_ws`
    2. La persona paga en Webpay (el simulador) y vuelve a la app con
       `?token_ws=…`, o con `?TBK_TOKEN=…` si anuló, o solo con
       `?TBK_ORDEN_COMPRA=…` si se le acabó el tiempo
    3. POST /api/pagos/confirmar        con `token_ws` → el comprobante
       POST /api/pagos/abandonar        con lo que haya vuelto → también
"""
from typing import Optional

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.user import User
from app.routes.users import get_current_user, require_admin, require_organizador_acreditado
from app.services.pago_service import PagoService
from app.simulador_webpay.rutas import url_de_pago

router = APIRouter(prefix="/api/pagos", tags=["pagos"])


class IniciarPago(BaseModel):
    # Adónde vuelve la persona desde Webpay. La pone la app, que es la que sabe
    # dónde está publicada, y el servidor comprueba que sea de Eventus.
    url_retorno: str = Field(..., max_length=500)


class IniciarPlan(IniciarPago):
    plan: str


class ConfirmarPago(BaseModel):
    token_ws: str = Field(..., max_length=64)


class AbandonarPago(BaseModel):
    # `TBK_TOKEN` si anuló en el formulario; si se le acabó el tiempo solo
    # vuelve la orden de compra.
    token: Optional[str] = Field(None, max_length=64)
    orden_compra: Optional[str] = Field(None, max_length=26)


def _origen(request: Request) -> str:
    return str(request.base_url).rstrip("/")


@router.post("/promocion/{event_id}")
def pagar_promocion(
    event_id: int,
    cuerpo: IniciarPago,
    request: Request,
    usuario: User = Depends(require_organizador_acreditado),
    db: Session = Depends(get_db),
):
    """Pagar la promoción de un evento propio publicado. Ver `EventService.promocionar`."""
    retorno = PagoService.validar_retorno(cuerpo.url_retorno, _origen(request))
    return PagoService.iniciar_promocion(db, usuario, event_id, retorno, url_de_pago(request))


@router.post("/evento-adicional")
def pagar_evento_adicional(
    cuerpo: IniciarPago,
    request: Request,
    usuario: User = Depends(require_organizador_acreditado),
    db: Session = Depends(get_db),
):
    """Pagar un evento más que el cupo del plan gratuito. Queda como crédito."""
    retorno = PagoService.validar_retorno(cuerpo.url_retorno, _origen(request))
    return PagoService.iniciar_evento_adicional(db, usuario, retorno, url_de_pago(request))


@router.post("/plan")
def pagar_plan(
    cuerpo: IniciarPlan,
    request: Request,
    usuario: User = Depends(require_organizador_acreditado),
    db: Session = Depends(get_db),
):
    """Pagar un mes del plan Productora."""
    retorno = PagoService.validar_retorno(cuerpo.url_retorno, _origen(request))
    return PagoService.iniciar_plan(db, usuario, cuerpo.plan, retorno, url_de_pago(request))


@router.post("/confirmar")
def confirmar_pago(
    cuerpo: ConfirmarPago,
    request: Request,
    usuario: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """La vuelta de Webpay con `token_ws`. Idempotente: recargar no cobra dos veces."""
    return PagoService.confirmar(db, usuario, cuerpo.token_ws, url_de_pago(request))


@router.post("/abandonar")
def abandonar_pago(
    cuerpo: AbandonarPago,
    usuario: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """La vuelta sin pagar: anulada o vencida. Queda registrada."""
    return PagoService.abandonar(db, usuario, token=cuerpo.token, orden=cuerpo.orden_compra)


@router.get("/cupo")
def mi_cupo(usuario: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Cuántos eventos puede publicar ahora y si tiene un evento adicional pagado."""
    return PagoService.cupo(db, usuario)


@router.get("/mios")
def mis_pagos(usuario: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Sus órdenes, también las rechazadas, anuladas y vencidas."""
    return PagoService.de_usuario(db, usuario)


@router.get("/")
def todos_los_pagos(_: User = Depends(require_admin), db: Session = Depends(get_db)):
    """Todas las órdenes, para el panel del equipo."""
    return PagoService.todos(db)
