"""
Migración: cuándo termina un evento y cuánto cuesta entrar.

    ./venv_linux/bin/python scripts/migrar_termino_y_precio.py

Cuatro columnas nuevas en `events`, todas nullable, así que basta
`ALTER TABLE ... ADD COLUMN`:

    ends_at     cuándo termina. Su ausencia significa «no declarado», y
                `formato.js` ya lo trata así.
    is_free     si es gratis. Booleano aparte y no «precio 0», porque cero puede
                significar gratis o «no lo he puesto todavía».
    price_min   el valor, o el mínimo del rango.
    price_max   el máximo del rango. Igual al mínimo cuando es un valor fijo.

Los 373 eventos sembrados quedan sin ninguno de los cuatro, y **eso está bien**:
`entrada()` responde «Valor no declarado» ante la ausencia, que es la verdad. Un
`is_free = 0` por defecto diría «esto se paga» de 373 eventos sobre los que nadie
ha afirmado nada.

Idempotente.
"""
import sqlite3
import sys
from pathlib import Path

BD = Path(__file__).resolve().parent.parent / "database" / "eventus.db"

COLUMNAS = (
    ("ends_at", "DATETIME"),
    ("is_free", "BOOLEAN"),
    ("price_min", "INTEGER"),
    ("price_max", "INTEGER"),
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
        print("Ya está migrada: las cuatro columnas existen. No se toca nada.")
        return 0

    antes = cur.execute("SELECT count(*) FROM events").fetchone()[0]
    for nombre, tipo in faltan:
        cur.execute(f"ALTER TABLE events ADD COLUMN {nombre} {tipo}")
        print(f"  añadida {nombre} {tipo}")
    con.commit()

    despues = cur.execute("SELECT count(*) FROM events").fetchone()[0]
    sin_declarar = cur.execute(
        "SELECT count(*) FROM events WHERE is_free IS NULL"
    ).fetchone()[0]
    con.close()
    print(f"Eventos: {antes} antes, {despues} después")
    print(f"Sin valor declarado: {sin_declarar} (dirán «Valor no declarado», que es la verdad)")
    return 0 if antes == despues else 1


if __name__ == "__main__":
    sys.exit(main())
