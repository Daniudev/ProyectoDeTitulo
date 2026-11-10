"""
Las órdenes de compra de Eventus: qué se compró, por cuánto y cómo terminó.

------------------------------------------------------------------------
El lado del comercio
------------------------------------------------------------------------
Esto es lo que guarda **Eventus** de cada pago, y no lo que guarda Webpay (eso
vive en `app/simulador_webpay/`). La diferencia se ve en lo que falta: aquí no
hay número de tarjeta ni nada con qué cobrar otra vez. Solo los cuatro últimos
dígitos y el código de autorización, que es lo que lleva un comprobante.

------------------------------------------------------------------------
Toda orden queda, también las que no terminaron
------------------------------------------------------------------------
Un pago rechazado, uno anulado y uno que venció **no se borran**: quedan con su
estado y su motivo. Es lo que separa un flujo de pago de una maqueta, y es lo
que se le contesta a quien pregunta «¿me cobraron?».

------------------------------------------------------------------------
Qué se puede comprar
------------------------------------------------------------------------
    por_evento   La promoción de un evento suelto (`event_id` dice cuál) o, si
                 `event_id` está vacío, un evento **adicional** al cupo del plan
                 gratuito que todavía no existe. Ese crédito se gasta al crear
                 el evento, y `usado_at` dice cuándo.
    productora   Un mes del plan Productora.
"""
from sqlalchemy import Column, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.core.database import Base
from app.core.planes import POR_EVENTO, PRODUCTORA  # noqa: F401  (los conceptos)

INICIADO = "iniciado"     # creada en Webpay, esperando que la persona pague
APROBADO = "aprobado"     # confirmada y entregada
RECHAZADO = "rechazado"   # el banco dijo que no
ANULADO = "anulado"       # la persona anuló en la pantalla de Webpay
VENCIDO = "vencido"       # se acabó el tiempo para pagar o para confirmar

ESTADOS = (INICIADO, APROBADO, RECHAZADO, ANULADO, VENCIDO)


class Pago(Base):
    __tablename__ = "pagos"

    id = Column(Integer, primary_key=True, index=True)

    # La orden de compra y la sesión, como las pide Webpay: hasta 26 y 61
    # caracteres. La orden es la que sale en el comprobante.
    orden_compra = Column(String(26), unique=True, index=True, nullable=False)
    sesion = Column(String(61), nullable=False)
    token = Column(String(64), unique=True, index=True, nullable=True)

    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    concepto = Column(String(20), nullable=False)
    event_id = Column(Integer, ForeignKey("events.id"), nullable=True, index=True)
    monto = Column(Integer, nullable=False)

    estado = Column(String(20), nullable=False, default=INICIADO, index=True)
    motivo = Column(String(300), nullable=True)

    # Del comprobante.
    tarjeta = Column(String(4), nullable=True)
    codigo_autorizacion = Column(String(6), nullable=True)
    tipo_pago = Column(String(2), nullable=True)
    cuotas = Column(Integer, nullable=False, default=0)

    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    resuelto_at = Column(DateTime(timezone=True), nullable=True)
    usado_at = Column(DateTime(timezone=True), nullable=True)

    usuario = relationship("User")
    evento = relationship("Event")
