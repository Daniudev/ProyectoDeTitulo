"""
Las portadas de los eventos sembrados, dibujadas aquí mismo.

------------------------------------------------------------------------
El problema que resuelven
------------------------------------------------------------------------
Medido el 24 de agosto de 2026: de los 373 eventos sembrados, **ninguno tenía
imagen**. Así que todas las tarjetas de la lista, todas las fichas y la tarjeta de
recomendación de la apertura enseñaban el mismo `placeholder-event.svg`.

No es un error —una imagen que nadie subió no existe— pero sí es un problema para
lo que estos datos son: una demostración. Trescientas setenta y tres tarjetas
idénticas en gris no enseñan el diseño, enseñan su respaldo, y no se puede juzgar
una lista mirando su caso vacío.

------------------------------------------------------------------------
SVG generado, y no fotos descargadas
------------------------------------------------------------------------
Tres razones, en orden de peso:

  1. **Sin red.** Este proyecto ya depende de internet para las teselas y para
     Nominatim; sembrar la base no tiene por qué. Con URLs de un servicio de fotos
     al azar, una demo sin conexión sale con 373 imágenes rotas, que es peor que
     el respaldo gris.
  2. **Deterministas.** La misma semilla da la misma portada. Es la regla del
     generador entero y también vale aquí: si las imágenes cambiaran en cada
     siembra, dos capturas de pantalla de la misma versión no coincidirían.
  3. **Honestas.** Son claramente ilustrativas: un degradado con el color de su
     categoría y su nombre escrito. Una foto de stock de un concierto en una
     tarjeta de un evento inventado se lee como si el evento fuera real, y esto es
     una base de datos de prueba.

Pesan menos de 1 KB cada una y se sirven desde `uploads/eventos/` como cualquier
imagen subida, así que recorren exactamente el mismo camino que las de verdad —
incluido el prefijo de origen que les pone el adaptador del frontend. Si ese camino
se rompiera, se vería aquí.

------------------------------------------------------------------------
Los colores son los del frontend, no unos parecidos
------------------------------------------------------------------------
Salen de `--ev-cat-1 … --ev-cat-8` de `styles/tokens.css`, y se indexan **igual**
que `colorDeCategoria`: `(id % 8) + 1`. Así el degradado de la portada coincide con
el color del pin de ese evento en el mapa y con el de su distintivo de categoría.

Es una duplicación —el mismo valor en dos sitios— y está anotada a propósito: la
alternativa era leer el CSS desde Python, y eso es peor. Si la paleta cambia, esto
hay que cambiarlo.
"""
from __future__ import annotations

from pathlib import Path

from app.core import almacen

# Los ocho de `--ev-cat-N` en el tema claro. Ver la nota de cabecera: duplicados a
# sabiendas, y si la paleta cambia hay que cambiarlos aquí.
PALETA = (
    "#2563eb",  # cat-1
    "#7c3aed",  # cat-2
    "#0891b2",  # cat-3
    "#a16207",  # cat-4
    "#db2777",  # cat-5
    "#059669",  # cat-6
    "#ea580c",  # cat-7
    "#4f46e5",  # cat-8
)


def _oscurecer(hex_color: str, factor: float = 0.55) -> str:
    """Una versión más oscura del color, para el otro extremo del degradado."""
    crudo = hex_color.lstrip("#")
    r, g, b = (int(crudo[i : i + 2], 16) for i in (0, 2, 4))
    return "#%02x%02x%02x" % (int(r * factor), int(g * factor), int(b * factor))


def color_de(category_id: int) -> str:
    """El color de una categoría, con el mismo índice que usa el frontend."""
    return PALETA[(int(category_id) % 8)]


def _svg(nombre: str, category_id: int, variante: int) -> str:
    """
    La portada de una categoría.

    `variante` cambia el ángulo del degradado y la posición de las formas, así que
    dos eventos de la misma categoría no salen idénticos — una lista de veinte
    conciertos con la misma imagen exacta se lee como un fallo de carga.

    El texto va **en el SVG y no encima con CSS**: la portada tiene que decir de
    qué es aunque se abra el archivo suelto, y así la tarjeta no necesita saber
    nada de esto.
    """
    claro = color_de(category_id)
    oscuro = _oscurecer(claro)
    angulo = (variante * 37) % 180
    cx = 20 + (variante * 23) % 60
    cy = 30 + (variante * 17) % 40
    # `preserveAspectRatio` no se toca: la tarjeta la recorta con `object-fit`, y
    # forzar el encaje aquí la deformaría en las dos proporciones distintas que
    # usa —la tarjeta de la lista y la lámina de la apertura—.
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 225" role="img" aria-label="{nombre}">
  <defs>
    <linearGradient id="g" gradientTransform="rotate({angulo} 0.5 0.5)">
      <stop offset="0" stop-color="{claro}"/>
      <stop offset="1" stop-color="{oscuro}"/>
    </linearGradient>
  </defs>
  <rect width="400" height="225" fill="url(#g)"/>
  <circle cx="{cx * 4}" cy="{cy * 2}" r="{70 + variante % 30}" fill="#fff" opacity="0.10"/>
  <circle cx="{400 - cx * 3}" cy="{225 - cy}" r="{40 + variante % 25}" fill="#fff" opacity="0.08"/>
  <text x="24" y="196" font-family="system-ui, -apple-system, sans-serif" font-size="20"
        font-weight="600" fill="#fff" opacity="0.92">{nombre}</text>
  <text x="24" y="214" font-family="system-ui, -apple-system, sans-serif" font-size="11"
        fill="#fff" opacity="0.65">imagen de muestra</text>
</svg>
"""


def generar(categorias: dict, variantes: int = 4) -> dict:
    """
    Escribir las portadas y devolver `{category_id: [rutas]}`.

    `variantes` por categoría, no una: con una sola, veinte conciertos seguidos
    llevarían la misma imagen exacta y la lista se leería como un fallo de carga.
    Cuatro bastan para que no salten a la vista sin llenar la carpeta.

    Los nombres son fijos —`cat-5-2.svg`— y no aleatorios como los de las imágenes
    subidas. Aquí es lo correcto: se sobreescriben en cada siembra en vez de
    acumular una copia nueva cada vez, y son las únicas de esta carpeta que se
    pueden regenerar.
    """
    destino = almacen.RAIZ / "uploads" / almacen.EVENTOS
    destino.mkdir(parents=True, exist_ok=True)

    rutas: dict[int, list[str]] = {}
    for categoria in categorias.values():
        de_esta = []
        for variante in range(variantes):
            nombre_archivo = f"cat-{categoria.id}-{variante}.svg"
            contenido = _svg(categoria.name, categoria.id, variante).encode("utf-8")
            (destino / nombre_archivo).write_bytes(contenido)
            # La copia en la base, para Azure: ver `almacen.respaldar`.
            almacen.respaldar(almacen.EVENTOS, nombre_archivo, contenido)
            de_esta.append(f"/uploads/{almacen.EVENTOS}/{nombre_archivo}")
        rutas[categoria.id] = de_esta
    return rutas


def limpiar() -> int:
    """
    Borrar las portadas generadas, y **solo esas**.

    Filtra por el prefijo `cat-`, así que no toca las imágenes que haya subido
    alguien de verdad. Borrar la carpeta entera al resembrar se llevaría por
    delante lo que se subió probando, y eso no se recupera.
    """
    destino = almacen.RAIZ / "uploads" / almacen.EVENTOS
    if not destino.is_dir():
        return 0
    borradas = 0
    for archivo in destino.glob("cat-*.svg"):
        almacen.olvidar(almacen.EVENTOS, archivo.name)
        archivo.unlink()
        borradas += 1
    return borradas
