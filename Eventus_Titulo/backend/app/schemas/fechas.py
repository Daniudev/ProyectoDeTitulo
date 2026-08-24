"""
Fechas que salen de la API con su zona horaria puesta.

------------------------------------------------------------------------
El fallo, que no daba ni un error
------------------------------------------------------------------------
La regla del proyecto es «todo instante en UTC y con zona horaria explícita»
(`core/time.py`), y las columnas son `DateTime(timezone=True)`. Pero **SQLite no
guarda la zona**: la devuelve como texto sin ella, y SQLAlchemy la entrega como
un `datetime` naive. Pydantic lo serializa tal cual, así que por la API salía:

    "2026-08-24T06:06:21"        ← el valor es UTC, pero no lo dice

Y eso, en el navegador, es peor que un error. La especificación de JavaScript
manda interpretar un `date-time` de ISO 8601 **sin desplazamiento** como hora
local, mientras que uno con `Z` es UTC. En Chile, UTC−4, todas las fechas se
corrían cuatro horas: un evento de la franja de las 20:00 se anunciaba a las
00:00, un comentario recién escrito salía «en 3 horas» —en futuro— y la frontera
de `yaPaso()` se movía, así que había una franja en la que un evento terminado
seguía ofreciendo «Voy a ir».

Nada de eso lanza nada. Es una app que dice horas equivocadas con toda
confianza, que es la clase de fallo que sobrevive a una demo.

------------------------------------------------------------------------
Por qué se arregla aquí y no en la pantalla
------------------------------------------------------------------------
El adaptador del frontend también lo normaliza, porque hacía falta ya. Pero el
arreglo de verdad va en el origen: la API es la que promete UTC, y una marca de
tiempo sin zona **es un dato ambiguo**, no un problema de presentación. Cualquier
otro cliente —la app móvil, un script, la evaluación— habría tropezado igual.

Con PostgreSQL en la semana 6 la zona sí se guarda y esto deja de hacer falta.
Se queda de todas formas: es idempotente —un valor que ya trae zona sale igual—
y es lo que impide que el mismo fallo vuelva si algún día se lee de otra fuente.
"""
from datetime import datetime
from typing import Annotated, Optional

from pydantic import AfterValidator

from app.core.time import as_aware

# Dos decisiones pequeñas:
#
# `AfterValidator` y no `BeforeValidator`, porque «antes» recibe lo que llegó sin
# tocar —y si llegó como texto, `as_aware` revienta buscándole el `tzinfo`—.
# «Después» recibe el `datetime` ya construido, que es lo que hay que anotar. Y
# así el mismo tipo vale para una respuesta y para un cuerpo de petición.
#
# Y un validador y no un `field_serializer`, porque así el valor está en UTC
# **dentro** del modelo y no solo al escribirlo: cualquier cálculo que lo lea ve
# la zona, en vez de verla solo quien recibe el JSON.
FechaUTC = Annotated[datetime, AfterValidator(as_aware)]
FechaUTCOpcional = Annotated[Optional[datetime], AfterValidator(as_aware)]
