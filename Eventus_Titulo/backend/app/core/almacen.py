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

import secrets
from pathlib import Path
from typing import Optional

# La raíz del backend, y debajo la carpeta de subidas.
RAIZ = Path(__file__).resolve().parent.parent.parent
CARPETA = RAIZ / "uploads" / "eventos"

# Bajo qué ruta se sirven. Tiene que coincidir con el `mount` de `main.py`.
RUTA_PUBLICA = "/uploads/eventos"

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


def _parece_imagen(datos: bytes, extension: str) -> bool:
    """Si los primeros bytes corresponden a la extensión declarada."""
    if extension in (".webp", ".avif"):
        # `RIFF....WEBP` y `....ftypavif`. Se mira la marca del contenedor.
        return datos[8:12] == b"WEBP" or datos[4:12].startswith(b"ftyp")
    return any(datos.startswith(f) for f in FIRMAS.get(extension, ()))


def extension_de(nombre: Optional[str]) -> Optional[str]:
    """La extensión en minúsculas, si es una de las permitidas."""
    if not nombre:
        return None
    ext = Path(nombre).suffix.lower()
    return ext if ext in FIRMAS else None


def guardar(datos: bytes, extension: str) -> tuple[str, str]:
    """
    Escribir el archivo y devolver `(nombre_en_disco, ruta_publica)`.

    El nombre son 16 bytes al azar en hexadecimal. `secrets` y no `random`: no es
    que haga falta criptografía para un nombre de archivo, es que un nombre
    predecible permite adivinar la URL de la imagen de otro, y las URLs de esta
    carpeta son públicas.
    """
    CARPETA.mkdir(parents=True, exist_ok=True)
    nombre = f"{secrets.token_hex(16)}{extension}"
    (CARPETA / nombre).write_bytes(datos)
    return nombre, f"{RUTA_PUBLICA}/{nombre}"


def borrar(nombre: str) -> bool:
    """
    Borrar un archivo de la carpeta. Devuelve si existía.

    `Path(nombre).name` **no es paranoia**: es lo que impide que un nombre guardado
    en la base con `../` dentro borre algo de fuera. Los nombres los genera
    `guardar`, así que hoy no puede pasar; el día que alguien inserte una fila a
    mano, sí.
    """
    archivo = CARPETA / Path(nombre).name
    if not archivo.is_file():
        return False
    archivo.unlink()
    return True
