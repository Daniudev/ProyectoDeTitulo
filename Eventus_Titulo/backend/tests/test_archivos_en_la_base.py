"""
Los archivos sobreviven a perder el disco cuando `ARCHIVOS_EN_LA_BASE` está puesta.

Es lo que pasa en Azure Container Apps Express cada vez que la app escala a cero:
`uploads/` vuelve vacía y la base no.
"""
import shutil

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core import almacen
from app.core.database import Base
from app.models import archivo  # noqa: F401
from app.models.archivo import Archivo


@pytest.fixture()
def entorno(tmp_path, monkeypatch):
    motor = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=motor, tables=[Archivo.__table__])
    sesiones = sessionmaker(bind=motor)
    monkeypatch.setattr(almacen, "_sesion", sesiones)
    monkeypatch.setattr(almacen, "RAIZ", tmp_path)
    monkeypatch.setenv("ARCHIVOS_EN_LA_BASE", "1")
    return tmp_path, sesiones


def test_un_archivo_guardado_vuelve_despues_de_perder_el_disco(entorno):
    raiz, _ = entorno
    nombre, url = almacen.guardar(b"%PDF-1.4 permiso", ".pdf", almacen.DOCUMENTOS)

    shutil.rmtree(raiz / "uploads")          # escaló a cero: el disco vuelve vacío
    assert almacen.restaurar() == 1

    assert (raiz / "uploads" / "documentos" / nombre).read_bytes() == b"%PDF-1.4 permiso"
    assert url == f"/uploads/documentos/{nombre}"


def test_restaurar_no_pisa_lo_que_ya_esta(entorno):
    almacen.guardar(b"\xff\xd8\xff foto", ".jpg")
    assert almacen.restaurar() == 0


def test_borrar_quita_tambien_la_copia(entorno):
    raiz, sesiones = entorno
    nombre, _ = almacen.guardar(b"\xff\xd8\xff foto", ".jpg")
    almacen.borrar(nombre)

    assert sesiones().query(Archivo).count() == 0
    shutil.rmtree(raiz / "uploads", ignore_errors=True)
    assert almacen.restaurar() == 0


def test_sin_la_variable_no_toca_la_base(entorno, monkeypatch):
    _, sesiones = entorno
    monkeypatch.delenv("ARCHIVOS_EN_LA_BASE")
    almacen.guardar(b"\xff\xd8\xff foto", ".jpg")
    assert sesiones().query(Archivo).count() == 0
