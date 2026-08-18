"""
Configuración de la base de datos SQLAlchemy
"""
from sqlalchemy import create_engine
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker
import os
from pathlib import Path

# Crear la carpeta de base de datos si no existe
db_dir = Path("database")
db_dir.mkdir(exist_ok=True)

# URL de la base de datos (SQLite para desarrollo)
SQLALCHEMY_DATABASE_URL = "sqlite:///./database/eventus.db"

# Crear el engine de la base de datos
engine = create_engine(
    SQLALCHEMY_DATABASE_URL, 
    connect_args={"check_same_thread": False}  # Solo para SQLite
)

# Crear la sesión de la base de datos
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

# Base para los modelos
Base = declarative_base()

# Función para obtener la sesión de la base de datos
def get_db():
    """
    Dependency para obtener la sesión de la base de datos
    """
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()