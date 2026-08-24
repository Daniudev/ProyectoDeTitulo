"""
Migración: el anuncio que escribe el organizador al promocionar.

    ./venv_linux/bin/python scripts/migrar_anuncio_del_evento.py

Añade `anuncio_gancho` y `anuncio_imagen` a `events`. Las dos admiten nulo, así
que basta `ALTER TABLE ... ADD COLUMN` y no hay que reconstruir la tabla — a
diferencia de `migrar_tickets_de_acceso.py`, donde había que quitar un NOT NULL.

Por qué son columnas del evento y no un campo dentro de `destacado`: apagar la
promoción y volver a encenderla **no debe borrar el texto que alguien escribió**.
Ver la nota del modelo.

Idempotente: si ya están, no toca nada.
"""
import sqlite3
import sys
from pathlib import Path

BD = Path(__file__).resolve().parent.parent / "database" / "eventus.db"

COLUMNAS = (
    ("anuncio_gancho", "VARCHAR(140)"),
    ("anuncio_imagen", "VARCHAR(500)"),
)


def main() -> int:
    if not BD.exists():
        print(f"No existe {BD}. Nada que migrar.")
        return 1

    con = sqlite3.connect(BD)
    cur = con.cursor()
    tiene = {f[1] for f in cur.execute("PRAGMA table_info(events)")}

    faltan = [(n, tipo) for n, tipo in COLUMNAS if n not in tiene]
    if not faltan:
        print("Ya está migrada: las dos columnas del anuncio existen. No se toca nada.")
        return 0

    antes = cur.execute("SELECT count(*) FROM events").fetchone()[0]
    for nombre, tipo in faltan:
        cur.execute(f"ALTER TABLE events ADD COLUMN {nombre} {tipo}")
        print(f"  añadida {nombre} {tipo}")
    con.commit()

    despues = cur.execute("SELECT count(*) FROM events").fetchone()[0]
    con.close()
    print(f"Eventos: {antes} antes, {despues} después")
    return 0 if antes == despues else 1


if __name__ == "__main__":
    sys.exit(main())
