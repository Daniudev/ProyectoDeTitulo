"""
Migración: marcar qué eventos sembró el generador del recomendador.

    PYTHONPATH=. ./venv_linux/bin/python scripts/migrar_evento_sintetico.py

Añade una columna y su índice:

    events.es_sintetico    BOOLEAN NOT NULL DEFAULT FALSE
    ix_events_es_sintetico

------------------------------------------------------------------------
Por qué NOT NULL con valor por defecto, y no nulo permitido
------------------------------------------------------------------------
Porque la pregunta «¿este evento lo sembró el generador?» siempre tiene
respuesta. Un nulo aquí significaría «no se sabe», y no hay ningún evento del
que no se sepa: los que ya están son todos reales o del seed, o sea `FALSE`.

Y porque `_consulta_base` la filtra en **todas** las consultas públicas. Con
nulos, `es_sintetico = FALSE` dejaría fuera las filas con nulo sin decir nada —
el mapa se vaciaría y el motivo sería un `NULL` que nadie mira. `NOT NULL` hace
que ese error no se pueda cometer.

------------------------------------------------------------------------
Y por qué el índice
------------------------------------------------------------------------
No por la columna en sí —una booleana tiene dos valores y no es selectiva—, sino
porque va a acompañar a `deleted_at` y `estado` en el filtro de casi todas las
consultas. El día que la base tenga los 1.500 sembrados dentro, el índice es lo
que evita que cada listado los recorra para descartarlos.

Va por el `engine` de SQLAlchemy, como `migrar_rechazo_y_resolucion.py`, así que
sirve para Postgres y para SQLite sin ramificar. Idempotente.
"""
import sys

from sqlalchemy import inspect, text

from app.core.database import engine

TABLA = "events"
COLUMNA = "es_sintetico"
INDICE = "ix_events_es_sintetico"

# Los dos motores escriben la booleana distinto: SQLite no tiene tipo booleano y
# guarda 0/1 en un INTEGER, que es lo que SQLAlchemy espera encontrar.
TIPOS = {
    "postgresql": "BOOLEAN NOT NULL DEFAULT FALSE",
    "sqlite": "BOOLEAN NOT NULL DEFAULT 0",
}


def main() -> int:
    motor = engine.dialect.name
    print(f"Motor: {motor} · {engine.url.render_as_string(hide_password=True)}")

    inspector = inspect(engine)
    if TABLA not in set(inspector.get_table_names()):
        print(f"  ! no existe la tabla {TABLA}: ¿es la base correcta?")
        return 1

    ya_esta = COLUMNA in {c["name"] for c in inspector.get_columns(TABLA)}
    tiene_indice = INDICE in {i["name"] for i in inspector.get_indexes(TABLA)}

    if ya_esta and tiene_indice:
        print("Ya está migrada. No se toca nada.")
        return 0

    tipo = TIPOS.get(motor)
    if tipo is None:
        print(f"  ! sin tipo definido para {motor}")
        return 1

    with engine.begin() as con:
        antes = con.execute(text(f"SELECT count(*) FROM {TABLA}")).scalar()
        if not ya_esta:
            con.execute(text(f"ALTER TABLE {TABLA} ADD COLUMN {COLUMNA} {tipo}"))
            print(f"  + {TABLA}.{COLUMNA} {tipo}")
        if not tiene_indice:
            con.execute(text(f"CREATE INDEX {INDICE} ON {TABLA} ({COLUMNA})"))
            print(f"  + índice {INDICE}")

    with engine.connect() as con:
        despues = con.execute(text(f"SELECT count(*) FROM {TABLA}")).scalar()
        sembrados = con.execute(
            text(f"SELECT count(*) FROM {TABLA} WHERE {COLUMNA} = TRUE")
        ).scalar()

    print(f"{TABLA}: {antes} filas antes, {despues} después · {sembrados} marcadas como sembradas")
    return 0 if antes == despues else 1


if __name__ == "__main__":
    sys.exit(main())
