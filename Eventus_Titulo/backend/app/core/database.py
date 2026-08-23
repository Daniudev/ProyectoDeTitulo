"""
Configuración de la base de datos SQLAlchemy.

La URL viene de la configuración (variable DATABASE_URL), no escrita aquí:
así el mismo código sirve para SQLite en desarrollo y PostgreSQL en Docker/Azure.
"""
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

from app.core.config import settings

# Argumentos propios de SQLite (PostgreSQL no los acepta)
connect_args = {"check_same_thread": False} if settings.is_sqlite else {}

# Con SQLite hay que asegurar que exista la carpeta del archivo antes de conectar
if settings.is_sqlite:
    db_path = settings.DATABASE_URL.split("sqlite:///", 1)[-1]
    Path(db_path).expanduser().resolve().parent.mkdir(parents=True, exist_ok=True)

engine = create_engine(settings.DATABASE_URL, connect_args=connect_args)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

# Base para los modelos
Base = declarative_base()


def get_db():
    """
    Dependency de FastAPI: entrega una sesión y la cierra al terminar.
    """
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
