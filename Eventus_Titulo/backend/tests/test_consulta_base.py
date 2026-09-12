"""
Lo que sembró el generador no sale por la API.

`_consulta_base` es el único sitio donde se decide qué evento es visible, y
tiene tres filtros: dado de baja, sin publicar, y **sembrado por el generador
del recomendador**. El tercero es nuevo y es el que se comprueba aquí.

Por qué merece un test: el fallo que evita no da ningún error. Un evento
sintético que se cuela sale en el mapa como cualquier otro —con su nombre, su
lugar y su fecha— y alguien podría ir. La única forma de notarlo sería que
alguien reconociera el nombre, que es tarde.

La base es un SQLite en memoria, no la de desarrollo: un test que dependa de los
datos que haya sembrados hoy pasa o falla según el día.
"""
from datetime import timedelta

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.database import Base
from app.core.time import utcnow

# Se importan **todos** los modelos, no solo los tres que se usan. SQLAlchemy
# resuelve las relaciones por nombre al construir el primer mapper, así que sin
# esto `User.tickets` no encuentra `SupportTicket` y el error habla de un mapper
# y no de un import que falta. Es lo mismo que hace `main.py` al arrancar.
from app.models import (  # noqa: F401
    attendance, category, comment, event, event_document, event_image, like,
    review, saved_event, support_ticket, user,
)
from app.models.category import Category
from app.models.event import PUBLICADO, Event
from app.models.user import User
from app.services.event_service import EventService


@pytest.fixture()
def db():
    motor = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(bind=motor)
    sesion = sessionmaker(bind=motor)()
    try:
        yield sesion
    finally:
        sesion.close()


@pytest.fixture()
def con_dos_eventos(db):
    """Un evento real y uno sembrado, iguales en todo lo demás."""
    categoria = Category(name="Gastronomía", description="")
    organizador = User(
        username="org", email="org@eventus.cl", first_name="Org", last_name="Uno",
        hashed_password="x", is_organizer=True, plan="gratis",
    )
    db.add_all([categoria, organizador])
    db.commit()

    comun = dict(
        description="da igual", date=utcnow() + timedelta(days=10),
        location="Plaza de Maipú, Maipú", latitude=-33.5107, longitude=-70.7580,
        category_id=categoria.id, organizer_id=organizador.id,
        estado=PUBLICADO, destacado=False,
    )
    db.add_all([
        Event(name="Uno de verdad", es_sintetico=False, **comun),
        Event(name="Uno del generador", es_sintetico=True, **comun),
    ])
    db.commit()
    return db


def test_el_sembrado_no_sale_y_el_real_si(con_dos_eventos):
    visibles = EventService._consulta_base(con_dos_eventos).all()
    assert [e.name for e in visibles] == ["Uno de verdad"]


def test_el_pipeline_puede_pedirlos_a_proposito(con_dos_eventos):
    """
    El único que los quiere es el recomendador, y tiene que decirlo.

    Es la misma forma que los otros dos filtros: incómodo de escribir a
    propósito, para que activarlo sea una decisión y no un descuido.
    """
    todos = EventService._consulta_base(con_dos_eventos, incluir_sinteticos=True).all()
    assert sorted(e.name for e in todos) == ["Uno de verdad", "Uno del generador"]


def test_por_defecto_un_evento_nuevo_no_es_sintetico(con_dos_eventos):
    """
    La columna es `NOT NULL` con valor por defecto, así que crear un evento por
    el camino normal —sin mencionarla— lo deja como real. Si algún día el valor
    por defecto cambiara, todo lo que se cree desaparecería de la API sin un
    solo error.
    """
    categoria = con_dos_eventos.query(Category).first()
    organizador = con_dos_eventos.query(User).first()
    evento = Event(
        name="Recién creado", description="", date=utcnow() + timedelta(days=3),
        location="Plaza Ñuñoa, Ñuñoa", latitude=-33.456, longitude=-70.5966,
        category_id=categoria.id, organizer_id=organizador.id,
        estado=PUBLICADO, destacado=False,
    )
    con_dos_eventos.add(evento)
    con_dos_eventos.commit()
    assert evento.es_sintetico is False
    assert "Recién creado" in [e.name for e in EventService._consulta_base(con_dos_eventos).all()]
