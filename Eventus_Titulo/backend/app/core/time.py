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
from zoneinfo import ZoneInfo

# La zona en la que vive el producto. Eventus muestra eventos de Santiago, y la
# hora que le importa a quien va a ir es la de su reloj, no UTC.
#
# Guardar en UTC y **presentar y razonar en local** son dos cosas distintas, y
# confundirlas costó un error real, encontrado el 23 de agosto de 2026: el
# generador sembraba las franjas horarias (11 mañana, 17 tarde, 20 noche) como
# horas UTC, así que en la base quedaron a las 07, 13 y 16 de Chile — madrugada,
# mediodía y tarde. Las tres franjas fuera de su banda.
#
# Y no era un desfase constante que se pudiera ignorar: Chile tiene horario de
# verano, así que la misma hora UTC caía en dos horas locales distintas según el
# mes. Como la franja es una de las variables de entrada del modelo y el mes es
# otra, el horario de verano estaba metiendo una **correlación espuria entre las
# dos**. Es la clase de defecto que no se diagnostica tres meses después.
ZONA_LOCAL = ZoneInfo("America/Santiago")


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


def en_local(value: Optional[datetime]) -> Optional[datetime]:
    """
    El mismo instante, visto en hora de Santiago.

    Es lo que hay que usar para cualquier cosa que dependa de la hora del reloj de
    una persona: la franja horaria, el día de la semana, si algo es «de noche».
    Leer `.hour` de un valor en UTC responde a otra pregunta.
    """
    if value is None:
        return None
    return as_aware(value).astimezone(ZONA_LOCAL)


def desde_local(anio: int, mes: int, dia: int, hora: int = 0, minuto: int = 0) -> datetime:
    """
    Construye un instante UTC a partir de una hora de reloj de Santiago.

    Se pasan los componentes por separado y no un datetime porque es justo lo que
    evita el error: sumar un `timedelta` a un datetime con zona hace aritmética de
    instantes, no de reloj de pared. «Mañana a las 20:00» a través de un cambio de
    horario de verano no son 24 horas exactas, y con la suma directa el evento se
    movería una hora sin que nadie lo pidiera.
    """
    local = datetime(anio, mes, dia, hora, minuto, tzinfo=ZONA_LOCAL)
    return local.astimezone(timezone.utc)


def inicio_de_hoy() -> datetime:
    """
    La medianoche de hoy en Santiago, devuelta en UTC.

    Es la frontera de «este evento todavía es de hoy». Hace falta porque un evento
    sin hora de término **dura lo que su día**, que es la regla que ya usa
    `formato.js` en el frontend (`rango()`): «Noche de museos» empieza a las 18:00,
    nadie declaró cuándo acaba, y hasta la medianoche se cuenta como que está
    ocurriendo.

    Comparar `date >= inicio_de_hoy()` dice exactamente eso sin tener que calcular
    el final del día de cada fila: si la fecha cae hoy o después, el final de su
    día todavía no ha llegado.

    En hora de Santiago y no en UTC, que es lo que separa esto de un `utcnow()`
    truncado: a las 21:00 de Chile ya es el día siguiente en UTC, así que la
    medianoche UTC habría dado por terminados los eventos de esta noche.
    """
    ahora_local = datetime.now(ZONA_LOCAL)
    return desde_local(ahora_local.year, ahora_local.month, ahora_local.day)
