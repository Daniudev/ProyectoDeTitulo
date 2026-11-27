"""
Copia en la base de los archivos de `uploads/`, para cuando no hay disco.

En Azure la app corre en un entorno Container Apps «Express», que no admite
montar un disco: lo que se escribe en `uploads/` desaparece cada vez que la app
escala a cero o se reinicia. Con `ARCHIVOS_EN_LA_BASE=1` cada archivo que se
guarda queda también aquí, y al arrancar se vuelve a escribir en la carpeta.
La app sigue sirviendo `/uploads` desde disco como siempre; esta tabla es lo que
hace que ese disco se pueda perder. Ver `app/core/almacen.py`.

En desarrollo la variable no está y la tabla queda vacía.
"""
from sqlalchemy import Column, DateTime, LargeBinary, String
from sqlalchemy.sql import func

from app.core.database import Base


class Archivo(Base):
    __tablename__ = "archivos"

    # `eventos/9f2c….jpg`: la carpeta y el nombre, como bajo `uploads/`.
    ruta = Column(String(200), primary_key=True)
    datos = Column(LargeBinary, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
