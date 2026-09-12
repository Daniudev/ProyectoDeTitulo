"""
Modelo de Usuario para Eventus-NG v2.0
Basado en el CustomUser del sistema legacy
"""
from sqlalchemy import Column, Integer, String, Boolean, Text, DateTime
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.core.database import Base

class User(Base):
    """
    Modelo de Usuario con campos extendidos
    Equivalente al CustomUser del sistema legacy
    """
    __tablename__ = "users"

    # Campos básicos
    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(150), unique=True, index=True, nullable=False)
    email = Column(String(254), unique=True, index=True, nullable=False)
    first_name = Column(String(50), nullable=False)
    last_name = Column(String(50), nullable=False)
    
    # Campos de autenticación
    hashed_password = Column(String(128), nullable=False)
    is_active = Column(Boolean, default=True)
    email_verified = Column(Boolean, default=False)
    terms_accepted = Column(Boolean, default=False)
    
    # Campos adicionales
    phone = Column(String(15), nullable=True)
    rut = Column(String(12), nullable=True, unique=True)
    
    # Campos de organizador
    is_organizer = Column(Boolean, default=False)
    organization_name = Column(String(100), nullable=True)
    organization_type = Column(String(50), nullable=True)
    organization_description = Column(Text, nullable=True)
    organization_website = Column(String(200), nullable=True)
    documents_verified = Column(Boolean, default=False)

    # El rechazo de una solicitud de organizador.
    #
    # ------------------------------------------------------------------------
    # Por qué hacen falta, y por qué NO hace falta un sistema de notificaciones
    # ------------------------------------------------------------------------
    # Hasta ahora el servidor sabía acreditar y revocar, y no registrar un
    # rechazo. La consecuencia: un administrador que dijera «no» solo podía
    # quitar la fila de su cola, y la persona rechazada se quedaba esperando para
    # siempre sin enterarse.
    #
    # La idea de Daniel del 11 de septiembre de 2026 es lo que hace que esto
    # quepa sin construir notificaciones: **la tarjeta que ya dice «Solicitud en
    # revisión» en el menú es el canal**. Con estos dos campos esa misma tarjeta
    # pasa a decir «Solicitud rechazada» y el motivo. Un buzón para un solo
    # mensaje no necesita ser un buzón.
    #
    # `is_organizer` se queda en `True` al rechazar, a propósito: si se apagara,
    # el menú volvería a ofrecer «¿Quieres organizar?» y el motivo desaparecería
    # justo cuando hace falta leerlo. Lo que dice que no está acreditada sigue
    # siendo `documents_verified`.
    acreditacion_rechazada_at = Column(DateTime(timezone=True), nullable=True)
    acreditacion_motivo_rechazo = Column(String(500), nullable=True)
    
    # Cuándo cambió la contraseña por última vez.
    #
    # Se compara contra el `iat` del token: cualquiera emitido antes de este
    # instante se rechaza. Es lo que hace que cambiar la contraseña cierre de
    # verdad las sesiones abiertas en otros dispositivos.
    password_changed_at = Column(DateTime(timezone=True), nullable=True)

    # Plan comercial de la cuenta. Ver `app/core/planes.py` para el catálogo.
    #
    # Es de la cuenta y no del evento a propósito: el destacado de un evento
    # concreto se compra suelto y vive en `Event.destacado`. Un organizador
    # gratuito puede pagar un evento sin suscribirse a nada.
    plan = Column(String(20), nullable=False, default="gratis", index=True)
    # Hasta cuándo vale la suscripción. NULL en el gratuito, que no expira.
    plan_hasta = Column(DateTime(timezone=True), nullable=True)

    # Admin
    is_admin = Column(Boolean, default=False)

    # Timestamps
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    def __repr__(self):
        return f"<User(id={self.id}, username='{self.username}', email='{self.email}')>"
    
    @property
    def full_name(self):
        """Nombre completo del usuario"""
        return f"{self.first_name} {self.last_name}"
    
    # Relaciones
    support_tickets = relationship("SupportTicket", back_populates="user")