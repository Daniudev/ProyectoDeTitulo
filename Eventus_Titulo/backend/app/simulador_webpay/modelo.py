"""
Las transacciones del simulador, del lado de «Transbank».

Los nombres de las columnas siguen los campos de la API de Webpay Plus
(`buy_order`, `session_id`, `response_code`…) y no el español del resto del
proyecto, y es a propósito: esta tabla imita lo que guarda Transbank, y con los
mismos nombres se lee al lado de su documentación sin traducir nada.
"""
from sqlalchemy import Boolean, Column, DateTime, Integer, String
from sqlalchemy.sql import func

from app.core.database import Base

# Los estados que usa Webpay Plus y que aquí hacen falta. `AUTHORIZED` y `FAILED`
# son los de su API; `REVERSED` es lo que hace Transbank con un pago autorizado
# que el comercio no confirmó a tiempo.
INICIADA = "INITIALIZED"
AUTORIZADA = "AUTHORIZED"
FALLIDA = "FAILED"
REVERSADA = "REVERSED"


class TransaccionWebpay(Base):
    __tablename__ = "webpay_simulado"

    id = Column(Integer, primary_key=True, index=True)
    token = Column(String(64), unique=True, index=True, nullable=False)

    # Lo que manda el comercio al crearla.
    buy_order = Column(String(26), nullable=False)
    session_id = Column(String(61), nullable=False)
    amount = Column(Integer, nullable=False)
    return_url = Column(String(500), nullable=False)

    status = Column(String(20), nullable=False, default=INICIADA)

    # Lo que deja el paso de la tarjeta, antes de la autenticación del banco.
    # `tarjeta_aprueba` es la respuesta que dará el «banco» según la tarjeta de
    # prueba elegida: unas aprueban y otras rechazan, como en Transbank.
    card_number = Column(String(4), nullable=True)          # solo los 4 últimos
    payment_type_code = Column(String(2), nullable=True)
    installments_number = Column(Integer, nullable=False, default=0)
    tarjeta_aprueba = Column(Boolean, nullable=True)

    # El resultado, que es lo que devuelve la confirmación.
    vci = Column(String(5), nullable=True)
    response_code = Column(Integer, nullable=True)
    authorization_code = Column(String(6), nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    authorized_at = Column(DateTime(timezone=True), nullable=True)
    committed_at = Column(DateTime(timezone=True), nullable=True)
    aborted_at = Column(DateTime(timezone=True), nullable=True)
