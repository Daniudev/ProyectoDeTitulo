"""
Migración: la tabla de imágenes de los eventos.

    ./venv_linux/bin/python scripts/migrar_imagenes_de_evento.py

Crea `event_images`. **No toca `events.image_url`**, y eso es deliberado: esa
columna se queda como la portada, es lo que leen los 373 eventos sembrados y todo
el frontend portado. La tabla nueva convive con ella; la primera imagen que se
sube la rellena si estaba vacía.

Tampoco se rellena la tabla con las `image_url` que ya existen. Podría hacerse
—una fila por evento con imagen— pero serían filas apuntando a URLs externas que
no están en `uploads/`, así que borrar una de ellas intentaría borrar un archivo
que no es nuestro. Las que hay siguen siendo la portada y punto; la tabla es para
lo que se sube desde ahora.

Idempotente: `CREATE TABLE IF NOT EXISTS`.
"""
import sqlite3
import sys
from pathlib import Path

BD = Path(__file__).resolve().parent.parent / "database" / "eventus.db"

TABLA = """
CREATE TABLE IF NOT EXISTS event_images (
	id INTEGER NOT NULL,
	event_id INTEGER NOT NULL,
	url VARCHAR(500) NOT NULL,
	archivo VARCHAR(255) NOT NULL,
	orden INTEGER NOT NULL DEFAULT 0,
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	FOREIGN KEY(event_id) REFERENCES events (id)
)
"""

INDICE = "CREATE INDEX IF NOT EXISTS ix_event_images_event_id ON event_images (event_id)"


def main() -> int:
    if not BD.exists():
        print(f"No existe {BD}. Nada que migrar.")
        return 1

    con = sqlite3.connect(BD)
    cur = con.cursor()
    ya = cur.execute(
        "SELECT count(*) FROM sqlite_master WHERE type='table' AND name='event_images'"
    ).fetchone()[0]

    cur.execute(TABLA)
    cur.execute(INDICE)
    con.commit()

    filas = cur.execute("SELECT count(*) FROM event_images").fetchone()[0]
    con_portada = cur.execute(
        "SELECT count(*) FROM events WHERE image_url IS NOT NULL AND image_url != ''"
    ).fetchone()[0]
    con.close()

    print("Ya existía, no se tocó nada." if ya else "Tabla `event_images` creada.")
    print(f"Filas en event_images: {filas}")
    print(f"Eventos con portada en `image_url`: {con_portada} (se quedan como están)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
