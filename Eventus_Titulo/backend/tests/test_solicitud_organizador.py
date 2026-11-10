"""
Quién puede pedir ser organizador, y quién puede volver a pedirlo.

El caso que motivó esto: un rechazo deja `is_organizer` encendido, y la ruta
respondía «Ya eres organizador» a cualquier organizador. O sea que «Corregir y
volver a enviarla» —lo que el menú le ofrece a quien fue rechazado— no podía
funcionar nunca, y nada lo decía: el formulario mostraba un error y ya.
"""
import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.database import Base
from app.core.time import utcnow
from app.models import (  # noqa: F401
    attendance, category, comment, event, event_document, event_image, like,
    pago, review, saved_event, support_ticket, user,
)
from app.models.user import User
from app.schemas.user import BecomeOrganizer
from app.services.user_service import UserService
from app.simulador_webpay import modelo as modelo_webpay  # noqa: F401

SOLICITUD = BecomeOrganizer(
    organization_name="Colectivo de Prueba",
    organization_type="colectivo",
    organization_description="Organizamos tocatas y ferias en el barrio desde 2019.",
    organization_website="colectivo.cl",
    rut="12.345.678-5",
    phone="+56912345678",
)


@pytest.fixture()
def db():
    motor = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(bind=motor)
    sesion = sessionmaker(bind=motor)()
    try:
        yield sesion
    finally:
        sesion.close()


def _persona(db, **campos):
    persona = User(
        username="persona", email="persona@eventus.cl", first_name="Per", last_name="Sona",
        hashed_password="x", **campos,
    )
    db.add(persona)
    db.commit()
    return persona


def test_un_asistente_pide_ser_organizador(db):
    persona = _persona(db)
    hecho = UserService.become_organizer(db, persona.id, SOLICITUD)
    assert hecho.is_organizer is True and hecho.documents_verified is False
    assert hecho.rut == "12.345.678-5" and hecho.phone == "+56912345678"


def test_quien_fue_rechazado_puede_volver_a_pedirlo(db):
    persona = _persona(
        db, is_organizer=True, documents_verified=False,
        acreditacion_rechazada_at=utcnow(), acreditacion_motivo_rechazo="Falta la web.",
    )
    hecho = UserService.become_organizer(db, persona.id, SOLICITUD)
    # Vuelve a la cola: sin rechazo, y con lo que corrigió.
    assert hecho.acreditacion_rechazada_at is None
    assert hecho.acreditacion_motivo_rechazo is None
    assert hecho.organization_website == "colectivo.cl"


@pytest.mark.parametrize("campos, dice", [
    ({"is_organizer": True, "documents_verified": False}, "ya está en revisión"),
    ({"is_organizer": True, "documents_verified": True}, "Ya eres organizador acreditado"),
])
def test_no_se_pide_dos_veces(db, campos, dice):
    persona = _persona(db, **campos)
    with pytest.raises(HTTPException) as error:
        UserService.become_organizer(db, persona.id, SOLICITUD)
    assert error.value.status_code == 400 and dice in error.value.detail
