"""
Siembra de datos de Eventus.

    python -m scripts.seed --perfil minimo --reset

Reemplaza a los 6 endpoints `POST /seed` que se borraron el 23 de agosto. Eran
superficie de API pública que escribía datos arbitrarios sin pedir credenciales;
uno de ellos era además un 500 garantizado. Un script hace lo mismo sin abrir
nada a internet, y encima puede hacer cosas que un endpoint no debería poder
hacer nunca: crear un administrador, o escribir eventos con fecha pasada.

------------------------------------------------------------------------
Los tres perfiles son aditivos
------------------------------------------------------------------------
    minimo    ⊂    demo    ⊂    historico

`demo` incluye todo lo de `minimo`, e `historico` todo lo de `demo`. No son
alternativas: son tres profundidades del mismo mundo, y la de abajo nunca
contradice a la de arriba.

    minimo      8 categorías, 3 usuarios, 12 eventos
                Para programar y para los tests. Se siembra en un segundo.

    demo        + ~60 eventos futuros con me gusta, guardados, RSVP y reseñas
                Para la defensa en vivo. (Pendiente: 2.d del plan)

    historico   + ~280 eventos pasados repartidos en 12 meses, con señal
                espacial sembrada. Es el material de entrenamiento del modelo.
                (Pendiente: 2.d del plan)

------------------------------------------------------------------------
Por qué la semilla es fija
------------------------------------------------------------------------
Con azar de verdad, los datos cambiarían en cada ejecución y con ellos la
recomendación del modelo: el organizador vería una zona distinta por volver a
sembrar. Y sobre todo no se podría medir nada dos veces, que es la única forma
de saber si un cambio mejoró algo. La misma semilla produce siempre exactamente
los mismos datos.

La excepción son las **fechas**, que se calculan como desplazamientos respecto
de hoy (`hoy − 40 días`, `hoy + 12 días`). Eso es deliberado: los eventos
futuros tienen que seguir siendo futuros mañana, o la pantalla principal
aparecería vacía al día siguiente de sembrar.

El ancla es **la medianoche de hoy en UTC, no el instante actual**. Con
`utcnow()` a secas, dos siembras separadas por un segundo producían fechas
distintas y la reproducibilidad se rompía en los milisegundos: da igual para
`minimo`, pero el dataset de entrenamiento de `historico` tiene que ser idéntico
byte a byte entre ejecuciones. Anclado a medianoche, sembrar dos veces el mismo
día da exactamente lo mismo, y al día siguiente todo se desplaza un día, que es
justo lo que se quiere.

------------------------------------------------------------------------
Se escribe en los modelos, no contra la API
------------------------------------------------------------------------
A propósito, y por dos razones concretas:

  1. `EventCreate` valida que la fecha sea futura (`schemas/event.py:32`), así
     que **por la API es imposible crear un evento pasado**. Y sin eventos
     pasados no hay nada que entrenar ni forma de probar `is_past`.
  2. `UserService.create_user` no toca `is_admin` ni `is_organizer`, así que por
     la API no se puede crear un administrador. Hoy eso se hace editando la base
     a mano (`Documentacion/COMO_CREAR_ADMIN.md`); aquí sale sembrado.

------------------------------------------------------------------------
`--reset` es el único borrado de verdad que queda en el proyecto
------------------------------------------------------------------------
Tira las tablas y las vuelve a crear. Es la contrapartida legítima de la
decisión de que la aplicación nunca borre nada: los eventos se dan de baja
(`deleted_at`) y no se eliminan, pero un entorno de desarrollo sí se tira a la
basura entero cuando hace falta.

Sin `--reset` el script es idempotente: reconoce lo que ya existe por su nombre
o su email y no lo duplica.
"""
from __future__ import annotations

import argparse
import random
import sys
import zlib
from datetime import timedelta

from app.core.auth import get_password_hash
from app.core.database import Base, SessionLocal, engine
from app.core.planes import PLANES
from app.core.time import ZONA_LOCAL, as_aware, desde_local, utcnow

# Importar todos los modelos para que `Base.metadata` los conozca: sin esto,
# `create_all` y `drop_all` solo verían las tablas de los modelos importados.
from app.models import (  # noqa: F401
    archivo, attendance, category, comment, event, event_document, event_image, like, pago,
    review, saved_event, support_ticket, user,
)
from app.models.attendance import Attendance, CANCELO, DIJO_QUE_IBA
from app.models.category import Category
from app.models.comment import Comment
from app.models.event import EN_REVISION, Event, PUBLICADO, RECHAZADO
from app.models.like import EventLike
from app.models.review import Review
from app.models.saved_event import SavedEvent
from app.models.user import User
from scripts import portadas
from scripts.descripciones import descripcion_de

from scripts.generador import (
    AFOROS, APELLIDOS_ORGANIZADORES_PEQUENOS, BOLSA_DE_FRANJAS,
    CANTIDAD_ORGANIZADORES_PEQUENOS, CATEGORIA_DEL_PROTOTIPO, LUGARES_HISTORICOS,
    MESES, NOMBRES, NOMBRES_ORGANIZADORES_PEQUENOS, ORGANIZADORES_HISTORICOS,
    PROPORCION_DESTACADOS_SUELTOS, SUELTOS, Azar, calidad_para, publicado_de,
)

SEMILLA_POR_DEFECTO = 20260805  # la misma del generador del prototipo

# Los perfiles, de menor a mayor. El orden ES la relación de inclusión.
PERFILES = ("minimo", "demo", "historico")


# ---------------------------------------------------------------------------
# RUT
# ---------------------------------------------------------------------------

# ---------------------------------------------------------------------------
# El texto: preguntas antes del evento, opiniones después
# ---------------------------------------------------------------------------
#
# Dos corpus y no uno, porque son dos momentos y dos preguntas distintas. El
# servidor lo impone desde el 25 de agosto de 2026: un comentario solo se puede
# escribir **antes** del evento y una reseña solo **después**, cada uno con su 409
# y su mensaje remitiendo al otro.
#
# Fundirlos en un solo «sentimiento» sería el error que este diseño evita:
# «¿hay estacionamiento?» y «la señalización estaba pésima» no son lo mismo. Uno
# es una duda previa —una tarea pendiente para quien organiza— y el otro un
# juicio posterior. Separados dejan ver además la relación entre los dos: cinco
# preguntaron por el acceso antes, y después el aspecto «accesos y filas» salió
# negativo.
#
# **Y esto es texto sembrado, no recogido.** La minería sobre él demuestra que la
# tubería funciona; no dice nada sobre lo que opina la gente de Santiago. La
# pantalla lo rotula así y el informe también.

# Preguntas de logística, agrupadas por tema. Dentro de cada grupo comparten dos
# palabras de contenido a propósito: es lo que hace que `preguntasRepetidas` las
# junte, porque su similitud del coseno pide 0,45 y con una sola palabra común no
# se llega.
#
# La última de cada grupo es la excepción **a propósito**: pregunta lo mismo con
# otras palabras y el algoritmo NO la agrupa. Es la limitación que el propio
# módulo declara —haría falta agrupar por incrustaciones, y eso necesita un modelo
# que descargar— y tenerla en los datos la hace visible en vez de teórica.
PREGUNTAS_SEMBRADAS = [
    [
        "¿Hay estacionamiento cerca del lugar?",
        "¿Tienen estacionamiento cerca?",
        "¿El estacionamiento cerca es pagado?",
        "¿Dónde puedo dejar el auto?",
    ],
    [
        "¿A qué hora abren las puertas?",
        "¿A qué hora abren?",
        "¿Las puertas abren antes del horario?",
    ],
    [
        "¿Se puede ir con niños pequeños?",
        "¿Se puede entrar con niños?",
        "¿Es apto para niños pequeños?",
    ],
    [
        "¿Hay que comprar entrada antes?",
        "¿Necesito comprar entrada antes o en el lugar?",
        "¿Se puede comprar entrada antes por internet?",
    ],
    [
        "¿Se suspende si llueve ese día?",
        "¿Qué pasa si llueve ese día?",
    ],
    [
        "¿El lugar tiene acceso para silla de ruedas?",
        "¿Tiene acceso para silla de ruedas?",
    ],
]

# Frases de reseña, escritas con el léxico que `aspectos.js` busca de verdad.
#
# No es casualidad ni trampa: si el texto sembrado no contiene las palabras que el
# extractor conoce, el bloque de aspectos sale vacío y la pantalla no se puede ni
# mirar. Lo que sí sería trampa es presentar el resultado como un hallazgo sobre
# la realidad, y eso se resuelve rotulando, no escribiendo peor.
RESENAS_POSITIVAS = [
    "Todo muy bien organizado, empezó puntual.",
    "El sonido excelente y había harto espacio.",
    "Buena señalética, no me perdí en ningún momento.",
    "La entrada fue rápida, nada que reclamar.",
    "Muy cómodo el espacio y se escuchaba bien desde atrás.",
    "Excelente organización, a la hora que decía.",
]
RESENAS_NEGATIVAS = [
    "Faltó señalización, no sabía por dónde entrar.",
    "La fila de la entrada demasiado larga.",
    "El sonido bajo, no se escuchaba bien atrás.",
    "Empezó tarde, con retraso de casi una hora.",
    "Muy apretado, poco espacio para tanta gente.",
    "Mala organización en el acceso, no se avisó nada.",
]
RESENAS_MIXTAS = [
    "Buen sonido, pero la fila de entrada larga.",
    "Bien organizado aunque faltó señalización.",
    "Espacio cómodo, aunque empezó tarde.",
]

# Y las propias de cada categoría, con el mismo léxico.
#
# Con solo las de arriba, una feria de comida y un concierto decían lo mismo
# —«el sonido excelente»— y «lo que dijo la gente» no distinguía un sitio de
# otro. Cada categoría tiene sus quejas típicas: en una feria es la fila para
# comer y dónde sentarse, en un partido la inscripción y las graderías, en una
# sala si se escuchaba desde atrás. Se suman a las generales, no las reemplazan.
RESENAS_POR_CATEGORIA = {
    "Gastronomía": {
        "positivas": [
            "Los puestos bien organizados y la fila para comer avanzaba rápida.",
            "Harto espacio para sentarse a comer, muy cómodo.",
            "Buena señalética, encontré todos los puestos al tiro.",
            "Abrió puntual y la entrada fue rápida.",
        ],
        "negativas": [
            "La fila para comer demasiado larga, más de media hora.",
            "Muy apretado entre los puestos, no había dónde sentarse.",
            "Faltó señalización, no sabía dónde estaba cada puesto.",
            "Abrió tarde y la mitad de los puestos no estaban listos.",
        ],
        "mixtas": [
            "La comida buena, pero la fila para pagar larga.",
            "Bien organizado aunque muy apretado al almuerzo.",
        ],
    },
    "Música": {
        "positivas": [
            "El sonido excelente, se escuchaba bien desde todas partes.",
            "Empezó a la hora y la entrada fue rápida.",
            "Muy bien organizado el acceso, sin empujones.",
            "Buena acústica y harto espacio en cancha.",
        ],
        "negativas": [
            "El sonido bajo, desde atrás no se escuchaba nada.",
            "La banda salió con retraso de una hora.",
            "Demasiado lleno, muy apretado adelante.",
            "La fila de la entrada larga y mal organizada.",
        ],
        "mixtas": [
            "Buen sonido, aunque empezó tarde.",
            "Bien organizado, pero el acceso demasiado lento.",
        ],
    },
    "Deportes": {
        "positivas": [
            "La inscripción fue rápida y todo muy bien organizado.",
            "Partió puntual y la ruta bien señalizada.",
            "Harto espacio en las graderías, cómodo para ver.",
        ],
        "negativas": [
            "Mala organización en la inscripción, nadie sabía nada.",
            "Faltó señalización en la ruta, no sabía para dónde ir.",
            "Partió tarde y con poca información.",
            "La entrada al recinto lenta, fila larga.",
        ],
        "mixtas": [
            "Bien organizado, aunque la fila de inscripción larga.",
            "Buen ambiente, pero faltó señalización en la ruta.",
        ],
    },
    "Arte y Cultura": {
        "positivas": [
            "La sala cómoda y se escuchaba bien desde atrás.",
            "Empezó puntual, muy bien organizada la función.",
            "Buena señalética dentro del centro cultural.",
        ],
        "negativas": [
            "No se escuchaba bien desde las últimas butacas.",
            "Empezó tarde y no se avisó nada.",
            "Faltó indicación para llegar a la sala.",
        ],
        "mixtas": [
            "La muestra buena, aunque el espacio apretado.",
            "Bien organizado, pero el acceso demasiado lento.",
        ],
    },
    "Tecnología": {
        "positivas": [
            "Las charlas a la hora y muy bien organizadas.",
            "La inscripción rápida y el espacio cómodo para trabajar.",
            "El audio de las charlas claro, se escuchaba bien.",
        ],
        "negativas": [
            "Las charlas con retraso, el programa no se cumplió.",
            "Mal audio, no se escuchaba a los expositores.",
            "Muy apretado, faltó espacio para tanta gente.",
        ],
        "mixtas": [
            "Buenas charlas, aunque empezaron tarde.",
            "Bien organizado, pero el espacio apretado.",
        ],
    },
}


def rut_con_digito_verificador(cuerpo: int) -> str:
    """
    Formatea un RUT chileno con su dígito verificador calculado.

    El dígito **se calcula, no se inventa**: el validador de
    `schemas/user.py:31` comprueba tanto el formato `XX.XXX.XXX-X` como el
    dígito, y un RUT mal formado devuelve 422. Escribir RUTs a mano en el
    generador significaría descubrirlo cuando falle la siembra.

    Es el módulo 11 estándar: se recorre el cuerpo de derecha a izquierda
    multiplicando por la serie 2,3,4,5,6,7 que se reinicia al pasar de 7.
    """
    total, multiplicador = 0, 2
    for digito in reversed(str(cuerpo)):
        total += int(digito) * multiplicador
        multiplicador = 2 if multiplicador == 7 else multiplicador + 1
    resto = 11 - (total % 11)
    dv = "0" if resto == 11 else ("K" if resto == 10 else str(resto))
    return f"{cuerpo:,}".replace(",", ".") + f"-{dv}"


# ---------------------------------------------------------------------------
# Catálogos
# ---------------------------------------------------------------------------

# Las 8 categorías del sistema, con el `icon` exacto que espera el frontend.
#
# No son una lista arbitraria: `MapComponent.jsx:38-48` tiene un color curado
# por nombre de ícono, y una categoría con un `icon` que no esté ahí recibe un
# color calculado con un hash. Cambiar estos nombres despinta el mapa en
# silencio, que es la peor forma de romper algo.
CATEGORIAS = [
    ("Arte y Cultura", "Exposiciones, teatro, conciertos", "palette"),
    ("Deportes", "Eventos deportivos y competencias", "trophy"),
    ("Tecnología", "Conferencias tech, workshops", "laptop"),
    ("Gastronomía", "Festivales de comida y bebida", "fork-knife"),
    ("Música", "Conciertos y festivales musicales", "music-note"),
    ("Educación", "Talleres y seminarios educativos", "book"),
    ("Negocios", "Networking y eventos empresariales", "briefcase"),
    ("Familiar", "Eventos para toda la familia", "people"),
]

def _recinto(nombre: str) -> tuple[str, float, float]:
    """El recinto del catálogo con ese nombre, con su coordenada."""
    for lugar in (*LUGARES_HISTORICOS, *SUELTOS):
        if lugar["n"] == nombre:
            return lugar["n"], lugar["lat"], lugar["lng"]
    raise KeyError(f"{nombre!r} no está en el catálogo de scripts/generador.py")


def precio_de(recinto: str, clave: str) -> dict:
    """
    Si el evento es gratis y, si no, cuánto cuesta. Según el tipo de recinto.

    Hasta el 21 de octubre ningún evento sembrado tenía precio, y el buscador lo
    destapó: «gratis» sale en una de cada siete consultas que escribió gente de
    verdad, y un filtro sin datos no encuentra nada. Las ferias y lo que pasa al
    aire libre son casi siempre gratis; las salas y los recintos grandes, casi nunca.

    El azar es propio de cada evento —sale de `clave`— y no el del seed: así poner
    precios no mueve nada de lo que ya estaba sembrado.
    """
    lugar = next((l for l in (*LUGARES_HISTORICOS, *SUELTOS) if l["n"] == recinto), {})
    aforos = [a for a in (lugar.get("aforos") or []) if a is not None]
    al_aire_libre = None in (lugar.get("aforos") or [])
    grande = bool(aforos) and min(aforos) >= 800
    azar_propio = random.Random(zlib.crc32(f"{recinto}|{clave}".encode()))
    p_gratis = 0.75 if al_aire_libre else 0.1 if grande else 0.4
    if azar_propio.random() < p_gratis:
        return {"is_free": True, "price_min": None, "price_max": None}
    tramo = [8000, 12000, 15000, 25000, 35000] if grande else [2000, 3000, 5000, 8000, 10000]
    minimo = azar_propio.choice(tramo)
    return {"is_free": False, "price_min": minimo, "price_max": minimo * azar_propio.choice([1, 1, 2])}


def hacia_el_finde(dia, clave: str):
    """
    El día del evento, corrido al viernes, sábado o domingo siguiente en la mayoría
    de los casos.

    El reparto salía plano —y el sábado era el día con menos eventos—, cuando los
    panoramas se concentran del viernes al domingo. Lo destapó el buscador: «carrete
    este finde» se entendía bien y no encontraba nada, porque ese sábado no había
    ningún evento sembrado. Un buscador que entiende y no encuentra es peor demo
    que uno que no entiende.

    Solo hacia adelante y como mucho seis días: un evento pasado sigue siendo
    pasado. Y con azar propio, como `precio_de`, para no mover el resto de la siembra.
    """
    azar_propio = random.Random(zlib.crc32(f"finde|{clave}".encode()))
    # 0,4: con el reparto natural (3 de cada 7 días ya son finde) queda en torno a
    # dos tercios del viernes al domingo, sin vaciar la semana.
    if azar_propio.random() >= 0.4:
        return dia
    objetivo = azar_propio.choices([4, 5, 6], weights=[3, 4, 3])[0]
    return dia + timedelta(days=(objetivo - dia.weekday()) % 7)


# Dónde va cada uno de los 12 eventos del perfil mínimo, en el mismo orden que
# `EVENTOS`.
#
# Sale del catálogo del generador —recintos reales, con la coordenada de
# OpenStreetMap— y no de una lista propia: dos listas de recintos se
# desincronizan sin dar ningún error. Y va **elegido evento a evento**, no por
# posición: antes el recinto se asignaba con el índice y así salía una tocata en
# una plaza o una carrera en un teatro. Lo que se hace en cada sitio tiene que
# poder creerse.
RECINTOS = [
    _recinto("Parque Bicentenario de Cerrillos, Cerrillos"),       # festival de verano
    _recinto("Plaza Mayor de Maipú, Maipú"),                       # feria de cocina
    _recinto("Parque Padre Hurtado, La Reina"),                    # corrida familiar
    _recinto("Centro Cultural Gabriela Mistral, Santiago"),        # fotografía
    _recinto("Teatro Caupolicán, Santiago"),                       # bandas emergentes
    _recinto("Centro Cultural Estación Mapocho, Santiago"),        # festival del sándwich
    _recinto("Espacio Riesco, Huechuraba"),                        # encuentro de Python
    _recinto("Parque Quinta Normal, Santiago"),                    # juegos en familia
    _recinto("Centro Cultural de San Joaquín, San Joaquín"),       # taller de robótica
    _recinto("Matucana 100, Estación Central"),                    # teatro independiente
    _recinto("Gimnasio Municipal San Miguel, San Miguel"),         # básquetbol barrial
    _recinto("Centro Cultural de Quilicura, Quilicura"),           # rueda de negocios
]

# Los 4 usuarios del perfil mínimo: uno por cada estado que el sistema distingue.
#
# El cuarto —un organizador con el formulario relleno y **sin acreditar**— parece
# de más y es el más importante de los cuatro: es el único que permite comprobar
# que `require_organizador_acreditado` distingue las dos condiciones. Un estado
# que no está en los datos de prueba es un estado que nadie prueba.
USUARIOS = [
    {
        "username": "admin", "email": "admin@eventus.cl",
        # 11111111 hasta el 28-08-2026, y era un RUT de relleno: ocho dígitos
        # iguales pasan el módulo 11 pero ya no pasan `validate_rut`. Los datos de
        # desarrollo tienen que cumplir las mismas reglas que el formulario, o el
        # seed siembra algo que la aplicación rechazaría.
        "first_name": "Admin", "last_name": "Eventus", "cuerpo_rut": 10482395,
        "is_admin": True, "is_organizer": False,
    },
    {
        "username": "organizadora", "email": "organizadora@eventus.cl",
        "first_name": "Camila", "last_name": "Rojas", "cuerpo_rut": 12345678,
        "is_admin": False, "is_organizer": True, "documents_verified": True,
        # Publica 12 eventos, así que no cabe en el plan gratuito de 1 activo.
        # Sembrarla como gratuita dejaría en la base un estado que las reglas del
        # producto no permiten.
        "plan": "productora",
        "organization_name": "Productora Sur", "organization_type": "empresa",
        "organization_description": "Productora de eventos culturales y musicales en Santiago.",
    },
    {
        # Organizador pendiente de acreditación: rellenó el formulario y todavía
        # no puede publicar. Es el caso que hace falta para probar que el guard
        # distingue «no eres organizador» de «estás esperando acreditación».
        "username": "pendiente", "email": "pendiente@eventus.cl",
        "first_name": "Ignacio", "last_name": "Vera", "cuerpo_rut": 14682035,
        "is_admin": False, "is_organizer": True, "documents_verified": False,
        "organization_name": "Colectivo Norte", "organization_type": "colectivo",
        "organization_description": "Colectivo cultural de Independencia: tocatas y ferias de barrio.",
    },
    {
        "username": "asistente", "email": "asistente@eventus.cl",
        "first_name": "Matías", "last_name": "Fuentes", "cuerpo_rut": 13579246,
        "is_admin": False, "is_organizer": False,
    },
]

CLAVE_DE_DESARROLLO = "eventus2026"

# Los 12 eventos del perfil mínimo: (categoría, nombre, días respecto de hoy).
#
# Días negativos = ya pasó. La mezcla es deliberada y cubre los casos que la
# semana 1 dejó arreglados: `is_past` en ambos sentidos, el filtro de
# `/upcoming`, y el recuento de pasados y futuros de `/stats`.
EVENTOS = [
    ("Música",         "Festival de Verano en el Parque",              -95),
    ("Gastronomía",    "Feria de Cocina Chilena de Otoño",             -60),
    ("Deportes",       "Corrida Familiar Diez Kilómetros",             -28),
    ("Arte y Cultura", "Muestra de Fotografía Urbana",                  -9),
    ("Música",         "Noche de Bandas Emergentes",                     6),
    ("Gastronomía",    "Festival del Sándwich y la Cerveza Artesanal",   12),
    ("Tecnología",     "Encuentro de Desarrollo con Python",             18),
    ("Familiar",       "Tarde de Juegos para Toda la Familia",           25),
    ("Educación",      "Taller de Introducción a la Robótica",           33),
    ("Arte y Cultura", "Ciclo de Teatro Independiente",                  47),
    ("Deportes",       "Campeonato de Básquetbol Barrial",               58),
    ("Negocios",       "Rueda de Negocios para Emprendedores",           74),
]


# ---------------------------------------------------------------------------
# Siembra
# ---------------------------------------------------------------------------

def reiniciar_base() -> None:
    """Tira todas las tablas y las vuelve a crear vacías."""
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)


def portada_de(category_id: int, variante: int) -> str:
    """
    La portada que le toca a un evento.

    `RUTAS_DE_PORTADA` la rellena `sembrar()` antes de crear cualquier evento. Si
    estuviera vacía, esto devuelve `None` y el evento queda sin imagen — que es lo
    que pasaba antes y lo que este cambio arregla, así que conviene que no falle
    en silencio: se avisa una vez.

    La variante se elige con el índice y no al azar: es la regla del generador
    entero. Dos siembras con la misma semilla tienen que dar las mismas portadas,
    porque si no, dos capturas de pantalla de la misma versión no coinciden.
    """
    rutas = RUTAS_DE_PORTADA.get(category_id)
    if not rutas:
        global _AVISADO_SIN_PORTADAS
        if not _AVISADO_SIN_PORTADAS:
            print("  AVISO: no hay portadas generadas; los eventos quedan sin imagen")
            _AVISADO_SIN_PORTADAS = True
        return None
    return rutas[variante % len(rutas)]


# Se rellena en `sembrar()`. Módulo y no parámetro porque los dos constructores de
# eventos están a distinta profundidad de llamada, y pasarlo por seis firmas para
# leerlo en dos sitios es peor que esto.
RUTAS_DE_PORTADA: dict = {}
_AVISADO_SIN_PORTADAS = False


def sembrar_categorias(db) -> dict[str, Category]:
    """Las 8 categorías. Reconoce por nombre, así que no duplica."""
    existentes = {c.name: c for c in db.query(Category).all()}
    creadas = 0
    for nombre, descripcion, icono in CATEGORIAS:
        if nombre in existentes:
            continue
        c = Category(name=nombre, description=descripcion, icon=icono)
        db.add(c)
        existentes[nombre] = c
        creadas += 1
    db.commit()
    print(f"  categorías  {creadas} nuevas, {len(existentes)} en total")
    return existentes


def sembrar_usuarios(db) -> dict[str, User]:
    """
    Los 3 usuarios. Reconoce por email, así que no duplica.

    La contraseña es la misma para los tres y está escrita en claro aquí arriba
    a propósito: son usuarios de un entorno de desarrollo, y una contraseña que
    hay que ir a buscar a otro archivo se convierte en una nota adhesiva. Nada
    de esto llega a producción, donde no se ejecuta este script.
    """
    existentes = {u.email: u for u in db.query(User).all()}
    hash_clave = get_password_hash(CLAVE_DE_DESARROLLO)
    creados = 0
    for datos in USUARIOS:
        if datos["email"] in existentes:
            continue
        campos = {k: v for k, v in datos.items() if k != "cuerpo_rut"}
        campos.setdefault("documents_verified", False)
        u = User(
            **campos,
            rut=rut_con_digito_verificador(datos["cuerpo_rut"]),
            hashed_password=hash_clave,
            is_active=True,
            terms_accepted=True,
            email_verified=True,
        )
        db.add(u)
        existentes[datos["email"]] = u
        creados += 1
    db.commit()
    print(f"  usuarios    {creados} nuevos, {len(existentes)} en total"
          f"  (clave de todos: {CLAVE_DE_DESARROLLO})")
    return existentes


def sembrar_eventos(db, categorias, usuarios, azar: random.Random) -> int:
    """
    Los 12 eventos del perfil mínimo. Reconoce por nombre, así que no duplica.

    Los organiza la usuaria organizadora, y cada uno cae en un recinto real de
    la lista. El aforo se sortea con la semilla fija; un tercio queda sin aforo
    (`None` = ilimitado) para que ese caso también exista en los datos.
    """
    ya_estan = {e.name for e in db.query(Event).all()}
    organizadora = usuarios["organizadora@eventus.cl"]
    sembrados = []
    # Medianoche de hoy en UTC: ver la nota sobre reproducibilidad de la cabecera.
    hoy = utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    creados = 0

    for indice, (nombre_categoria, nombre, dias) in enumerate(EVENTOS):
        if nombre in ya_estan:
            continue
        recinto, lat, lng = RECINTOS[indice % len(RECINTOS)]
        aforo = azar.choice([None, 80, 150, 300, 500, 1200])
        dia_local = (hoy + timedelta(days=dias)).astimezone(ZONA_LOCAL)
        fecha = desde_local(
            dia_local.year, dia_local.month, dia_local.day, azar.randint(9, 22))
        # Cuándo se publicó, con la misma regla que el generador: **nunca en el
        # futuro**. `interes_7d` mide los 7 días siguientes a la publicación, así
        # que una fecha de publicación que aún no ha llegado deja una ventana que
        # no ha empezado y el evento no puede tener interés medible.
        publicado = publicado_de(fecha, indice, utcnow())
        evento = Event(
            name=nombre,
            description=descripcion_de(nombre, nombre_categoria, recinto),
            date=fecha,
            created_at=publicado,
            location=recinto,
            latitude=lat,
            longitude=lng,
            max_attendees=aforo,
            **precio_de(recinto, nombre),
            category_id=categorias[nombre_categoria].id,
            organizer_id=organizadora.id,
            # La portada de su categoría. Ver `scripts/portadas.py`: SVG generado
            # aquí mismo, sin red y determinista, y por el mismo camino que una
            # imagen subida de verdad — así si ese camino se rompe, se ve.
            image_url=portada_de(categorias[nombre_categoria].id, indice),
            destacado=PLANES[organizadora.plan]["destaca_eventos"],
            # Publicado, no borrador.
            #
            # El defecto del modelo es `borrador` a propósito —un `Event(...)`
            # construido en cualquier sitio no debe entrar al mapa sin pasar por
            # nada— así que aquí hay que decirlo explícito. Y hay que decirlo:
            # sin esto la siembra dejaría 373 eventos invisibles y el mapa vacío,
            # que es lo que hace inútil una demo.
            #
            # Es una inconsistencia asumida: un evento publicado sin su permiso
            # adjunto. Son datos de demostración y no entregas de nadie. Lo que
            # sí pasa por la cola es todo lo que se cree desde la aplicación.
            estado=PUBLICADO,
        )
        db.add(evento)
        # Calidad media (3,0 de 5) para todos.
        #
        # `sembrar_interes` la usa para decidir cuánta gente se interesa, y aquí no
        # puede salir de `LUGARES_HISTORICOS`: estos doce eventos no vienen del
        # generador, van a recintos elegidos por posición y no tienen afinidad
        # sembrada. Un valor central es lo honesto — dice «normalito», que es
        # exactamente lo que se sabe de ellos, y no falsea la señal espacial que el
        # modelo tiene que recuperar del histórico de verdad.
        sembrados.append((evento, 3.0, publicado))
        creados += 1

    db.commit()
    total = db.query(Event).count()
    print(f"  eventos     {creados} nuevos, {total} en total")
    return sembrados



def pdf_de_prueba(lineas: list[str]) -> bytes:
    """
    Un PDF de verdad, de una página, con estas líneas escritas.

    Lo que se sembraba antes empezaba como un PDF pero no tenía ninguna página,
    así que el visor del navegador decía que el archivo estaba dañado: el permiso
    de la cola del panel no se podía leer, que es justo lo que hay que hacer para
    aprobarlo. Se arma a mano —sin bibliotecas— y con la tabla de posiciones
    (`xref`) calculada, que es lo que un lector de PDF necesita para abrirlo.
    """
    def texto_pdf(t: str) -> str:
        return t.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")

    flujo = ["BT", "/F1 14 Tf", "72 760 Td", "18 TL"]
    for linea in lineas:
        flujo.append(f"({texto_pdf(linea)}) Tj T*")
    flujo.append("ET")
    contenido = "\n".join(flujo).encode("cp1252", errors="replace")

    objetos = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
        b"/Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length " + str(len(contenido)).encode() + b" >>\nstream\n" + contenido + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    ]
    salida = bytearray(b"%PDF-1.4\n")
    posiciones = []
    for numero, cuerpo in enumerate(objetos, start=1):
        posiciones.append(len(salida))
        salida += f"{numero} 0 obj\n".encode() + cuerpo + b"\nendobj\n"
    inicio_xref = len(salida)
    salida += f"xref\n0 {len(objetos) + 1}\n0000000000 65535 f \n".encode()
    for posicion in posiciones:
        salida += f"{posicion:010d} 00000 n \n".encode()
    salida += (
        f"trailer\n<< /Size {len(objetos) + 1} /Root 1 0 R >>\n"
        f"startxref\n{inicio_xref}\n%%EOF\n"
    ).encode()
    return bytes(salida)

def sembrar_estados_de_revision(db, categorias, usuarios, azar) -> int:
    """
    Un evento en revisión y otro rechazado. **El borrador ya no se siembra.**

    ------------------------------------------------------------------------
    Por qué hace falta
    ------------------------------------------------------------------------
    El resto de la siembra crea **todo publicado**, y eso dejaba dos estados sin
    representar y uno a medias. La consecuencia no era teórica: la cola de
    revisión del panel del equipo salía **siempre vacía**, así que la pantalla
    entera —los documentos, aprobar, rechazar con motivo— no se podía ver ni
    probar sin crear un evento a mano cada vez.

    Es exactamente lo que este archivo ya se exige a sí mismo unas líneas más
    arriba, al sembrar los cuatro usuarios: *«un estado que no está en los datos
    de prueba es un estado que nadie prueba»*. Valía para las cuentas y no se
    estaba aplicando a los eventos.

    ------------------------------------------------------------------------
    El de «en revisión» lleva permiso de verdad
    ------------------------------------------------------------------------
    Y no es un adorno: el panel **deshabilita «Publicar» si el evento no tiene
    documentos**, porque aprobar sin poder abrir el permiso sería firmar a
    ciegas. Un evento en revisión sin documento sembrado dejaría la cola con una
    fila que no se puede resolver, que es peor que no tener fila.

    El archivo se escribe por el mismo camino que una subida real —`almacen.guardar`,
    nombre aleatorio, la carpeta de documentos— para que si ese camino se rompe se
    vea aquí y no el día de la demostración.

    ------------------------------------------------------------------------
    El rechazado lleva su motivo
    ------------------------------------------------------------------------
    Porque un rechazo sin motivo es el estado que el producto prohíbe: el servicio
    lo comprueba y la pantalla también. Sembrar uno sin motivo metería en la base
    un estado imposible.

    ------------------------------------------------------------------------
    Por qué el borrador salió de aquí (11 sep 2026)
    ------------------------------------------------------------------------
    Se sembraba «Taller de Cerámica en el Barrio» para enseñar «un evento a
    medias que no sale en el mapa». Representaba bien el flujo de entonces:
    crear dejaba el evento en `borrador`, y desde ahí había que salir, volver a
    entrar a adjuntar el permiso e ir a «Mis eventos» a enviarlo. Tres viajes, y
    el borrador era la sala de espera entre ellos.

    Ese flujo se cambió: el formulario guarda los archivos y el botón final
    envía a revisión. **Un borrador ya no es un destino, es lo que queda cuando
    algo se rompió a mitad** — la fila se creó y la subida o la entrega falló.

    Sembrarlo seguiría poniendo en la base un caso que el producto ya no
    produce, y eso es peor que no tenerlo: enseña como normal lo que es una
    avería. Decisión de Daniel, con el argumento de que un borrador es basura
    acumulándose en «Mis eventos» y nadie elige crear uno.

    Si algún día hace falta probar la pantalla de un borrador, se hace lo que
    haría un fallo real: crear el evento y cortar la subida.
    """
    organizadora = usuarios["organizadora@eventus.cl"]

    casos = [
        # Entregado hace seis días: **a propósito por encima del plazo de 5**,
        # para que la cola del panel enseñe el aviso de «fuera de plazo». Un
        # aviso que nunca se ve en los datos de prueba es un aviso que nadie
        # sabe si funciona — es la misma regla de los cuatro usuarios.
        dict(estado=EN_REVISION, nombre="Feria de Emprendedoras de Maipú",
             categoria="Gastronomía", dias=30, donde="Plaza Mayor de Maipú, Maipú",
             quien=organizadora, entregado_hace=6),
        # El permiso es del Teatro Oriente, que es justo lo que dice el motivo.
        dict(estado=RECHAZADO, nombre="Tocata de Bandas sin Permiso",
             categoria="Música", dias=40, donde="Teatro UC, Ñuñoa", quien=organizadora,
             permiso_de="Teatro Oriente, Providencia",
             motivo="El documento adjunto es un contrato de arriendo de otro recinto: dice "
                    "Teatro Oriente y el evento está en el Teatro UC. Adjunta el permiso "
                    "del lugar donde se va a hacer y lo revisamos de nuevo."),
    ]
    creados = _sembrar_en_revision(db, categorias, casos, azar, variante=20)
    print(f"  estados de revisión  {creados} eventos (en revisión, rechazado)")
    return creados


def _permiso_del_recinto(nombre: str, recinto: str, organizacion: str, fecha) -> bytes:
    """
    El permiso que se adjunta a un evento sembrado, con la forma de uno de verdad.

    Decía «documento de prueba» y «sembrado por scripts/seed.py», y es lo que se
    abre en la defensa al revisar un evento: datos de prueba a la vista.
    """
    return pdf_de_prueba([
        "AUTORIZACIÓN DE USO DE RECINTO",
        "",
        f"Recinto: {recinto}",
        f"Organiza: {organizacion}",
        f"Actividad: {nombre}",
        f"Fecha: {fecha:%d/%m/%Y}",
        "",
        "Se autoriza el uso del espacio para la actividad indicada,",
        "sujeto al aforo y al horario que fija el recinto.",
        "",
        "Administración del recinto",
    ])


def _sembrar_en_revision(db, categorias, casos, azar, variante: int) -> int:
    """
    Crea eventos en revisión o rechazados, cada uno con su permiso en PDF.

    `entregado_hace` son los días desde que se envió a revisión; `permiso_de`, el
    recinto que dice el permiso cuando no es el del evento (un rechazo).
    """
    from app.core import almacen
    from app.models.event_document import EventDocument

    hoy = utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    ya_estan = {e.name for e in db.query(Event).all()}
    creados = 0
    for indice, caso in enumerate(casos):
        estado, nombre, categoria = caso["estado"], caso["nombre"], caso["categoria"]
        motivo, organizador = caso.get("motivo"), caso["quien"]
        if nombre in ya_estan:
            continue
        recinto, lat, lng = _recinto(caso["donde"])
        dia_local = (hoy + timedelta(days=caso["dias"])).astimezone(ZONA_LOCAL)
        entregado = (
            utcnow() - timedelta(days=caso["entregado_hace"], hours=azar.randint(1, 9))
            if estado == EN_REVISION else None
        )
        evento = Event(
            name=nombre,
            description=descripcion_de(nombre, categoria, recinto),
            date=desde_local(dia_local.year, dia_local.month, dia_local.day, azar.randint(11, 21)),
            location=recinto,
            latitude=lat,
            longitude=lng,
            max_attendees=azar.choice([None, 120, 250]),
            **precio_de(recinto, nombre),
            category_id=categorias[categoria].id,
            organizer_id=organizador.id,
            image_url=portada_de(categorias[categoria].id, indice + variante),
            estado=estado,
            motivo_rechazo=motivo,
            enviado_a_revision_at=entregado,
            # Y creado **antes** de entregarlo, que es el orden en que ocurren las
            # cosas. Sin fijarlo, `created_at` cae en la fecha de la siembra y la
            # fila queda diciendo que se entregó seis días antes de existir — el
            # tipo de incoherencia que nadie mira hasta que alguien la mira.
            created_at=(entregado - timedelta(days=2)) if entregado else None,
        )
        db.add(evento)
        db.flush()  # para tener el id antes de colgarle el documento

        if estado in (EN_REVISION, RECHAZADO):
            contenido = _permiso_del_recinto(
                nombre, caso.get("permiso_de", recinto),
                organizador.organization_name or organizador.username, dia_local,
            )
            # «.pdf» con punto: es la extensión entera, como la devuelve
            # `almacen.extension_de` en una subida real. Sin el punto el archivo
            # se llamaba «…f9aa7pdf», el servidor lo entregaba como binario
            # genérico y el navegador lo descargaba en vez de abrirlo.
            archivo, url = almacen.guardar(contenido, ".pdf", almacen.DOCUMENTOS)
            db.add(EventDocument(
                event_id=evento.id,
                tipo="arriendo",
                nombre_original=f"permiso-{recinto.split(',')[0].lower().replace(' ', '-')}.pdf",
                url=url,
                archivo=archivo,
            ))
        creados += 1

    db.commit()
    return creados


def _crear_usuario(db, *, username, email, nombre, apellido, cuerpo_rut, clave_hash, **extra) -> User:
    """Crea un usuario si no existe ya con ese email, y lo devuelve."""
    ya = db.query(User).filter(User.email == email).first()
    if ya:
        return ya
    u = User(
        username=username, email=email, first_name=nombre, last_name=apellido,
        rut=rut_con_digito_verificador(cuerpo_rut), hashed_password=clave_hash,
        is_active=True, terms_accepted=True, email_verified=True,
        **{"is_admin": False, "is_organizer": False, "documents_verified": False, **extra},
    )
    db.add(u)
    return u


DESCRIPCION_POR_TIPO = {
    "municipio": "Departamento de cultura y eventos de la municipalidad.",
    "corporacion": "Corporación cultural sin fines de lucro: teatro, música y talleres abiertos.",
    "productora": "Productora de conciertos y eventos en la Región Metropolitana.",
    "colectivo": "Colectivo de vecinos que organiza ferias y actividades en el espacio público.",
}


def sembrar_organizadores_historicos(db) -> list[User]:
    """
    Los 8 organizadores que hicieron el histórico.

    Van aparte de los del perfil mínimo porque **el pasado es de la ciudad, no de
    ellos**: si los ~280 eventos del histórico cayeran sobre la organizadora del
    perfil mínimo, su perfil pasaría de 12 eventos a 295 y dejaría de ser el caso
    pequeño que se sembró para probar.
    """
    clave = get_password_hash(CLAVE_DE_DESARROLLO)
    creados = []
    for i, o in enumerate(ORGANIZADORES_HISTORICOS):
        slug = f"org{i + 1}"
        creados.append(_crear_usuario(
            db,
            username=slug,
            email=f"{slug}@eventus.cl",
            nombre=o["nombre"].split()[0],
            apellido=" ".join(o["nombre"].split()[1:])[:50] or "Org",
            cuerpo_rut=15000000 + i * 111111,
            clave_hash=clave,
            is_organizer=True,
            documents_verified=o["acreditado"],
            plan=o["plan"],
            organization_name=o["nombre"],
            organization_type=o["tipo"],
            # Lo lee el equipo en Solicitudes: decía «organizador del histórico
            # sembrado», que es jerga nuestra a la vista.
            organization_description=DESCRIPCION_POR_TIPO[o["tipo"]],
        ))
    db.commit()
    print(f"  organizadores del histórico  {len(creados)}")
    return creados


def sembrar_organizadores_pequenos(db, azar) -> list[User]:
    """
    La cola larga de organizadores del plan gratuito.

    Son los que hacen que el inventario gratuito exista. Ver la nota de
    `NOMBRES_ORGANIZADORES_PEQUENOS` en `scripts/generador.py`: sin ellos el mapa
    salía casi entero destacado y la promesa de que pagar no compra existir se
    incumplía en la pantalla, aunque el código la respetara.
    """
    clave = get_password_hash(CLAVE_DE_DESARROLLO)
    creados = []
    for i in range(CANTIDAD_ORGANIZADORES_PEQUENOS):
        tipo = NOMBRES_ORGANIZADORES_PEQUENOS[i % len(NOMBRES_ORGANIZADORES_PEQUENOS)]
        lugar = APELLIDOS_ORGANIZADORES_PEQUENOS[
            (i // len(NOMBRES_ORGANIZADORES_PEQUENOS)) % len(APELLIDOS_ORGANIZADORES_PEQUENOS)
        ]
        creados.append(_crear_usuario(
            db,
            username=f"peq{i + 1:02d}",
            email=f"peq{i + 1:02d}@eventus.cl",
            nombre=tipo,
            apellido=lugar,
            cuerpo_rut=16000000 + i * 7919,
            clave_hash=clave,
            is_organizer=True,
            documents_verified=True,
            plan="gratis",
            organization_name=f"{tipo} {lugar}",
            organization_type="colectivo",
            organization_description=f"{tipo} {lugar} — organizador vecinal.",
        ))
    db.commit()
    print(f"  organizadores pequeños       {len(creados)} (plan gratuito)")
    return creados


NOMBRES_DE_PILA = [
    "Fernanda", "Joaquín", "Valentina", "Benjamín", "Catalina", "Tomás", "Javiera",
    "Diego", "Constanza", "Felipe", "Antonia", "Sebastián", "Martina", "Nicolás",
    "Francisca", "Cristóbal", "Daniela", "Vicente", "Isidora", "Rodrigo",
]
APELLIDOS_DE_ASISTENTES = [
    "Soto", "Muñoz", "Araya", "Pinto", "Contreras", "Sepúlveda", "Morales",
    "Rojas", "Díaz", "Espinoza", "Reyes", "Fuentes", "Valenzuela", "Tapia",
    "Castillo", "Lagos", "Carrasco", "Núñez", "Henríquez", "Bravo", "Olivares",
]


def _sin_tildes(texto: str) -> str:
    import unicodedata
    return "".join(
        c for c in unicodedata.normalize("NFD", texto) if unicodedata.category(c) != "Mn"
    )


def sembrar_asistentes_simulados(db, cuantos: int) -> list[User]:
    """
    Usuarios que solo asisten. Son los que generan el interés.

    Sin ellos no hay a quién atribuir un me gusta: la restricción de unicidad de
    `event_likes` es por (usuario, evento), así que un solo usuario no puede
    generar dos me gusta en el mismo evento. Sin varios asistentes, el conteo de
    interés de cada evento sería siempre 0 o 1.
    """
    clave = get_password_hash(CLAVE_DE_DESARROLLO)
    creados = []
    for i in range(cuantos):
        # Con nombre de persona: se llamaban «Asistente014 Simulado», y es lo que
        # firma las reseñas y las preguntas que se leen en la defensa. El correo
        # sigue siendo `asistenteNNN@`, que no sale en pantalla.
        nombre = NOMBRES_DE_PILA[i % len(NOMBRES_DE_PILA)]
        apellido = APELLIDOS_DE_ASISTENTES[(i * 5) % len(APELLIDOS_DE_ASISTENTES)]
        creados.append(_crear_usuario(
            db,
            username=f"{_sin_tildes(nombre)}.{_sin_tildes(apellido)}{i + 1}".lower(),
            email=f"asistente{i + 1:03d}@eventus.cl",
            nombre=nombre,
            apellido=apellido,
            cuerpo_rut=20000000 + i * 37,
            clave_hash=clave,
        ))
    db.commit()
    print(f"  asistentes simulados         {len(creados)}")
    return creados


def _elegir_organizador(organizadores, azar, cupos):
    """
    Elige quién publica, respetando el cupo de eventos activos de su plan.

    Solo hace falta al sembrar **futuros**: el límite es sobre eventos activos, y
    un evento pasado no lo es. Por eso el histórico se puede repartir entre todos
    y solo la siembra hacia adelante tiene que respetar el cupo.

    Sin esto la base quedaba con organizadores del plan gratuito con trece eventos
    activos, o sea un estado que las reglas del producto prohíben. Una demo que
    enseña un estado imposible es peor que una demo vacía: la primera pregunta que
    va a hacer alguien atento es por qué ese señor tiene trece.
    """
    disponibles = [o for o in organizadores if cupos.get(o.id, 0) != 0]
    if not disponibles:
        return None
    elegido = azar.uno(disponibles)
    if cupos.get(elegido.id) is not None:
        cupos[elegido.id] -= 1
    return elegido


def _sembrar_en_recinto(db, lugar, cuantos, categorias, organizadores, azar, hoy, futuros, cupos=None, ahora=None):
    """
    Siembra `cuantos` eventos en un recinto. Devuelve la lista de (evento, calidad).

    Los reparte por el año con un empujón al azar en vez de a intervalos exactos:
    doce eventos cada treinta días clavados se ven sembrados a la primera mirada.

    `calidad` sale de `calidad_para(lugar, categoria)` y **se devuelve, no se
    guarda**: es una variable latente. Se usa para generar las reseñas y el
    modelo no la ve nunca. Ver la cabecera de `scripts/generador.py`.
    """
    salida = []
    for i in range(cuantos):
        if futuros:
            # Los futuros se concentran cerca, no repartidos por cuatro meses.
            #
            # Es como se comporta una plataforma de eventos de verdad —mucho la
            # semana que viene y una cola fina más allá— y es lo que hace que la
            # ventana de dos semanas del mapa tenga algo que enseñar. Repartidos
            # uniformemente sobre 120 días, la pantalla principal salía con 9
            # eventos de los 79 sembrados y parecía vacía.
            dias = azar.entre(1, 21) if azar.siguiente() < 0.7 else azar.entre(22, 90)
        else:
            # Nada llega a menos de 20 días atrás, como en el prototipo: el
            # histórico no debe pisar la ventana reciente del calendario.
            avance = 20 + round((i / max(cuantos, 1)) * 340) + azar.entre(-5, 5)
            dias = -min(365, max(20, avance))
        proto_cat = azar.uno(lugar["cats"])
        categoria = categorias[CATEGORIA_DEL_PROTOTIPO[proto_cat]]
        calidad = calidad_para(lugar, proto_cat)
        hora = azar.uno(BOLSA_DE_FRANJAS)
        # La franja es hora de reloj de Santiago, no UTC. Se construye el día en
        # local y se convierte, en vez de sumar horas a un instante: sumar
        # `timedelta` cruza los cambios de horario de verano y mueve el evento una
        # hora sin que nadie lo pida. Ver `app/core/time.py`.
        dia_local = (hoy + timedelta(days=dias)).astimezone(ZONA_LOCAL)
        dia_local = hacia_el_finde(dia_local, f"{lugar['n']}|{i}|{futuros}")
        fecha = desde_local(dia_local.year, dia_local.month, dia_local.day, hora)
        publicado = publicado_de(fecha, len(salida) + cuantos, ahora)
        nombre = f"{azar.uno(NOMBRES[proto_cat])} · {dia_local.day} de {MESES[dia_local.month - 1]}"
        if cupos is not None:
            organizador = _elegir_organizador(organizadores, azar, cupos)
            if organizador is None:
                # Nadie con cupo: no se fuerza un estado ilegal, se siembra menos.
                break
        else:
            organizador = azar.uno(organizadores)
        # Destacado si su plan lo incluye; si no, una parte se pagó de a uno.
        destacado = (
            PLANES[organizador.plan]["destaca_eventos"]
            or azar.siguiente() < PROPORCION_DESTACADOS_SUELTOS
        )
        ev = Event(
            name=nombre,
            description=descripcion_de(nombre, categoria.name, lugar["n"]),
            date=fecha,
            location=lugar["n"],
            latitude=lugar["lat"],
            longitude=lugar["lng"],
            max_attendees=azar.uno(lugar.get("aforos") or AFOROS),
            **precio_de(lugar["n"], f"{i}|{futuros}|{nombre}"),
            category_id=categoria.id,
            organizer_id=organizador.id,
            # Ver la nota del otro constructor. `i` es el índice dentro del recinto,
            # así que dos eventos seguidos del mismo sitio no llevan la misma variante.
            image_url=portada_de(categoria.id, i),
            destacado=destacado,
            # Publicado, no borrador.
            #
            # El defecto del modelo es `borrador` a propósito —un `Event(...)`
            # construido en cualquier sitio no debe entrar al mapa sin pasar por
            # nada— así que aquí hay que decirlo explícito. Y hay que decirlo:
            # sin esto la siembra dejaría 373 eventos invisibles y el mapa vacío,
            # que es lo que hace inútil una demo.
            #
            # Es una inconsistencia asumida: un evento publicado sin su permiso
            # adjunto. Son datos de demostración y no entregas de nadie. Lo que
            # sí pasa por la cola es todo lo que se cree desde la aplicación.
            estado=PUBLICADO,
            # Cuándo se publicó. Se deriva del índice y no se sortea: ninguna
            # cifra de interés se puede leer sin su ventana. Y nunca en el
            # futuro — ver `publicado_de` en el generador.
            created_at=publicado,
        )
        db.add(ev)
        salida.append((ev, calidad, publicado))
    return salida


def sembrar_eventos_del_generador(db, categorias, organizadores, azar, futuros: bool):
    """Siembra los 15 recintos con señal más los 15 sueltos de la cola larga."""
    hoy = utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    sembrados = []
    ahora = utcnow()
    # Los futuros respetan el cupo de cada plan; los pasados no lo necesitan.
    cupos = None
    if futuros:
        cupos = {
            o.id: PLANES[o.plan]["eventos_activos"]  # None = sin límite
            for o in organizadores
        }
    for lugar in LUGARES_HISTORICOS:
        cuantos = lugar["por_ano"] if not futuros else max(1, lugar["por_ano"] // 5)
        sembrados += _sembrar_en_recinto(
            db, lugar, cuantos, categorias, organizadores, azar, hoy, futuros, cupos, ahora)
    for suelto in SUELTOS:
        # La cola larga no tiene afinidad con nada: un sitio donde se hizo algo
        # una vez no ha demostrado que sirva para eso. Sus categorías sí vienen
        # del catálogo: lo que se hace en la Vega Central es comida.
        lugar = {**suelto, "afines": [],
                 "calidad": azar.entre(30, 46) / 10}
        sembrados += _sembrar_en_recinto(
            db, lugar, azar.entre(1, 3), categorias, organizadores, azar, hoy, futuros, cupos, ahora)
    db.commit()
    etiqueta = "futuros" if futuros else "pasados"
    print(f"  eventos {etiqueta:8}             {len(sembrados)}")
    return sembrados


def repartir_gustos(asistentes, categorias, azar) -> dict:
    """
    Un perfil de gustos para cada persona: `{user_id: {category_id: peso}}`.

    ------------------------------------------------------------------
    Por qué hizo falta, medido el 24 de agosto de 2026
    ------------------------------------------------------------------
    El reparto de interés era `asistentes[:interesados]`, o sea **siempre el
    prefijo de la misma lista**. Las consecuencias, contadas sobre la base
    sembrada y no supuestas:

      - Solo **15 de 112 cuentas** tenían una sola interacción. Con 40 asistentes
        y un máximo de `int(40 * 1,0 * 0,40) = 16` por evento, las otras 24 nunca
        salían del prefijo. Y `asistente@eventus.cl` —la cuenta con la que se
        entra a mirar la app— tenía **una**.
      - Las 15 tenían **exactamente el mismo orden de gustos**: Música >
        Gastronomía > Arte y Cultura > Deportes > Tecnología. Que es, letra por
        letra, la distribución del catálogo (117, 90, 66, 62, 34). Lógico: si a
        quién le toca no depende de la categoría, lo que cada uno acumula es la
        forma del catálogo.

    O sea que **preferencia por persona no existía**. Lo que parecía «a ésta le
    gusta la música» era «hay más eventos de música».

    Y eso rompe dos cosas distintas:

      1. **El recomendador.** Deduciendo los intereses del comportamiento, el
         pop-up diría «Música está entre tus intereses» a las 112 personas. Eso no
         es una recomendación, es la moda del catálogo con otro nombre.
      2. **El modelo por usuario de la semana 9.** Un modelo entrenado sobre esto
         solo puede aprender la tasa base de cada categoría, y cualquier métrica
         saldría indistinguible de «predice siempre Música». No se notaría hasta
         tenerlo entrenado, y entonces nadie sabría si es el modelo o los datos —
         que es exactamente el fallo que ya se corrigió una vez con las fechas de
         las interacciones.

    Lo que **sí** funcionaba y no se toca: el interés **por evento**, que lo mueve
    la calidad del recinto. Ésa es la señal que el modelo de la semana 7 tiene que
    recuperar y sigue intacta — este cambio decide *quién* se interesa, no
    *cuántos*.

    ------------------------------------------------------------------
    Cómo se reparten
    ------------------------------------------------------------------
    Una o dos categorías favoritas con peso alto, y el resto con un peso bajo pero
    **no nulo**. Que no sea nulo importa: nadie va solo a una clase de cosa, y con
    ceros el modelo tendría una separación perfecta que no se parece a ninguna
    persona real — el mismo razonamiento por el que el suelo de calidad no se
    resta.
    """
    # `sembrar_categorias` devuelve `{nombre: Category}`, no una lista.
    ids = [c.id for c in categorias.values()]
    perfiles = {}
    for a in asistentes:
        # Dos favoritas para la mayoría y una para el resto: hay gente de una sola
        # cosa, y una base donde todos tienen exactamente dos aficiones es tan
        # artificial como una donde todos tienen las mismas.
        cuantas = 2 if azar.siguiente() < 0.7 else 1
        favoritas = set()
        while len(favoritas) < min(cuantas, len(ids)):
            favoritas.add(ids[azar.entre(0, len(ids) - 1)])
        perfiles[a.id] = {
            cid: (0.75 + azar.siguiente() * 0.25) if cid in favoritas
            else (0.05 + azar.siguiente() * 0.15)
            for cid in ids
        }
    return perfiles


def _quienes_se_interesan(asistentes, perfiles, category_id, cuantos, azar):
    """
    Quiénes se interesan por un evento de esta categoría.

    `cuantos` lo decide la calidad del recinto y no se toca aquí: el tamaño de la
    muestra sigue siendo la señal del modelo de la semana 7. Lo que cambia es
    **quién** entra, que ahora depende de su afinidad con la categoría y de un
    sorteo, en vez de su posición en una lista.

    Se ordena por `afinidad × azar` y se corta. No es un muestreo ponderado
    exacto, y no hace falta que lo sea: lo que hace falta es que quien tiene la
    música entre sus favoritas aparezca mucho más en los eventos de música, y que
    aun así aparezca de vez en cuando en los de deporte.
    """
    puntuados = sorted(
        asistentes,
        key=lambda a: perfiles.get(a.id, {}).get(category_id, 0.1) * (0.2 + azar.siguiente()),
        reverse=True,
    )
    return puntuados[:cuantos]


def _texto_de_resena(nota: int, azar, categoria: str | None = None) -> str | None:
    """
    La frase de una reseña, coherente con su nota y con lo que era el evento.

    Una reseña de 5 estrellas que dice «faltó señalización» es ruido, no matiz: el
    extractor contaría una queja donde la persona estaba contenta, y el bloque de
    aspectos diría lo contrario de la nota media que tiene justo encima.

    Las mixtas van solo en el 3, que es donde de verdad viven: «buen sonido, pero
    la fila larga» es exactamente una experiencia de tres estrellas, y además es el
    caso que ejercita los marcadores de contraste del extractor — sin ninguna, esa
    parte del código no se probaría nunca.

    Un 70 % lleva texto. Era el 55 %, y al cortar por zona **y** categoría quedaban
    tan pocas que «lo que dijo la gente» casi nunca llegaba al mínimo de cinco
    para resumir. Sigue habiendo reseñas mudas, que es lo que pasa de verdad.
    """
    if azar.siguiente() > 0.70:
        return None
    propias = RESENAS_POR_CATEGORIA.get(categoria, {})
    if nota >= 4:
        return azar.uno(RESENAS_POSITIVAS + propias.get("positivas", []))
    if nota <= 2:
        return azar.uno(RESENAS_NEGATIVAS + propias.get("negativas", []))
    return azar.uno(RESENAS_MIXTAS + propias.get("mixtas", []))


def sembrar_comentarios(db, sembrados, asistentes, azar) -> int:
    """
    Las preguntas de logística, fechadas **antes** de su evento.

    Es lo que alimenta el bloque de preguntas repetidas de la evaluación, y la
    fecha no es un detalle: desde el 25 de agosto el servidor rechaza comentar un
    evento que ya ocurrió, así que un comentario con fecha posterior sería un
    estado que la aplicación no puede producir. La siembra escribe directo en la
    base, o sea que puede crear estados imposibles si nadie lo cuida.

    Se siembran **grupos enteros** de un mismo tema y no preguntas sueltas: el
    valor de este bloque es decir «esto lo preguntó mucha gente», y con una
    pregunta por tema nunca habría nada que agrupar.
    """
    n = 0
    for ev, _calidad, _publicado in sembrados:
        cuantos_temas = azar.entre(0, 3)
        if cuantos_temas == 0:
            continue
        fecha_evento = as_aware(ev.date)
        for _ in range(cuantos_temas):
            grupo = azar.uno(PREGUNTAS_SEMBRADAS)
            # Entre dos y todas las variantes del tema: así unos eventos tienen un
            # grupo apretado y otros uno flojo, que es lo que pasa de verdad.
            cuantas = azar.entre(2, len(grupo))
            for texto in grupo[:cuantas]:
                autor = azar.uno(asistentes)
                # Entre 1 y 30 días antes del evento, nunca después.
                cuando = fecha_evento - timedelta(days=azar.entre(1, 30),
                                                  hours=azar.entre(0, 23))
                db.add(Comment(user_id=autor.id, event_id=ev.id,
                               content=texto, created_at=cuando))
                n += 1
    db.commit()
    return n


def enriquecer_para_la_demo(db, del_minimo, asistentes, azar) -> None:
    """
    Garantiza que los eventos pasados de la cuenta de demostración tengan texto
    suficiente para que la evaluación **se pueda mirar**.

    Sin esto la siembra deja el volumen al azar, y el azar no basta: hacen falta 5
    reseñas con texto para que el bloque de aspectos se atreva a resumir
    (`MINIMO_PARA_RESUMIR`), y con el 35% de reseñas y el 55% de texto salían dos
    eventos en toda la base — ninguno de `organizadora@eventus.cl`, que es la
    cuenta que CREDENCIALES.md manda usar.

    Es la misma lección de ayer con el panel del organizador: **la cuenta de la
    demo no puede ser la única sin datos.** Aquí se fuerza el caso, y se fuerza
    solo en sus eventos, para no inflar el histórico que alimenta al modelo.

    Se siembran las tres polaridades a propósito —positivas, negativas y mixtas—
    porque un evento donde todo el mundo está contento no ejercita ni la ventana
    de negación ni los marcadores de contraste del extractor, y entonces la
    pantalla se ve bien el día que se prueba y se rompe el día que llega una
    queja.
    """
    pasados = [(e, c, p) for e, c, p in del_minimo if as_aware(e.date) < utcnow()]
    if not pasados:
        return

    # Quién reseñó ya qué, **consultado y no supuesto**: `sembrar_interes` acaba de
    # crear reseñas sobre estos mismos eventos, y `Review` tiene un único por
    # (usuario, evento). Sin mirarlo antes, la siembra revienta con un error de
    # integridad — que es lo correcto: la regla dice que una persona opina una vez.
    ids = [e.id for e, _c, _p in pasados]
    ya_resenaron = {
        (u, e) for u, e in db.query(Review.user_id, Review.event_id)
        .filter(Review.event_id.in_(ids)).all()
    }
    n_res = n_com = 0
    for ev, _calidad, _publicado in pasados:
        fecha = as_aware(ev.date)
        # Ocho reseñas con texto: por encima del mínimo de 5, con margen para que
        # el reparto de polaridades no deje ningún aspecto con una sola mención.
        for i, frase in enumerate(
            RESENAS_POSITIVAS[:4] + RESENAS_NEGATIVAS[:2] + RESENAS_MIXTAS[:2]
        ):
            # Se busca un autor que no haya opinado ya de este evento, en vez de
            # saltarse la reseña: saltándola, un evento cuyos asistentes ya
            # reseñaron se quedaría otra vez por debajo del mínimo, que es
            # justamente lo que esta función existe para evitar.
            autor = None
            for salto in range(len(asistentes)):
                candidato = asistentes[(i * 7 + ev.id + salto) % len(asistentes)]
                if (candidato.id, ev.id) not in ya_resenaron:
                    autor = candidato
                    break
            if autor is None:
                break
            ya_resenaron.add((autor.id, ev.id))
            # La nota acompaña al texto, no al revés: ver `_texto_de_resena`.
            nota = 5 if frase in RESENAS_POSITIVAS else (2 if frase in RESENAS_NEGATIVAS else 3)
            db.add(Review(user_id=autor.id, event_id=ev.id, rating=nota, texto=frase,
                          created_at=min(fecha + timedelta(days=azar.entre(1, 10)), utcnow())))
            n_res += 1

        # Y dos grupos completos de preguntas, para que el bloque de dudas
        # repetidas tenga algo que agrupar.
        for grupo in PREGUNTAS_SEMBRADAS[:2]:
            for j, texto in enumerate(grupo):
                autor = asistentes[(j * 5 + ev.id) % len(asistentes)]
                db.add(Comment(user_id=autor.id, event_id=ev.id, content=texto,
                               created_at=fecha - timedelta(days=azar.entre(2, 20))))
                n_com += 1

    db.commit()
    print(f"  demo enriquecida             {n_res} reseñas con texto · {n_com} preguntas "
          f"en {len(pasados)} eventos de organizadora@eventus.cl")


def sembrar_interes(db, sembrados, asistentes, azar, con_resenas: bool, perfiles=None):
    """
    El interés registrado: me gusta, guardados, RSVP y reseñas.

    **La calidad del recinto por categoría es lo que gobierna cuánta gente se
    interesa**, y ahí está la señal que el modelo tiene que recuperar: un evento
    de música en el Teatro Oriente (calidad 4,6) recibe mucho más interés que
    el mismo evento en el Gimnasio Municipal San Miguel (calidad 2,4).

    ------------------------------------------------------------------
    Las fechas de las interacciones no son «ahora», y eso es lo crítico
    ------------------------------------------------------------------
    `EventLike.created_at` y `SavedEvent.saved_at` tienen `server_default=now()`,
    así que si no se fijan explícitamente **todas** las interacciones quedan con
    la fecha de la siembra. Consecuencia medida el 23 de agosto: `interes_7d`
    —que mide los 7 días siguientes a la publicación del evento— salía **0 para
    casi todo el histórico**, porque las interacciones caían meses después de la
    ventana.

    O sea que el objetivo de entrenamiento del modelo habrían sido casi todos
    ceros, y eso no se nota hasta la semana 9, cuando el modelo no aprenda nada y
    nadie sepa si es el modelo o los datos.

    Aquí cada interacción se fecha dentro de la ventana del evento, y **una parte
    a propósito fuera**: el interés no se detiene al séptimo día, y si todo cayera
    dentro la ventana no distinguiría nada y daría igual no tenerla.

    El ruido de verdad —binomial negativa, fracasos, confusor, placebos— es de
    las semanas 7-9. Aquí solo hace falta que la señal exista y sea creíble.
    """
    ahora = utcnow()

    def cuando(publicado):
        """
        Cuándo interactuó esta persona: casi siempre dentro de los 7 días desde
        la publicación, y un 20% después. Nunca en el futuro.
        """
        if azar.siguiente() < 0.8:
            desfase = timedelta(hours=azar.entre(0, 7 * 24))
        else:
            desfase = timedelta(days=azar.entre(8, 60))
        return min(publicado + desfase, ahora)

    n_likes = n_guardados = n_rsvp = n_resenas = 0
    nombre_de_categoria = {c.id: c.name for c in db.query(Category).all()}
    for ev, calidad, publicado in sembrados:
        # La calidad (1 a 5) se traduce a fuerza del interés (0 a 1) sobre el
        # rango completo de la escala, y **no restando el suelo de 1,8**.
        #
        # Restando 1,8 salía cero exacto para las zonas fallidas: `AJENO` deja su
        # calidad clavada en ese suelo, así que 44 eventos quedaban con interés
        # 0,00 medido. Eso no se parece a una zona que funciona mal, se parece a
        # una zona que no existe — y encima hace el problema de ML artificialmente
        # fácil: separar «cero» de «siete» no tiene mérito, y un modelo que lo
        # logra no ha demostrado nada. Con este mapeo salen ~2 contra ~9, que es
        # una diferencia que hay que ganarse.
        fuerza = max(0.05, min(1.0, (calidad - 1.0) / 4.0))
        interesados = int(len(asistentes) * fuerza * (0.15 + azar.siguiente() * 0.25))
        # Quiénes, según sus gustos. Antes era `asistentes[:interesados]`, el
        # prefijo de la misma lista: ver la nota de `repartir_gustos`.
        for a in _quienes_se_interesan(
            asistentes, perfiles or {}, ev.category_id, interesados, azar
        ):
            if azar.siguiente() < 0.75:
                db.add(EventLike(user_id=a.id, event_id=ev.id,
                                 created_at=cuando(publicado))); n_likes += 1
            if azar.siguiente() < 0.55:
                db.add(SavedEvent(user_id=a.id, event_id=ev.id,
                                  saved_at=cuando(publicado))); n_guardados += 1
            if azar.siguiente() < 0.45:
                # Una parte cancela, y la fila se queda: una cancelación es señal.
                estado = CANCELO if azar.siguiente() < 0.18 else DIJO_QUE_IBA
                db.add(Attendance(user_id=a.id, event_id=ev.id, estado=estado,
                                  created_at=cuando(publicado))); n_rsvp += 1
            if con_resenas and azar.siguiente() < 0.35:
                # La nota gira alrededor de la calidad del recinto, con ±1 de
                # dispersión: una calidad de 4,5 no significa que todos pongan 5.
                nota = round(calidad + (azar.siguiente() * 2 - 1))
                # Una reseña se escribe DESPUÉS del evento, no cuando se publica.
                # Fecharla en la ventana de publicación diría que alguien opinó de
                # algo que no había pasado.
                puntos = max(1, min(5, nota))
                db.add(Review(user_id=a.id, event_id=ev.id,
                              rating=puntos,
                              # ~70% con texto. El resto se quedan en estrellas, y
                              # no es pereza del generador: la propia pantalla dice
                              # que «el texto ayuda a que la reseña sirva de algo,
                              # pero no es obligatorio», así que una base donde
                              # todas lo tienen no se parece a la realidad — y de
                              # paso nunca se probaría el caso de la reseña muda.
                              texto=_texto_de_resena(
                                  puntos, azar, nombre_de_categoria.get(ev.category_id)),
                              created_at=min(as_aware(ev.date) + timedelta(days=azar.entre(1, 14)), ahora)))
                n_resenas += 1
    db.commit()
    print(f"  interés registrado           {n_likes} me gusta · {n_guardados} guardados · "
          f"{n_rsvp} RSVP · {n_resenas} reseñas")


def sembrar_operacion(db, categorias, usuarios, organizadores, asistentes, semilla: int) -> None:
    """
    El trabajo del día a día: lo que el panel del equipo tiene por delante.

    Hasta el 26 de noviembre de 2026 el panel salía casi vacío —un evento en
    revisión, ningún ticket, ningún pago—, y en la defensa hay cinco minutos para
    enseñar una aplicación que se usa, no una recién instalada. Daniel: «la idea
    es que simulemos un ambiente ya poblado». Todo lo de aquí se crea como lo
    crearía la aplicación (mismos estados, mismos textos de motivo), con fechas de
    los últimos días para que las colas digan «hace 2 días» y no «hace un momento».
    """
    from app.core import planes
    from app.models.pago import ANULADO, APROBADO, Pago, VENCIDO
    from app.models.pago import RECHAZADO as PAGO_RECHAZADO
    from app.models.support_ticket import SupportTicket, TicketPriority, TicketType

    azar = random.Random(semilla + 2)
    ahora = utcnow()
    hace = lambda dias, horas=0: ahora - timedelta(days=dias, hours=horas)  # noqa: E731
    camila = usuarios["organizadora@eventus.cl"]
    historicos, pequenos = organizadores[:8], organizadores[8:]

    def proximo(org):
        return (
            db.query(Event)
            .filter(Event.organizer_id == org.id, Event.estado == PUBLICADO,
                    Event.deleted_at.is_(None), Event.date > ahora)
            .order_by(Event.date)
            .first()
        )

    # Pequeños con un evento por venir: de ellos salen los reportes y las promociones.
    con_evento = [(o, e) for o in pequenos if (e := proximo(o)) is not None]

    # --- Eventos en revisión de otros organizadores -------------------------
    # De las dos cuentas Productora: los pequeños ya tienen su evento activo, que
    # es todo el cupo del plan gratuito.
    en_cola = _sembrar_en_revision(db, categorias, [
        dict(estado=EN_REVISION, nombre="Fiesta Costumbrista de Maipú", categoria="Familiar",
             dias=22, donde="Plaza Mayor de Maipú, Maipú", quien=historicos[0], entregado_hace=1),
        dict(estado=EN_REVISION, nombre="Ciclo de Jazz en Matucana", categoria="Música",
             dias=17, donde="Matucana 100, Estación Central", quien=historicos[1], entregado_hace=2),
        dict(estado=EN_REVISION, nombre="Corrida Nocturna del Parque Araucano", categoria="Deportes",
             dias=26, donde="Parque Araucano, Las Condes", quien=historicos[0], entregado_hace=3),
        dict(estado=EN_REVISION, nombre="Muestra de Cine Chileno al Aire Libre",
             categoria="Arte y Cultura", dias=34, donde="Parque Quinta Normal, Santiago",
             quien=historicos[1], entregado_hace=0),
    ], azar, variante=30)

    # --- Solicitudes de organizador -----------------------------------------
    clave = get_password_hash(CLAVE_DE_DESARROLLO)
    solicitudes = [
        ("trastienda", "Javiera", "Muñoz", "Compañía de Teatro La Trastienda", "colectivo",
         "Compañía de teatro independiente de Ñuñoa. Montamos obras para público "
         "familiar en centros culturales y plazas.", 1),
        ("unionrenca", "Pedro", "Saavedra", "Club Deportivo Unión Renca", "corporacion",
         "Club deportivo con 30 años en Renca. Organizamos campeonatos de fútbol y "
         "corridas familiares en el Cerro Renca.", 2),
        ("saboresdelsur", "Andrea", "Lagos", "Sabores del Sur Producciones", "empresa",
         "Productora de ferias gastronómicas con cocineras del sur de Chile.", 4),
    ]
    for i, (slug, nombre, apellido, org, tipo, descripcion, dias) in enumerate(solicitudes):
        _crear_usuario(
            db, username=slug, email=f"{slug}@eventus.cl", nombre=nombre, apellido=apellido,
            cuerpo_rut=17204000 + i * 30011, clave_hash=clave, is_organizer=True,
            organization_name=org, organization_type=tipo,
            organization_description=descripcion, created_at=hace(dias, 3 + i),
        )
    # Los que ya esperaban, con fecha: si no, la cola entera dice «hace un momento».
    pendiente = usuarios.get("pendiente@eventus.cl")
    if pendiente is not None:
        pendiente.created_at = hace(5, 2)
    for org in historicos:
        if not org.documents_verified:
            org.created_at = hace(400)
    db.commit()

    # --- Tickets de soporte -------------------------------------------------
    autor = lambda i: asistentes[(i * 11) % len(asistentes)]  # noqa: E731
    reportado = lambda i: con_evento[i][1].id if len(con_evento) > i else None  # noqa: E731
    con_ev = lambda org: (e.id if (e := proximo(org)) else None)  # noqa: E731
    de_musica = (
        db.query(Event)
        .filter(Event.category_id == categorias["Música"].id, Event.estado == PUBLICADO,
                Event.deleted_at.is_(None), Event.date > ahora,
                Event.organizer_id != camila.id)
        .order_by(Event.date)
        .first()
    )
    tickets = [
        # (tipo, prioridad, asunto, descripción, autor, contacto, evento, creado hace, resolución)
        (TicketType.FRAUD, TicketPriority.HIGH, "Piden transferencia para un evento gratis",
         "En el Instagram del evento piden transferir $5.000 para «asegurar cupo», pero "
         "aquí sale como gratis. No sé si es el mismo organizador o alguien que se hace "
         "pasar por él.", autor(0), None, reportado(0), 1, None),
        (TicketType.INAPPROPRIATE, TicketPriority.HIGH, "Comentario con insultos en un evento",
         "En las preguntas del evento hay un comentario que insulta a la banda. Lo vi "
         "anoche y sigue publicado.", autor(1), None, de_musica.id if de_musica else None, 2, None),
        (TicketType.TECHNICAL, TicketPriority.MEDIUM, "El mapa queda en gris en el celular",
         "Desde el teléfono (Android, Chrome) el mapa se queda gris y no aparecen los "
         "eventos. En el computador funciona bien.", autor(2), None, None, 3, None),
        (TicketType.ACCESS, TicketPriority.MEDIUM, "No puedo entrar en mi cuenta",
         "Me registré con el correo del trabajo y ya no tengo acceso a ese correo. "
         "Quiero cambiarlo para volver a entrar.", None, "c.mendez@ejemplo.cl", None, 1, None),
        (TicketType.TECHNICAL, TicketPriority.MEDIUM, "No encuentro mis eventos guardados",
         "Guardé varios eventos desde el celular y no sé dónde verlos después.", autor(3), None, None, 6, None),
        (TicketType.OTHER, TicketPriority.LOW, "Filtro por accesibilidad",
         "Sería útil poder filtrar eventos con acceso para silla de ruedas. Fui a uno y "
         "había solo escaleras.", autor(4), None, None, 4, None),
        # Resueltos: la nota es lo que queda de cómo se cerró.
        (TicketType.FRAUD, TicketPriority.HIGH, "Mismo evento publicado dos veces con otro precio",
         "Encontré el mismo evento dos veces, uno gratis y otro a $3.000.", autor(5), None,
         reportado(1), 12, "Era el mismo organizador con dos publicaciones. Se dio de baja "
         "la duplicada y se habló con él por teléfono."),
        (TicketType.INAPPROPRIATE, TicketPriority.HIGH, "La portada no corresponde al evento",
         "La foto del evento es de otro lugar, no del recinto donde se hace.", autor(6), None,
         con_ev(historicos[6]), 9, "Se revisó: la foto es del recinto, tomada desde otro "
         "ángulo. No se retira."),
        (TicketType.TECHNICAL, TicketPriority.MEDIUM, "No puedo dejar una reseña",
         "El botón para opinar no aparece en un evento al que fui.", autor(7), None, None, 8,
         "El evento todavía no había terminado; las reseñas se abren después. Se le "
         "explicó por correo."),
        (TicketType.ACCESS, TicketPriority.MEDIUM, "No puedo entrar en mi cuenta",
         "Cambié de número y no recuerdo con qué correo me registré.", None,
         "rodrigo.pinto@ejemplo.cl", None, 15, "Se comprobó su RUT y se le indicó el "
         "correo de la cuenta."),
    ]
    for tipo, prioridad, asunto, texto, quien, contacto, evento_id, dias, resolucion in tickets:
        creado = hace(dias, azar.randint(1, 10))
        db.add(SupportTicket(
            user_id=quien.id if quien else None, contacto=contacto, ticket_type=tipo,
            priority=prioridad, subject=asunto, description=texto, event_id=evento_id,
            resolved=resolucion is not None, resolucion=resolucion, created_at=creado,
            resolved_at=creado + timedelta(days=1, hours=azar.randint(1, 8)) if resolucion else None,
        ))
    db.commit()

    # --- Pagos --------------------------------------------------------------
    # La cuenta de la demo pagó Productora hace 40 días y renovó en su última
    # semana: el plan vence en 20 días y la pantalla de Planes tiene historia.
    PROD, PROMO = planes.PRODUCTORA, planes.POR_EVENTO
    PRECIO_PROD, PRECIO_PROMO = planes.PRECIO_PRODUCTORA_MENSUAL_CLP, planes.PRECIO_POR_EVENTO_CLP
    promo_aprobada = con_evento[2] if len(con_evento) > 2 else (None, None)
    promo_anulada = con_evento[7] if len(con_evento) > 7 else (None, None)
    pagos = [
        # (quién, concepto, evento, monto, estado, hace días, tipo de pago, cuotas)
        (camila, PROD, None, PRECIO_PROD, PAGO_RECHAZADO, 41, "VD", 0),
        (camila, PROD, None, PRECIO_PROD, APROBADO, 40, "VD", 0),
        (camila, PROD, None, PRECIO_PROD, APROBADO, 12, "VN", 0),
        (historicos[0], PROD, None, PRECIO_PROD, APROBADO, 18, "VN", 0),
        (historicos[1], PROD, None, PRECIO_PROD, APROBADO, 25, "VC", 3),
        (historicos[4], PROMO, proximo(historicos[4]), PRECIO_PROMO, APROBADO, 6, "VD", 0),
        (promo_aprobada[0], PROMO, promo_aprobada[1], PRECIO_PROMO, APROBADO, 3, "VN", 0),
        (historicos[2], PROD, None, PRECIO_PROD, PAGO_RECHAZADO, 2, "VN", 0),
        (promo_anulada[0], PROMO, promo_anulada[1], PRECIO_PROMO, ANULADO, 1, None, 0),
        (con_evento[9][0] if len(con_evento) > 9 else None, PROMO, None, PRECIO_PROMO,
         VENCIDO, 5, None, 0),
    ]
    MOTIVOS = {
        PAGO_RECHAZADO: "El banco rechazó el pago. No se cobró nada.",
        ANULADO: "Anulaste el pago en Webpay. No se cobró nada.",
        VENCIDO: "Se acabó el tiempo para pagar. No se cobró nada.",
    }
    n_pagos = 0
    for quien, concepto, evento, monto, estado, dias, tipo_pago, cuotas in pagos:
        if quien is None:
            continue
        creado = hace(dias, azar.randint(1, 10))
        aprobado = estado == APROBADO
        db.add(Pago(
            orden_compra=f"EV{creado:%y%m%d}{azar.getrandbits(32):08X}",
            sesion=f"usuario-{quien.id}",
            token=f"{azar.getrandbits(256):064x}",
            user_id=quien.id, concepto=concepto, event_id=evento.id if evento else None,
            monto=monto, estado=estado, motivo=None if aprobado else MOTIVOS[estado],
            tarjeta=f"{azar.randint(0, 9999):04d}" if estado in (APROBADO, PAGO_RECHAZADO) else None,
            codigo_autorizacion=f"{azar.randint(0, 999999):06d}" if aprobado else None,
            tipo_pago=tipo_pago if estado in (APROBADO, PAGO_RECHAZADO) else None,
            cuotas=cuotas, created_at=creado,
            resuelto_at=creado + timedelta(minutes=azar.randint(1, 6)),
        ))
        if aprobado and concepto == PROMO and evento is not None:
            evento.destacado = True
        n_pagos += 1
    # Lo que esos pagos dejaron: un mes desde el primero, otro desde la renovación.
    camila.plan_hasta = hace(40) + timedelta(days=60)
    historicos[0].plan_hasta = hace(18) + timedelta(days=30)
    historicos[1].plan_hasta = hace(25) + timedelta(days=30)
    db.commit()

    # --- Interés en los próximos de la cuenta de la demo ----------------------
    # Al abrir uno en «Cómo van» se leía «2 lo guardaron · 1 dijo que iría»: un
    # evento sin público. Solo los próximos: los pasados son historia que lee el
    # recomendador, y esa no se toca.
    n_interes = 0
    proximos_de_camila = (
        db.query(Event)
        .filter(Event.organizer_id == camila.id, Event.estado == PUBLICADO,
                Event.deleted_at.is_(None), Event.date > ahora)
        .all()
    )
    for ev in proximos_de_camila:
        ya = {
            tabla: {u for (u,) in db.query(tabla.user_id).filter(tabla.event_id == ev.id)}
            for tabla in (EventLike, SavedEvent, Attendance)
        }
        publicado = as_aware(ev.created_at) if ev.created_at else hace(20)
        cuando = lambda: publicado + (ahora - publicado) * azar.random()  # noqa: E731
        metas = {EventLike: azar.randint(14, 24), SavedEvent: azar.randint(8, 15),
                 Attendance: min(azar.randint(9, 18), ev.max_attendees or 999)}
        for tabla, meta in metas.items():
            for a in azar.sample(asistentes, len(asistentes)):
                if len(ya[tabla]) >= meta:
                    break
                if a.id in ya[tabla]:
                    continue
                ya[tabla].add(a.id)
                if tabla is EventLike:
                    db.add(EventLike(user_id=a.id, event_id=ev.id, created_at=cuando()))
                elif tabla is SavedEvent:
                    db.add(SavedEvent(user_id=a.id, event_id=ev.id, saved_at=cuando()))
                else:
                    db.add(Attendance(user_id=a.id, event_id=ev.id, estado=DIJO_QUE_IBA,
                                      created_at=cuando()))
                n_interes += 1
    db.commit()

    abiertos = sum(1 for t in tickets if t[-1] is None)
    print(f"  operación del equipo         {en_cola} eventos en revisión · "
          f"{len(solicitudes)} solicitudes · {len(tickets)} tickets ({abiertos} abiertos) · "
          f"{n_pagos} pagos · {n_interes} interacciones más en los próximos de la demo")


def resumen(db) -> None:
    """Lo que quedó en la base, y comprobado leyéndola, no asumido."""
    from app.models.event import Event as E

    total = db.query(E).filter(E.deleted_at.is_(None)).count()
    futuros = db.query(E).filter(E.deleted_at.is_(None), E.date > utcnow()).count()
    print("\nEstado de la base:")
    print(f"  {db.query(Category).count()} categorías · {db.query(User).count()} usuarios · "
          f"{total} eventos vigentes ({futuros} futuros, {total - futuros} pasados)")
    admins = db.query(User).filter(User.is_admin.is_(True)).count()
    orgs = db.query(User).filter(User.is_organizer.is_(True)).count()
    acred = db.query(User).filter(
        User.is_organizer.is_(True), User.documents_verified.is_(True)
    ).count()
    print(f"  {admins} administrador · {orgs} organizadores "
          f"({acred} acreditado, {orgs - acred} pendiente)")
    productoras = db.query(User).filter(User.plan == "productora").count()
    destacados = db.query(E).filter(E.destacado.is_(True), E.deleted_at.is_(None)).count()
    print(f"  {productoras} en plan Productora · {destacados} de {total} eventos destacados "
          f"({destacados * 100 // max(total, 1)}%)")


def sembrar(perfil: str, reset: bool, semilla: int) -> int:
    if perfil not in PERFILES:
        print(f"Perfil desconocido: {perfil}. Opciones: {', '.join(PERFILES)}")
        return 2

    if reset:
        print("Reiniciando la base (drop_all + create_all)...")
        reiniciar_base()
    else:
        Base.metadata.create_all(bind=engine)

    db = SessionLocal()
    try:
        print(f"\nPerfil «{perfil}», semilla {semilla}:")
        # `minimo` va con `random.Random`, que es suficiente para 12 eventos.
        # Del generador portado en adelante se usa `Azar`, que es la recurrencia
        # explícita del prototipo.
        categorias = sembrar_categorias(db)

        # Las portadas, antes de los eventos: se necesitan para asignarlas.
        #
        # Se limpian y se vuelven a escribir en cada siembra. `limpiar()` filtra por
        # el prefijo `cat-`, así que no toca las imágenes que se hayan subido de
        # verdad probando — eso no se recupera.
        portadas.limpiar()
        RUTAS_DE_PORTADA.update(portadas.generar(categorias))
        usuarios = sembrar_usuarios(db)
        del_minimo = sembrar_eventos(db, categorias, usuarios, random.Random(semilla))
        sembrar_estados_de_revision(
            db, categorias, usuarios, random.Random(semilla + 1))

        if perfil in ("demo", "historico"):
            azar = Azar(semilla)
            organizadores = sembrar_organizadores_historicos(db)
            organizadores += sembrar_organizadores_pequenos(db, azar)
            asistentes = sembrar_asistentes_simulados(db, 40)

            # La cuenta con la que se entra a mirar la app **también** interactúa.
            #
            # `asistente@eventus.cl` tenía una sola interacción, así que quien
            # entraba con ella no tenía historial, no tenía intereses deducibles y
            # no veía el recomendador. Una demo en la que la cuenta de demo es la
            # única sin datos no demuestra nada.
            #
            # Se añade al final y no al principio: el reparto ya no depende de la
            # posición, pero dejarla delante en la lista invitaría a volver a
            # pensar que sí.
            asistente_de_demo = db.query(User).filter(
                User.email == "asistente@eventus.cl").first()
            if asistente_de_demo:
                asistentes = asistentes + [asistente_de_demo]

            # Los gustos, antes de sembrar cualquier interés: los futuros y los
            # pasados tienen que usar **los mismos**, o la misma persona tendría
            # una afición en su historial y otra en lo que viene.
            perfiles = repartir_gustos(asistentes, categorias, azar)

            futuros = sembrar_eventos_del_generador(
                db, categorias, organizadores, azar, futuros=True)
            # Los futuros no llevan reseñas: no se puede opinar de algo que no
            # ha pasado. Es la misma regla que hace que el sello «Asistió» no se
            # pueda declarar.
            sembrar_interes(db, futuros, asistentes, azar, con_resenas=False,
                            perfiles=perfiles)

            # Y los doce del perfil mínimo, que hasta ahora **no recibían nada**.
            #
            # Es la razón de que el panel del organizador saliera vacío con
            # `organizadora@eventus.cl`, que es justo la cuenta que CREDENCIALES.md
            # manda usar para probar lo de organizar: sus eventos existían, se veían
            # en el mapa, y no tenían un solo me gusta ni un guardado. Una pantalla
            # de métricas demostrada con la cuenta de demo en cero no demuestra nada.
            #
            # Los pasados llevan reseñas y los futuros no, por la misma regla que el
            # resto: no se puede opinar de algo que todavía no ha ocurrido.
            #
            # `as_aware` y no `e.date` a secas: SQLite devuelve las fechas **sin
            # zona horaria** aunque se guarden con ella, así que comparar contra
            # `utcnow()` —que sí la lleva— lanza. Es el mismo fallo de §3.2 que
            # PostgreSQL hará visible en la semana 6, y la herramienta para
            # esquivarlo ya existe desde la semana 1.
            ahora_ = utcnow()
            pasados_del_minimo = [t for t in del_minimo if as_aware(t[0].date) < ahora_]
            futuros_del_minimo = [t for t in del_minimo if as_aware(t[0].date) >= ahora_]
            sembrar_interes(db, futuros_del_minimo, asistentes, azar,
                            con_resenas=False, perfiles=perfiles)
            sembrar_interes(db, pasados_del_minimo, asistentes, azar,
                            con_resenas=True, perfiles=perfiles)

            # Las preguntas, sobre TODOS los del perfil mínimo. También sobre los
            # futuros: un evento que aún no ocurre es justo donde la gente
            # pregunta, y es lo que hace que la ficha tenga comentarios que leer.
            n_com = sembrar_comentarios(db, del_minimo, asistentes, azar)
            print(f"  comentarios (preguntas)      {n_com}")
            enriquecer_para_la_demo(db, del_minimo, asistentes, azar)
            sembrar_operacion(db, categorias, usuarios, organizadores, asistentes, semilla)

        if perfil == "historico":
            pasados = sembrar_eventos_del_generador(
                db, categorias, organizadores, azar, futuros=False)
            sembrar_interes(db, pasados, asistentes, azar, con_resenas=True,
                            perfiles=perfiles)
            # Sobre una parte del histórico, no sobre los 287: el bloque de
            # preguntas se demuestra con unos cuantos eventos bien poblados, y
            # sembrar tres mil comentarios solo hace la base más lenta de mirar.
            n_com = sembrar_comentarios(db, pasados[:40], asistentes, azar)
            print(f"  comentarios del histórico    {n_com}")

        resumen(db)
        return 0
    finally:
        db.close()


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Siembra datos de Eventus con semilla fija.",
        epilog="Ejemplo: python -m scripts.seed --perfil minimo --reset",
    )
    parser.add_argument("--perfil", default="minimo", choices=PERFILES,
                        help="profundidad de los datos (por defecto: minimo)")
    parser.add_argument("--reset", action="store_true",
                        help="BORRA todas las tablas y las vuelve a crear antes de sembrar")
    parser.add_argument("--semilla", type=int, default=SEMILLA_POR_DEFECTO,
                        help=f"semilla del azar (por defecto: {SEMILLA_POR_DEFECTO})")
    args = parser.parse_args()
    return sembrar(args.perfil, args.reset, args.semilla)


if __name__ == "__main__":
    sys.exit(main())
