"""
Las imágenes de un evento.

------------------------------------------------------------------------
Por qué una tabla y no una columna con una lista
------------------------------------------------------------------------
Con un máximo de cinco, la tentación es guardar un JSON en `events`. Tres razones
para no hacerlo:

  1. **El orden es un dato**, y la primera imagen es la portada. En una lista JSON
     el orden es implícito y se rompe en cuanto alguien reordena o borra por el
     medio; aquí es una columna que se puede leer y escribir.
  2. **Borrar una imagen tiene que borrar su archivo.** Con una fila se sabe qué
     archivo era; con un JSON reescrito hay que comparar la lista vieja con la
     nueva para deducirlo, y eso deja huérfanos en disco el día que falle.
  3. `image_url` en `events` **se queda** —los 373 eventos sembrados la usan y todo
     lo portado la lee— así que esto tiene que convivir con ella, no sustituirla.
     Una tabla convive; una columna nueva que dice lo mismo que la vieja invita a
     que se contradigan.

------------------------------------------------------------------------
Los archivos viven en disco, no en la base
------------------------------------------------------------------------
La fila guarda la **ruta pública**, no los bytes. Meter imágenes en SQLite hincha
la base, hace las copias de seguridad inmanejables y obliga a que cada petición de
una imagen pase por Python.

Se guardan en `backend/uploads/eventos/` y se sirven como estáticos. No hay bucket
ni CDN, y es la misma decisión que llevó a OpenFreeMap para el mapa: **este
proyecto no tiene claves de API**. Lo que sí hay que recordar es que un contenedor
sin volumen para esa carpeta pierde las imágenes al recrearse — igual que pasaba
con la base antes del volumen, y está anotado en el `docker-compose.yml`.
"""
from sqlalchemy import Column, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.core.database import Base


class EventImage(Base):
    __tablename__ = "event_images"

    id = Column(Integer, primary_key=True, index=True)
    event_id = Column(Integer, ForeignKey("events.id"), nullable=False, index=True)

    # La ruta pública, relativa: `/uploads/eventos/xxx.jpg`. Relativa y no
    # absoluta porque el host cambia entre desarrollo, Docker y producción, y una
    # URL absoluta guardada en la base se queda apuntando al host de cuando se
    # subió.
    url = Column(String(500), nullable=False)

    # Qué archivo es en disco. Va aparte de `url` porque `url` es lo que se
    # publica y esto es lo que hay que borrar: si algún día se sirven desde otro
    # sitio, `url` cambia y esto no.
    archivo = Column(String(255), nullable=False)

    # El orden. **La primera es la portada**, y eso se dice en la pantalla: si no,
    # el orden en el que alguien eligió los archivos decide su portada sin que lo
    # sepa.
    orden = Column(Integer, nullable=False, default=0)

    created_at = Column(DateTime(timezone=True), server_default=func.now())

    evento = relationship("Event", back_populates="imagenes")
