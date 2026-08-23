"""
Utilidades de fecha y hora.

Regla del proyecto: **todo instante se maneja en UTC y con zona horaria explícita**
(datetime "aware"). `datetime.utcnow()` devuelve un datetime sin zona ("naive"),
está obsoleto desde Python 3.12 y es la causa de los errores de comparación que
aparecen al pasar de SQLite a PostgreSQL.

Detalle que obliga a `as_aware()`: SQLite **guarda** un datetime con zona sin
problema, pero al leerlo lo devuelve sin ella. PostgreSQL sí conserva la zona.
Es decir, el mismo código recibe naive o aware según el motor. `as_aware()`
normaliza esa diferencia interpretando como UTC lo que venga sin zona.
"""
from datetime import datetime, timezone
from typing import Optional


def utcnow() -> datetime:
    """El instante actual en UTC, con zona horaria explícita."""
    return datetime.now(timezone.utc)


def as_aware(value: Optional[datetime]) -> Optional[datetime]:
    """
    Devolver el datetime con zona horaria, asumiendo UTC si no la trae.

    Sirve para comparar sin sobresaltos valores leídos de la base de datos,
    que llegan naive desde SQLite y aware desde PostgreSQL.
    """
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)
