"""
Migración: el ticket de «no puedo entrar» necesita vivir sin cuenta.

    ./venv_linux/bin/python scripts/migrar_tickets_de_acceso.py

------------------------------------------------------------------------
Qué cambia y por qué
------------------------------------------------------------------------
Dos cosas en `support_tickets`:

1. `user_id` pasa a admitir nulo. Quien no puede entrar en su cuenta no puede
   abrir un ticket con su cuenta, así que exigirle sesión era un callejón cerrado
   por diseño. Los demás tipos siguen pidiéndola, y eso se comprueba en la ruta.

2. Se añade `contacto`, el correo donde responder cuando no hay cuenta de la que
   sacarlo. Sin él el ticket llega a la bandeja y no se puede contestar.

------------------------------------------------------------------------
Por qué se reconstruye la tabla en vez de un ALTER
------------------------------------------------------------------------
SQLite **no sabe quitar un NOT NULL**: su `ALTER TABLE` solo añade columnas y
renombra. Lo que hay que hacer es lo que hace `ALTER` por dentro en otros
motores: crear la tabla nueva, copiar, cambiar el nombre.

Es la operación destructiva de este proyecto, así que va con dos cinturones:
se cuenta antes y después, y si los números no cuadran se deshace la transacción
entera. Al escribir esto la tabla tenía **0 filas**, o sea que no había nada que
perder; la comprobación está igual, porque el día que se corra sobre una copia
con tickets de verdad tiene que fallar en vez de vaciarla.

Con PostgreSQL en la semana 6 esto sería un `ALTER TABLE ... DROP NOT NULL` y
nada más.
"""
import sqlite3
import sys
from pathlib import Path

BD = Path(__file__).resolve().parent.parent / "database" / "eventus.db"

NUEVA = """
CREATE TABLE support_tickets_nueva (
	id INTEGER NOT NULL,
	user_id INTEGER,
	contacto VARCHAR(254),
	ticket_type VARCHAR(13) NOT NULL,
	priority VARCHAR(6),
	subject VARCHAR(200) NOT NULL,
	description TEXT NOT NULL,
	screenshot VARCHAR(500),
	resolved BOOLEAN,
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	resolved_at DATETIME,
	PRIMARY KEY (id),
	FOREIGN KEY(user_id) REFERENCES users (id)
)
"""

COPIAR = """
INSERT INTO support_tickets_nueva
    (id, user_id, ticket_type, priority, subject, description, screenshot,
     resolved, created_at, resolved_at)
SELECT id, user_id, ticket_type, priority, subject, description, screenshot,
       resolved, created_at, resolved_at
FROM support_tickets
"""


def main() -> int:
    if not BD.exists():
        print(f"No existe {BD}. Nada que migrar.")
        return 1

    con = sqlite3.connect(BD)
    cur = con.cursor()

    columnas = {f[1] for f in cur.execute("PRAGMA table_info(support_tickets)")}
    if "contacto" in columnas:
        print("Ya está migrada: la columna `contacto` existe. No se toca nada.")
        return 0

    antes = cur.execute("SELECT count(*) FROM support_tickets").fetchone()[0]
    print(f"Tickets antes: {antes}")

    try:
        cur.execute("PRAGMA foreign_keys = OFF")
        cur.execute("BEGIN")
        cur.execute(NUEVA)
        cur.execute(COPIAR)

        despues = cur.execute("SELECT count(*) FROM support_tickets_nueva").fetchone()[0]
        if despues != antes:
            # Y aquí se para. Una migración que pierde filas por el camino tiene
            # que fallar ruidosamente, no acabar con un «listo».
            raise RuntimeError(f"Se copiaron {despues} de {antes} tickets. No se sigue.")

        cur.execute("DROP TABLE support_tickets")
        cur.execute("ALTER TABLE support_tickets_nueva RENAME TO support_tickets")
        con.commit()
    except Exception as e:
        con.rollback()
        print(f"FALLÓ y se deshizo entera: {e}")
        return 1
    finally:
        cur.execute("PRAGMA foreign_keys = ON")

    final = cur.execute("SELECT count(*) FROM support_tickets").fetchone()[0]
    columnas = [f[1] for f in cur.execute("PRAGMA table_info(support_tickets)")]
    nulo = {f[1]: f[3] for f in cur.execute("PRAGMA table_info(support_tickets)")}
    con.close()

    print(f"Tickets después: {final}")
    print(f"`contacto` está: {'contacto' in columnas}")
    print(f"`user_id` admite nulo: {nulo['user_id'] == 0}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
