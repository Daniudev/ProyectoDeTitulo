"""
Configuración de la base de datos SQLAlchemy.

La URL viene de la configuración (variable DATABASE_URL), no escrita aquí:
así el mismo código sirve para SQLite en desarrollo y PostgreSQL en Docker/Azure.

Desde la semana 6 el motor de verdad es PostgreSQL. SQLite se queda como la
alternativa de arrancar sin Docker, y por eso este archivo se ocupa de que las
dos se comporten igual en lo que las diferencia (ver el `PRAGMA` de abajo).
"""
from pathlib import Path

from sqlalchemy import create_engine, event
from sqlalchemy.orm import declarative_base, sessionmaker

from app.core.config import settings

# Argumentos propios de SQLite (PostgreSQL no los acepta)
connect_args = {"check_same_thread": False} if settings.is_sqlite else {}

# Con SQLite hay que asegurar que exista la carpeta del archivo antes de conectar
if settings.is_sqlite:
    db_path = settings.DATABASE_URL.split("sqlite:///", 1)[-1]
    Path(db_path).expanduser().resolve().parent.mkdir(parents=True, exist_ok=True)

# `echo=SQL_ECHO` imprime cada consulta que sale hacia el motor. Apagado por
# defecto: sirve para averiguar de dónde salen 400 consultas en una pantalla, y
# dejarlo puesto en un servidor llena el log con los valores de cada una.
engine = create_engine(
    settings.DATABASE_URL,
    connect_args=connect_args,
    echo=settings.SQL_ECHO,
)


if settings.is_sqlite:

    @event.listens_for(engine, "connect")
    def _activar_claves_foraneas(dbapi_connection, connection_record):
        """
        Hacer que SQLite compruebe las claves foráneas, como hace PostgreSQL.

        **SQLite las declara y no las comprueba.** `ForeignKey(...)` en los modelos
        genera la restricción en el `CREATE TABLE`, pero el motor la ignora salvo
        que se active `PRAGMA foreign_keys` **en cada conexión** — no es un ajuste
        de la base, es de la sesión, así que el pool tiene que ponerlo cada vez.

        Sin esto se pueden guardar filas huérfanas sin un solo error: un comentario
        apuntando a un evento que no existe, un «me gusta» de un usuario borrado.
        PostgreSQL rechaza eso siempre, así que el mismo código que en SQLite pasa
        en silencio revienta con un error de integridad al cambiar de motor.

        Es el mismo patrón que `as_aware()` en `core/time.py`: una diferencia entre
        los dos motores que se normaliza aquí, para que el resto del código no tenga
        que saber contra cuál está corriendo. Y se activa **a propósito** aunque
        vuelva más estricto el desarrollo: un fallo que aparece en local es barato,
        y el mismo fallo apareciendo en la demo no lo es.
        """
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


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
