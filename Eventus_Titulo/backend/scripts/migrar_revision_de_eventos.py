"""
Migración: los estados de revisión y los documentos que los habilitan.

    ./venv_linux/bin/python scripts/migrar_revision_de_eventos.py

Tres cosas:

    estado            borrador | en_revision | publicado | rechazado
    revisado_at       cuándo se resolvió
    motivo_rechazo    y por qué, si fue un no
    event_documents   la tabla de permisos

------------------------------------------------------------------------
Lo delicado: los 373 eventos que ya existen
------------------------------------------------------------------------
Quedan en **`publicado`**, y hay que decir por qué, porque es lo contrario del
valor por defecto de la columna.

El defecto del modelo es `borrador` a propósito: un `Event(...)` construido en
cualquier sitio no debe entrar al mapa sin haber pasado por nada. Pero aquí no
estamos creando eventos, estamos migrando los que ya estaban **visibles**: si esta
migración los dejara en `borrador`, el mapa pasaría de 373 eventos a 0 y la
aplicación entera se vería vacía. Eso no es prudencia, es romper lo que funciona.

Son eventos sembrados, no entregados por nadie, así que no tienen documento. Es
una inconsistencia y se acepta a sabiendas: son datos de demostración. Un evento
sembrado **nuevo** sí nacerá publicado desde el generador, que es lo que hace que
la demo tenga contenido; los que se creen desde la aplicación pasan por la cola.

Idempotente: si `estado` ya existe, no toca nada.
"""
import sqlite3
import sys
from pathlib import Path

BD = Path(__file__).resolve().parent.parent / "database" / "eventus.db"

COLUMNAS = (
    ("estado", "VARCHAR(20) NOT NULL DEFAULT 'publicado'"),
    ("revisado_at", "DATETIME"),
    ("motivo_rechazo", "VARCHAR(500)"),
)

TABLA = """
CREATE TABLE IF NOT EXISTS event_documents (
	id INTEGER NOT NULL,
	event_id INTEGER NOT NULL,
	tipo VARCHAR(30) NOT NULL DEFAULT 'otro',
	nombre_original VARCHAR(255) NOT NULL,
	url VARCHAR(500) NOT NULL,
	archivo VARCHAR(255) NOT NULL,
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	FOREIGN KEY(event_id) REFERENCES events (id)
)
"""

INDICES = (
    "CREATE INDEX IF NOT EXISTS ix_event_documents_event_id ON event_documents (event_id)",
    "CREATE INDEX IF NOT EXISTS ix_events_estado ON events (estado)",
)


def main() -> int:
    if not BD.exists():
        print(f"No existe {BD}. Nada que migrar.")
        return 1

    con = sqlite3.connect(BD)
    cur = con.cursor()
    tiene = {f[1] for f in cur.execute("PRAGMA table_info(events)")}

    antes = cur.execute("SELECT count(*) FROM events").fetchone()[0]
    nuevas = [(n, tipo) for n, tipo in COLUMNAS if n not in tiene]

    for nombre, tipo in nuevas:
        # El `DEFAULT 'publicado'` del ALTER es lo que rellena las 373 filas
        # existentes. Ver la nota de cabecera: dejarlas en `borrador` vaciaría el
        # mapa.
        cur.execute(f"ALTER TABLE events ADD COLUMN {nombre} {tipo}")
        print(f"  añadida {nombre}")

    cur.execute(TABLA)
    for indice in INDICES:
        cur.execute(indice)
    con.commit()

    despues = cur.execute("SELECT count(*) FROM events").fetchone()[0]
    por_estado = dict(cur.execute("SELECT estado, count(*) FROM events GROUP BY estado"))
    docs = cur.execute("SELECT count(*) FROM event_documents").fetchone()[0]
    con.close()

    if not nuevas:
        print("Ya estaba migrada: la columna `estado` existe. No se tocó nada.")
    print(f"Eventos: {antes} antes, {despues} después")
    print(f"Por estado: {por_estado}")
    print(f"Documentos: {docs}")
    return 0 if antes == despues else 1


if __name__ == "__main__":
    sys.exit(main())
