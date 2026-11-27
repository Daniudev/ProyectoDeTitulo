"""
Dónde se guardan los archivos que sube la gente, y con qué reglas.

------------------------------------------------------------------------
En disco, y sin bucket
------------------------------------------------------------------------
`backend/uploads/`, servida como estáticos por la propia aplicación. Ni S3 ni
Cloudinary, y es la misma decisión que llevó a OpenFreeMap para el mapa y a
Nominatim para las direcciones: **este proyecto no tiene claves de API**. Meter una
aquí por un formulario contradiría esa decisión.

Lo que hay que recordar, porque ya pasó una vez con la base de datos: **un
contenedor sin volumen para esta carpeta pierde los archivos al recrearse.** Está
anotado en `docker-compose.yml`, donde ya hay un volumen para `database/`.

------------------------------------------------------------------------
El nombre del archivo NO es el que subió nadie
------------------------------------------------------------------------
Se genera. Un nombre de archivo que llega de fuera es de las entradas más
peligrosas que hay:

  - `../../main.py` escribe fuera de la carpeta. `Path` lo resuelve sin quejarse.
  - `foto.jpg.py` puede acabar ejecutándose según lo que sirva la carpeta.
  - Dos personas suben `imagen.jpg` y la segunda pisa la primera.

Lo único que se conserva del original es la **extensión**, y solo si está en la
lista permitida. Todo lo demás lo pone el servidor.

------------------------------------------------------------------------
Y el tipo se comprueba por el contenido, no por lo que dice
------------------------------------------------------------------------
`Content-Type` lo escribe el cliente, así que decir «esto es un JPEG» es gratis.
Se comprueban los **primeros bytes** del archivo, que es lo que no se puede
falsificar sin construir un archivo que de verdad empiece como una imagen.

No es una validación completa —no comprueba que el resto sea una imagen válida—
pero cierra el caso fácil: subir un script con la extensión cambiada.
"""
from __future__ import annotations

import os
import secrets
from pathlib import Path
from typing import Optional

# La raíz del backend, y debajo la carpeta de subidas.
RAIZ = Path(__file__).resolve().parent.parent.parent

# ------------------------------------------------------------------------------
# Dos carpetas, y la separación no es de orden: es de acceso
# ------------------------------------------------------------------------------
# `eventos/` son las imágenes de la tarjeta. **Son públicas por definición**: se
# ven en la lista, en el mapa y en la ficha, y quien no tenga cuenta también las
# ve.
#
# `documentos/` son los permisos que habilitan un evento en su lugar: contratos de
# arriendo, certificados municipales. **No son públicos** — llevan datos de un
# contrato y de un tercero.
#
# Hoy las dos se sirven desde el mismo `StaticFiles`, o sea que un documento se
# puede abrir con su URL. Los nombres son 16 bytes al azar, así que no se adivinan,
# pero eso es «difícil de encontrar» y **no** «protegido». Están en carpetas
# distintas justamente para que cerrar esto sea cambiar un `mount` y no separar
# archivos mezclados:
#
#     lo que falta: servir `documentos/` por una ruta autenticada que compruebe
#     que quien pide es el dueño del evento o un administrador, y quitar esa
#     carpeta del `StaticFiles`.
#
# Es lo que hay que hacer antes de que esto vea un contrato de verdad.
EVENTOS = "eventos"
DOCUMENTOS = "documentos"

CARPETA = RAIZ / "uploads" / EVENTOS

# Bajo qué ruta se sirven. Tiene que coincidir con el `mount` de `main.py`.
RUTA_PUBLICA = "/uploads/eventos"


def _donde(carpeta: str = EVENTOS) -> Path:
    return RAIZ / "uploads" / carpeta

# 4 MB por imagen.
#
# Una foto de celular ronda los 2-4 MB, así que esto no obliga a nadie a
# comprimir; y cinco imágenes por evento son 20 MB en el peor caso, que con 373
# eventos serían 7 GB si todos subieran el máximo. No es un límite de comodidad,
# es lo que impide que la carpeta crezca sin techo.
TOPE_BYTES = 4 * 1024 * 1024

# Las extensiones que se aceptan, y su firma en los primeros bytes.
#
# WebP y AVIF entran porque son lo que produce un celular moderno y pesan la mitad;
# GIF no, porque un GIF animado en una tarjeta de la lista es una distracción que
# nadie eligió ver, y uno estático no aporta nada sobre un PNG.
FIRMAS = {
    ".jpg": (b"\xff\xd8\xff",),
    ".jpeg": (b"\xff\xd8\xff",),
    ".png": (b"\x89PNG\r\n\x1a\n",),
    # Los dos empiezan con un contenedor RIFF/ISOBMFF: la marca está en los bytes
    # 8-12, no al principio, así que se comprueba aparte más abajo.
    ".webp": (),
    ".avif": (),
}

EXTENSIONES = tuple(FIRMAS)

# Los documentos aceptan además PDF. Su firma son cinco bytes fijos al principio y
# es de las más fáciles de comprobar que existen.
FIRMA_PDF = b"%PDF-"
EXTENSIONES_DE_DOCUMENTO = EXTENSIONES + (".pdf",)


def _parece_imagen(datos: bytes, extension: str) -> bool:
    """Si los primeros bytes corresponden a la extensión declarada."""
    if extension in (".webp", ".avif"):
        # `RIFF....WEBP` y `....ftypavif`. Se mira la marca del contenedor.
        return datos[8:12] == b"WEBP" or datos[4:12].startswith(b"ftyp")
    return any(datos.startswith(f) for f in FIRMAS.get(extension, ()))


def extension_de(nombre: Optional[str], documentos: bool = False) -> Optional[str]:
    """
    La extensión en minúsculas, si es una de las permitidas.

    `documentos=True` añade el PDF. Va como parámetro y no como una segunda
    función porque la comprobación es la misma y duplicarla es duplicar el sitio
    donde se olvida añadir un formato.
    """
    if not nombre:
        return None
    ext = Path(nombre).suffix.lower()
    permitidas = EXTENSIONES_DE_DOCUMENTO if documentos else EXTENSIONES
    return ext if ext in permitidas else None


def parece_del_tipo(datos: bytes, extension: str) -> bool:
    """Si los primeros bytes corresponden a la extensión, PDF incluido."""
    if extension == ".pdf":
        return datos.startswith(FIRMA_PDF)
    return _parece_imagen(datos, extension)


def guardar(datos: bytes, extension: str, carpeta: str = EVENTOS) -> tuple[str, str]:
    """
    Escribir el archivo y devolver `(nombre_en_disco, ruta_publica)`.

    El nombre son 16 bytes al azar en hexadecimal. `secrets` y no `random`: no es
    que haga falta criptografía para un nombre de archivo, es que un nombre
    predecible permite adivinar la URL de la imagen de otro, y las URLs de esta
    carpeta son públicas.
    """
    destino = _donde(carpeta)
    destino.mkdir(parents=True, exist_ok=True)
    nombre = f"{secrets.token_hex(16)}{extension}"
    (destino / nombre).write_bytes(datos)
    respaldar(carpeta, nombre, datos)
    return nombre, f"/uploads/{carpeta}/{nombre}"


def borrar(nombre: str, carpeta: str = EVENTOS) -> bool:
    """
    Borrar un archivo de la carpeta. Devuelve si existía.

    `Path(nombre).name` **no es paranoia**: es lo que impide que un nombre guardado
    en la base con `../` dentro borre algo de fuera. Los nombres los genera
    `guardar`, así que hoy no puede pasar; el día que alguien inserte una fila a
    mano, sí.
    """
    archivo = _donde(carpeta) / Path(nombre).name
    olvidar(carpeta, Path(nombre).name)
    if not archivo.is_file():
        return False
    archivo.unlink()
    return True


# ---------------------------------------------------------------------------
# La copia en la base, para cuando no hay disco
# ---------------------------------------------------------------------------
#
# En Azure la app corre en un entorno Container Apps «Express», el único que la
# suscripción de estudiante puede crear, y Express no monta discos: `uploads/`
# se pierde cada vez que la app escala a cero. Con `ARCHIVOS_EN_LA_BASE=1` cada
# archivo se guarda también en la tabla `archivos`, y `restaurar()` los vuelve a
# escribir al arrancar. Todo lo demás —servir `/uploads`, los nombres, las
# comprobaciones de arriba— no cambia.

def en_la_base() -> bool:
    return os.environ.get("ARCHIVOS_EN_LA_BASE", "").lower() in ("1", "true", "si", "sí")


def _sesion():
    # Importado aquí: `database` importa la configuración, y este módulo lo usan
    # los scripts antes de que haga falta una conexión.
    from app.core.database import SessionLocal
    return SessionLocal()


def respaldar(carpeta: str, nombre: str, datos: bytes) -> None:
    """Guardar la copia en la base, si está encendida. Pisa la que hubiera."""
    if not en_la_base():
        return
    from app.models.archivo import Archivo
    db = _sesion()
    try:
        db.merge(Archivo(ruta=f"{carpeta}/{nombre}", datos=datos))
        db.commit()
    finally:
        db.close()


def olvidar(carpeta: str, nombre: str) -> None:
    """Borrar la copia de la base, si está encendida."""
    if not en_la_base():
        return
    from app.models.archivo import Archivo
    db = _sesion()
    try:
        db.query(Archivo).filter(Archivo.ruta == f"{carpeta}/{nombre}").delete()
        db.commit()
    finally:
        db.close()


def restaurar() -> int:
    """
    Escribir en `uploads/` los archivos de la base que falten. Devuelve cuántos.

    Se escribe a un temporal y se renombra: si dos procesos arrancan a la vez,
    ninguno sirve un archivo a medio escribir.
    """
    if not en_la_base():
        return 0
    from app.models.archivo import Archivo
    raiz = RAIZ / "uploads"
    db = _sesion()
    escritos = 0
    try:
        for (ruta,) in db.query(Archivo.ruta).all():
            destino = raiz / ruta
            # Solo `carpeta/nombre`, sin `..`: lo mismo que `Path(nombre).name` en `borrar`.
            if destino.resolve().parent.parent != raiz.resolve() or destino.is_file():
                continue
            datos = db.query(Archivo.datos).filter(Archivo.ruta == ruta).scalar()
            destino.parent.mkdir(parents=True, exist_ok=True)
            temporal = destino.with_name(f".{destino.name}.{secrets.token_hex(4)}")
            temporal.write_bytes(datos)
            temporal.replace(destino)
            escritos += 1
    finally:
        db.close()
    return escritos
