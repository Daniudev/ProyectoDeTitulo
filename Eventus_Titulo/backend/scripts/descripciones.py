"""
Las descripciones de los eventos sembrados.

Hasta el 9 de noviembre de 2026 todas decían lo mismo: «Feria gastronómica · 15
de noviembre, en Chilenazo. Evento sembrado por scripts/seed.py para desarrollo,
demo y entrenamiento». Servía para reconocer un dato de prueba, pero salía en
cada ficha, en la tarjeta de «Para ti» y como texto de ejemplo del anuncio: quien
abría un evento leía una nota interna en vez de saber de qué se trataba. Una
ficha tiene que leerse como una ficha, también en la demostración.

Cada descripción son dos frases: lo que es, según la categoría, y un dato
práctico. Se eligen con un hash del nombre y el lugar, así que la misma siembra
da siempre el mismo texto —como el resto de los datos, que salen de una semilla
fija— y dos eventos del mismo tipo no se leen idénticos.

Que los eventos son sembrados lo sigue diciendo la base: `es_sintetico` marca lo
del generador, y las cuentas de prueba están en `Documentacion/CREDENCIALES.md`.
"""
from __future__ import annotations

import zlib

CUERPOS = {
    "Música": [
        "{base} en {lugar}: bandas en vivo y un buen ambiente para pasar la tarde con amigos.",
        "Música en vivo en {lugar}, con artistas de la escena local y un repertorio para bailar.",
        "Una jornada de música en {lugar}, con varios grupos en escena y espacio para disfrutar sin apuro.",
    ],
    "Gastronomía": [
        "{base} en {lugar}: puestos de comida, productores locales y degustaciones para probar de todo.",
        "Cocina chilena y de otros rincones en {lugar}, con opciones vegetarianas y mesas para comer ahí mismo.",
        "Un recorrido de sabores en {lugar}, con emprendimientos gastronómicos, bebidas y postres.",
    ],
    "Deportes": [
        "{base} en {lugar}, con categorías por edad y premiación para los primeros lugares.",
        "Una jornada deportiva en {lugar}, abierta a participantes y público. Lleva hidratación y ropa cómoda.",
        "Competencia amistosa en {lugar}: equipos del barrio, buen ambiente y espacio para ir a alentar.",
    ],
    "Arte y Cultura": [
        "{base} en {lugar}: una propuesta para conocer a artistas locales y conversar con ellos.",
        "Arte en {lugar}, con obras de creadores emergentes y un recorrido guiado al comienzo.",
        "Una cita cultural en {lugar}. La función dura cerca de una hora y media.",
    ],
    "Tecnología": [
        "{base} en {lugar}: charlas cortas, demostraciones y tiempo para conocer a otros asistentes.",
        "Un encuentro para aprender y mostrar proyectos en {lugar}. No hace falta experiencia previa.",
        "Jornada de tecnología en {lugar}, con talleres prácticos. Trae tu computador si quieres participar.",
    ],
    "Educación": [
        "{base} en {lugar}: una actividad práctica para aprender algo nuevo en una tarde.",
        "Taller en {lugar}, con cupos limitados y los materiales incluidos.",
        "Una instancia para aprender en {lugar}, pensada para quienes parten desde cero.",
    ],
    "Negocios": [
        "{base} en {lugar}: un espacio para hacer contactos, presentar tu emprendimiento y conocer posibles socios.",
        "Encuentro de emprendedores en {lugar}, con rondas de presentación y tiempo para conversar.",
        "Una jornada para emprendedores en {lugar}, con charlas breves y espacio para hacer redes.",
    ],
    "Familiar": [
        "{base} en {lugar}: juegos, actividades para niños y un espacio para pasar el día en familia.",
        "Una tarde para toda la familia en {lugar}, con talleres, música y juegos al aire libre.",
        "Panorama familiar en {lugar}: actividades para todas las edades y zona de picnic.",
    ],
}

GENERICOS = [
    "{base} en {lugar}. Un panorama para disfrutar con amigos o en familia.",
    "{base}, en {lugar}. Habrá actividades durante toda la jornada.",
]

DATOS_PRACTICOS = [
    "Se recomienda llegar con anticipación.",
    "Hay estacionamiento cerca, pero es limitado.",
    "Se puede llegar en transporte público.",
    "Apto para todo público.",
    "Si llueve, se suspende y se avisa por este medio.",
    "Las puertas abren 30 minutos antes.",
]


def descripcion_de(nombre: str, categoria: str | None, recinto: str) -> str:
    """La descripción de un evento sembrado: qué es y un dato práctico."""
    base = nombre.split(" · ")[0].strip()
    lugar = recinto.split(",")[0].strip()
    semilla = zlib.crc32(f"{nombre}|{recinto}".encode("utf-8"))
    cuerpos = CUERPOS.get(categoria or "", GENERICOS)
    cuerpo = cuerpos[semilla % len(cuerpos)].format(base=base, lugar=lugar)
    dato = DATOS_PRACTICOS[(semilla // 7) % len(DATOS_PRACTICOS)]
    return f"{cuerpo} {dato}"
