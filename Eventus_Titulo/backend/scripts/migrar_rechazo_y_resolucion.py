"""
Migración: el rechazo de una acreditación y la resolución de un ticket.

    PYTHONPATH=. ./venv_linux/bin/python scripts/migrar_rechazo_y_resolucion.py

Añade tres columnas, las tres con nulo permitido:

    users.acreditacion_rechazada_at      TIMESTAMP WITH TIME ZONE
    users.acreditacion_motivo_rechazo    VARCHAR(500)
    support_tickets.resolucion           TEXT
    event_documents.invalidado_at        TIMESTAMP WITH TIME ZONE

------------------------------------------------------------------------
Por qué esta no es como las otras `migrar_*.py`
------------------------------------------------------------------------
Las anteriores abren `database/eventus.db` con `sqlite3` a pelo, porque se
escribieron cuando la base era SQLite. Desde el 31 de agosto de 2026 el motor es
**PostgreSQL en contenedor** y SQLite quedó de alternativa, así que una migración
que solo sepa de SQLite no migra la base que se usa.

Esta va por el `engine` de SQLAlchemy, o sea contra la `DATABASE_URL` que esté
configurada, y comprueba las columnas con el `inspector` en vez de con `PRAGMA`.
Sirve para los dos motores sin ramificar.

Idempotente: mira qué falta antes de tocar nada y no hace nada si ya está.
"""
import sys

from sqlalchemy import inspect, text

from app.core.database import engine

# Los tipos se escriben una vez por motor porque no coinciden: Postgres quiere
# `TIMESTAMP WITH TIME ZONE` y SQLite no conoce ese tipo (guarda el texto igual,
# pero fallaría al parsear la sentencia).
COLUMNAS = [
    ("users", "acreditacion_rechazada_at", {
        "postgresql": "TIMESTAMP WITH TIME ZONE",
        "sqlite": "DATETIME",
    }),
    ("users", "acreditacion_motivo_rechazo", {
        "postgresql": "VARCHAR(500)",
        "sqlite": "VARCHAR(500)",
    }),
    ("support_tickets", "resolucion", {
        "postgresql": "TEXT",
        "sqlite": "TEXT",
    }),
    # Cuándo un permiso dejó de cubrir su evento. Ver la nota del modelo: se marca
    # en vez de borrarse, y deja de contar para «hay permiso».
    ("event_documents", "invalidado_at", {
        "postgresql": "TIMESTAMP WITH TIME ZONE",
        "sqlite": "DATETIME",
    }),
]


def main() -> int:
    motor = engine.dialect.name
    print(f"Motor: {motor} · {engine.url.render_as_string(hide_password=True)}")

    inspector = inspect(engine)
    tablas = set(inspector.get_table_names())

    faltan = []
    for tabla, columna, tipos in COLUMNAS:
        if tabla not in tablas:
            print(f"  ! no existe la tabla {tabla}: ¿es la base correcta?")
            return 1
        existentes = {c["name"] for c in inspector.get_columns(tabla)}
        if columna in existentes:
            print(f"  = {tabla}.{columna} ya está")
            continue
        tipo = tipos.get(motor)
        if tipo is None:
            print(f"  ! sin tipo definido para {motor} en {tabla}.{columna}")
            return 1
        faltan.append((tabla, columna, tipo))

    if not faltan:
        print("Ya está migrada. No se toca nada.")
        return 0

    # Los conteos antes y después: una migración que añade columnas no puede
    # cambiar cuántas filas hay, y comprobarlo es barato.
    with engine.begin() as con:
        antes = {
            t: con.execute(text(f"SELECT count(*) FROM {t}")).scalar()
            for t in {tabla for tabla, _, _ in faltan}
        }
        for tabla, columna, tipo in faltan:
            con.execute(text(f"ALTER TABLE {tabla} ADD COLUMN {columna} {tipo}"))
            print(f"  + {tabla}.{columna} {tipo}")

    with engine.connect() as con:
        despues = {
            t: con.execute(text(f"SELECT count(*) FROM {t}")).scalar() for t in antes
        }

    for t in antes:
        print(f"{t}: {antes[t]} filas antes, {despues[t]} después")

    return 0 if antes == despues else 1


if __name__ == "__main__":
    sys.exit(main())
