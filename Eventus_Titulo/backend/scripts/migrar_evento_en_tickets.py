"""
Migración: de qué evento habla un ticket.

    ./venv_linux/bin/python scripts/migrar_evento_en_tickets.py

Añade `event_id` a `support_tickets`. Es lo que hace un reporte localizable: sin
él la bandeja del equipo recibe «hay un evento raro» y alguien tiene que adivinar
cuál.

A diferencia de `migrar_tickets_de_acceso.py`, esto **no reconstruye la tabla**:
SQLite sabe añadir una columna nueva que admite nulo, y eso es todo lo que hace
falta aquí. No hay `FOREIGN KEY` en el `ADD COLUMN` porque SQLite no la aplicaría
a las filas existentes de todas formas; la relación la declara el modelo, que es
quien la usa, y con PostgreSQL en la semana 6 se creará bien desde el principio.

Idempotente: si la columna ya está, no toca nada.
"""
import sqlite3
import sys
from pathlib import Path

BD = Path(__file__).resolve().parent.parent / "database" / "eventus.db"


def main() -> int:
    if not BD.exists():
        print(f"No existe {BD}. Nada que migrar.")
        return 1

    con = sqlite3.connect(BD)
    cur = con.cursor()
    columnas = {f[1] for f in cur.execute("PRAGMA table_info(support_tickets)")}

    if "event_id" in columnas:
        print("Ya está migrada: la columna `event_id` existe. No se toca nada.")
        return 0

    antes = cur.execute("SELECT count(*) FROM support_tickets").fetchone()[0]
    cur.execute("ALTER TABLE support_tickets ADD COLUMN event_id INTEGER")
    cur.execute("CREATE INDEX IF NOT EXISTS ix_support_tickets_event_id ON support_tickets (event_id)")
    con.commit()

    despues = cur.execute("SELECT count(*) FROM support_tickets").fetchone()[0]
    columnas = {f[1] for f in cur.execute("PRAGMA table_info(support_tickets)")}
    con.close()

    print(f"Tickets: {antes} antes, {despues} después")
    print(f"`event_id` está: {'event_id' in columnas}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
