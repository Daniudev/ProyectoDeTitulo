"""
Catálogos y azar del generador de datos, portados del prototipo.

Port de `Eventus.v0.1/Eventus/frontend/src/prototipo/datos.js:630-960`. Lo que
está aquí no son datos de relleno: es **la señal que el modelo de Machine
Learning tiene que recuperar**, y por eso se porta en vez de reinventarse.

------------------------------------------------------------------------
Qué señal hay sembrada, y por qué importa
------------------------------------------------------------------------
La afirmación que el recomendador tiene que ser capaz de descubrir por su cuenta,
sin que nadie se la diga, es esta:

    la música funciona en el eje centro-Ñuñoa
    la gastronomía funciona en las ferias de la periferia

Está sembrada en `LUGARES_HISTORICOS` a través de dos campos: `afines`, que dice
para qué categorías es bueno cada recinto, y `calidad`, que es la nota media que
van a tener sus reseñas. Un evento de una categoría que no es la del recinto sale
peor —eso es `AJENO`— y **ahí está toda la gracia**: si todo recinto bueno fuera
bueno para todo, la frase de arriba sería falsa en los datos y el modelo no podría
descubrirla porque no estaría.

Los tres últimos recintos son **zonas fallidas**: mucha actividad y malas reseñas.
Sin ellas el recomendador solo sabría premiar densidad, que es justo el error que
se quiere poder demostrar.

------------------------------------------------------------------------
La separación que hace válido todo el ejercicio
------------------------------------------------------------------------
`afinidad` y `calidad` son **latentes**: se usan para generar, y el modelo no las
recibe nunca como columna. Si `afinidad` entrara como variable de entrada, el
«modelo» sería una tabla de consulta y no habría nada demostrado. El modelo solo
verá categoría, celda, mes, día, franja, aforo, antelación y densidad histórica.

Es el punto 1 de las siete decisiones de §2.1 del plan maestro, y es el que no se
recorta ni aunque falte tiempo.

------------------------------------------------------------------------
El azar es el mismo método, pero NO la misma secuencia
------------------------------------------------------------------------
`Azar` usa la misma recurrencia y las mismas constantes que `datos.js`, pero
**produce números distintos**, y conviene saberlo antes de que alguien lo tome
por un fallo.

Comprobado ejecutando los dos el 23 de agosto de 2026: divergen desde el segundo
valor.

    JS      0.977482449719  0.482034206615  0.363267421892 ...
    Python  0.977482450650  0.509762799139  0.921842832548 ...

El motivo es que `semilla * 1103515245` llega a ~2,4·10^18, y JavaScript no tiene
enteros de 64 bits: todo son flotantes de doble precisión, exactos solo hasta
2^53 ≈ 9·10^15. **El generador del prototipo pierde precisión en cada
multiplicación.** Python usa enteros de precisión arbitraria, así que aquí la
aritmética es exacta y la secuencia es la correcta.

No se replica el error a propósito. Replicarlo solo tendría sentido si hiciera
falta paridad evento a evento con el prototipo, y no hace falta: lo que sí tiene
que dar exactamente lo mismo en los dos lenguajes es `geo.py` / `geo.js` —la
clave de celda de la rejilla— y eso es aritmética entera pequeña, con un test de
paridad dedicado en la semana 7 (§2.7 del plan).

Lo que sí se conserva es lo que importa: **dentro de Python, la misma semilla da
siempre los mismos datos.**
"""
from __future__ import annotations

# ---------------------------------------------------------------------------
# Azar reproducible
# ---------------------------------------------------------------------------

class Azar:
    """
    El generador congruencial lineal de `datos.js`, con aritmética exacta.

    Mismas constantes que el prototipo (1103515245, 12345, máscara de 31 bits) y
    misma recurrencia, pero **no la misma secuencia**: en Python los enteros son
    exactos y en JavaScript esa multiplicación pierde precisión. Ver la nota de
    la cabecera del módulo, con los dos primeros valores de cada uno.

    No se usa `random.Random` porque la recurrencia se quiere explícita y legible
    en tres líneas: es una de las cosas que hay que poder explicar en la defensa,
    y «usé la librería estándar» no explica por qué los datos son reproducibles.
    """

    def __init__(self, semilla: int = 20260805):
        self.semilla = semilla

    def siguiente(self) -> float:
        """Un flotante en [0, 1), como `azar()` en el prototipo."""
        self.semilla = (self.semilla * 1103515245 + 12345) & 0x7FFFFFFF
        return self.semilla / 0x7FFFFFFF

    def entre(self, a: int, b: int) -> int:
        """Un entero entre a y b, los dos incluidos."""
        return a + int(self.siguiente() * (b - a + 1))

    def uno(self, lista):
        """Un elemento de la lista."""
        return lista[int(self.siguiente() * len(lista))]


# ---------------------------------------------------------------------------
# El mapeo de categorías, que es la única traducción del port
# ---------------------------------------------------------------------------

# El prototipo tiene 6 categorías con ids 1-6; el proyecto de título tiene 8 con
# otros nombres. Esta tabla es la traducción, y está en un solo sitio para que
# cambiarla cueste una línea.
#
# `Teatro` (id 6) no existe como categoría propia en nuestras 8, y va a «Arte y
# Cultura» por decisión de Daniel del 23 de agosto: el teatro **es** artes
# escénicas, y una taxonomía que los separa está mintiendo sobre el dominio.
#
# Merece una nota porque los dos recintos de teatro son **el caso de soporte
# pobre sembrado a propósito** —hacen 3 y 1 evento al año— y eso es lo que
# permite enseñar la pantalla de «no hay historia suficiente para recomendar
# aquí», que es la que más credibilidad da.
#
# Ese caso **no se pierde con este mapeo**, y conviene entender por qué: el
# recomendador no predice por categoría, predice por **categoría × celda**. El
# Teatro Municipal sigue teniendo 4 observaciones de «Arte y Cultura» en su celda,
# aunque la categoría entera tenga 65 repartidas por la ciudad. O sea que el
# soporte pobre pasa de estar entre categorías a estar **dentro** de una, que es
# además la forma en que se da en la realidad.
#
# «Educación», «Negocios» y «Familiar» quedan casi sin recintos, y eso también
# sirve: son el extremo de pocas o ninguna observación, que el plan pide tener
# junto al de 3 y al de 30 (§2.1, punto 5: heterogeneidad del soporte).
CATEGORIA_DEL_PROTOTIPO = {
    1: "Música",
    2: "Deportes",
    3: "Arte y Cultura",
    4: "Gastronomía",
    5: "Tecnología",
    6: "Arte y Cultura",   # era «Teatro»: ver la nota de arriba
}


# ---------------------------------------------------------------------------
# Recintos
# ---------------------------------------------------------------------------
#
# Recintos que existen, con la coordenada de OpenStreetMap (comprobadas una a
# una el 21 de octubre de 2026). Hasta entonces el catálogo era el del
# prototipo, con parques y plazas genéricos, y no se creía: un concierto en la
# Plaza Ñuñoa o una feria de comida en el Parque Bustamante. El criterio, de
# Daniel: «las direcciones deben ser reales, de locales o lugares municipales o
# privados. No plazas, a menos que sea para ferias». Por eso las plazas
# que quedan solo hacen ferias.
#
# **Los nombres son reales; las afinidades y las notas las sembramos nosotros.**
# Que el Teatro Caupolicán sea bueno para la música es la señal que el modelo
# tiene que recuperar, no un dato sobre el Caupolicán. Un recinto real no vuelve
# verdadera una preferencia inventada, y eso va dicho en el informe.
#
# Al cambiarlos se conservó lo que hace funcionar el dataset: **la comuna** de
# cada uno —el centro es Santiago, Providencia y Ñuñoa, y ahí vive el confusor—
# y **su papel**, con las mismas `afines`, `por_ano` y `calidad`.
#
# Los campos:
#   `cats`    bolsa **con repetición** de la que sale la categoría de cada evento;
#             repetir un id es subirle el peso. Va con lo que de verdad se hace
#             ahí: un teatro no hace ferias de comida y una plaza no hace charlas
#             de tecnología.
#   `afines`  para qué categorías es bueno de verdad. Latente.
#   `por_ano` cuántos eventos hace al año.
#   `calidad` la nota media que tendrán sus reseñas. Latente.
#   `aforos`  bolsa de aforos. `None` es sin límite, lo que declara una feria al
#             aire libre. Antes el aforo se adivinaba por el nombre —«Teatro»,
#             «Parque»— y con nombres reales eso no aguanta: el Caupolicán es un
#             teatro de cuatro mil personas.
#   `ferias`  si hace ferias de comida aunque la gastronomía no sea lo suyo. Lo
#             usa el dataset de ML para el confusor, ver `GASTRONOMIA_EN_EL_CENTRO`.
_AFORO_ARENA = [1500, 3000, 3000]
_AFORO_FERIA_DE_BARRIO = [150, 300, 300, None, 400, 400, 800]
_AFORO_SALA_CHICA = [150, 400, 400]

LUGARES_HISTORICOS = [
    # Eje centro-Ñuñoa: aquí la música funciona. Señal sembrada.
    {"n": "Teatro Caupolicán, Santiago",                 "lat": -33.4562, "lng": -70.6492, "cats": [1, 1, 1, 1, 3],    "afines": [1],    "por_ano": 27, "calidad": 4.5, "aforos": [800, 1500, 1500, 3000, 3000]},
    {"n": "Teatro Oriente, Providencia",                 "lat": -33.4226, "lng": -70.6130, "cats": [1, 1, 1, 3],       "afines": [1],    "por_ano": 24, "calidad": 4.6, "aforos": [400, 800, 800, 1500]},
    {"n": "Teatro UC, Ñuñoa",                            "lat": -33.4548, "lng": -70.5944, "cats": [1, 1, 1, 3, 6],    "afines": [1],    "por_ano": 22, "calidad": 4.4, "aforos": [300, 400, 800, 800]},
    {"n": "Santander Arena, Santiago",                    "lat": -33.4627, "lng": -70.6619, "cats": [1, 1, 1, 2, 5],    "afines": [1],    "por_ano": 20, "calidad": 4.3, "aforos": _AFORO_ARENA},
    {"n": "Centro Cultural Estación Mapocho, Santiago",  "lat": -33.4322, "lng": -70.6546, "cats": [1, 1, 3, 3],       "afines": [1, 3], "por_ano": 18, "calidad": 4.3, "aforos": [300, None, 800, 1500, 1500, 3000], "ferias": True},
    {"n": "Estadio Nacional, Ñuñoa",                     "lat": -33.4644, "lng": -70.6106, "cats": [2, 2, 2, 1],       "afines": [2],    "por_ano": 16, "calidad": 4.2, "aforos": _AFORO_ARENA},
    {"n": "Centro Cultural Gabriela Mistral, Santiago",  "lat": -33.4393, "lng": -70.6399, "cats": [3, 3, 1, 6],       "afines": [3],    "por_ano": 20, "calidad": 4.4, "aforos": [150, 400, 400, 800, None], "ferias": True},

    # Gastronomía de la periferia: tres ferias en plaza y un restaurante de comida
    # chilena con peñas. Aquí funciona la gastronomía. La otra señal.
    {"n": "Plaza Mayor de Maipú, Maipú",                 "lat": -33.5098, "lng": -70.7564, "cats": [4, 4, 4, 4, 3],    "afines": [4],    "por_ano": 23, "calidad": 4.5, "aforos": _AFORO_FERIA_DE_BARRIO},
    {"n": "Chilenazo, La Florida",                       "lat": -33.5367, "lng": -70.5931, "cats": [4, 4, 4, 1],       "afines": [4],    "por_ano": 21, "calidad": 4.4, "aforos": [80, 150, 150, 300, 400]},
    {"n": "Plaza Manuel Rodríguez, Puente Alto",         "lat": -33.6095, "lng": -70.5755, "cats": [4, 4, 4, 1],       "afines": [4],    "por_ano": 19, "calidad": 4.3, "aforos": _AFORO_FERIA_DE_BARRIO},
    {"n": "Plaza de Armas de San Bernardo, San Bernardo","lat": -33.5923, "lng": -70.7045, "cats": [4, 4, 4, 3],       "afines": [4],    "por_ano": 15, "calidad": 4.2, "aforos": _AFORO_FERIA_DE_BARRIO},

    # Soporte pobre a propósito: cuatro eventos al año entre los dos. Es el caso
    # que hace falta para poder enseñar «no hay historia suficiente aquí».
    {"n": "Teatro Municipal de Santiago, Santiago",      "lat": -33.4412, "lng": -70.6476, "cats": [6],                "afines": [6],    "por_ano": 3,  "calidad": 4.6, "aforos": _AFORO_SALA_CHICA},
    {"n": "Teatro Gimnasio Municipal de Macul, Macul",   "lat": -33.4846, "lng": -70.5977, "cats": [6],                "afines": [6],    "por_ano": 1,  "calidad": 4.0, "aforos": _AFORO_SALA_CHICA},

    # Zonas fallidas: mucha actividad y malas reseñas. Aquí no hay nada afín, y
    # son la razón de que el recomendador no pueda limitarse a premiar densidad.
    {"n": "Centro Cultural de Quilicura, Quilicura",     "lat": -33.3665, "lng": -70.7310, "cats": [5, 5, 1, 3],       "afines": [],     "por_ano": 17, "calidad": 2.3, "aforos": [80, 150, 150, 300, 400]},
    {"n": "Gimnasio Municipal San Miguel, San Miguel",   "lat": -33.4897, "lng": -70.6604, "cats": [1, 2, 2],          "afines": [],     "por_ano": 14, "calidad": 2.4, "aforos": [400, 800]},
    {"n": "Centro Cultural Chimkowe, Peñalolén",         "lat": -33.4771, "lng": -70.5412, "cats": [3, 3, 4],          "afines": [],     "por_ano": 13, "calidad": 2.6, "aforos": [400, 800]},
]

# La cola larga: sitios donde se hizo algo una vez y no volvió a pasar.
#
# Sin ella, cada celda de la rejilla tendría un recinto recurrente y el caso «no
# hay ningún sitio con nombre por aquí» no aparecería nunca. No tienen afinidad
# con nada —un sitio donde se hizo algo una vez no ha demostrado que sirva—, pero
# sí tienen **lo que se hace ahí**: antes cualquiera podía recibir cualquier
# categoría, y así salía un concierto en la Vega Central.
SUELTOS = [
    {"n": "Cerro Renca, Renca",                               "lat": -33.3906, "lng": -70.7110, "cats": [2],       "aforos": [None, 150, 300]},
    {"n": "Parque Quinta Normal, Santiago",                   "lat": -33.4410, "lng": -70.6838, "cats": [3, 4],    "aforos": [None, 300, 800]},
    {"n": "Parque Araucano, Las Condes",                      "lat": -33.4025, "lng": -70.5742, "cats": [2, 4],    "aforos": [None, 300, 800]},
    {"n": "Parque Bicentenario, Vitacura",                    "lat": -33.4006, "lng": -70.6025, "cats": [4, 1],    "aforos": [None, 800, 1500]},
    {"n": "Matucana 100, Estación Central",                   "lat": -33.4453, "lng": -70.6799, "cats": [3, 1],    "aforos": [150, 400]},
    {"n": "Vega Central, Recoleta",                           "lat": -33.4292, "lng": -70.6493, "cats": [4],       "aforos": [None, 150, 300]},
    {"n": "Parque Bicentenario de Cerrillos, Cerrillos",      "lat": -33.4940, "lng": -70.6998, "cats": [1, 2],    "aforos": [None, 1500, 3000]},
    {"n": "Plaza de La Cisterna, La Cisterna",                "lat": -33.5349, "lng": -70.6645, "cats": [4, 3],    "aforos": _AFORO_FERIA_DE_BARRIO},
    {"n": "Espacio Riesco, Huechuraba",                       "lat": -33.3840, "lng": -70.6216, "cats": [5, 4, 1], "aforos": [800, 1500, 3000]},
    {"n": "Medialuna de Chacabuco, Colina",                   "lat": -33.0157, "lng": -70.6970, "cats": [2],       "aforos": [300, 800]},
    {"n": "Plaza de Armas de Talagante, Talagante",           "lat": -33.6642, "lng": -70.9281, "cats": [4, 3],    "aforos": _AFORO_FERIA_DE_BARRIO},
    {"n": "Plaza de Armas de San José de Maipo, San José de Maipo", "lat": -33.6404, "lng": -70.3529, "cats": [4, 2], "aforos": _AFORO_FERIA_DE_BARRIO},
    {"n": "Hipódromo Chile, Independencia",                   "lat": -33.4042, "lng": -70.6665, "cats": [2, 4],    "aforos": [800, 1500]},
    {"n": "Parque Padre Hurtado, La Reina",                   "lat": -33.4318, "lng": -70.5464, "cats": [2, 4, 1], "aforos": [None, 300, 800]},
    {"n": "Centro Cultural de San Joaquín, San Joaquín",      "lat": -33.5107, "lng": -70.6241, "cats": [3, 5],    "aforos": [80, 150, 300]},
]

# Penalización de una categoría ajena al recinto.
#
# La calidad es del recinto **por categoría**, no del recinto a secas. Medido en
# el prototipo: con una sola calidad por recinto, la Plaza de Puente Alto
# —sembrada como plaza gastronómica— salía con Música 4,8, o sea igual que el
# Parque Bustamante. Eso borra la señal entera.
AJENO = 1.5


def calidad_para(lugar: dict, categoria: int) -> float:
    """La nota media que tendrán las reseñas de un evento de esa categoría ahí."""
    if categoria in lugar["afines"]:
        return lugar["calidad"]
    return max(1.8, lugar["calidad"] - AJENO)


# ---------------------------------------------------------------------------
# Nombres, franjas y organizadores
# ---------------------------------------------------------------------------

# Nombres por categoría del prototipo, para que el histórico no sea «Evento 214».
NOMBRES = {
    1: ["Ciclo de música en vivo", "Tocata de barrio", "Festival de bandas locales",
        "Noche de cumbia", "Concierto al aire libre"],
    2: ["Torneo de barrios", "Corrida familiar", "Copa municipal",
        "Encuentro deportivo", "Campeonato de baby fútbol"],
    3: ["Feria de oficios", "Muestra de artes visuales", "Cine al aire libre",
        "Encuentro de lectura", "Taller abierto"],
    4: ["Feria gastronómica", "Encuentro de food trucks", "Fiesta de la cosecha",
        "Ruta de sabores", "Cata de productores"],
    5: ["Encuentro de tecnología", "Hackathon abierto", "Feria de robótica",
        "Charlas de desarrollo", "Taller de datos"],
    6: ["Temporada de teatro", "Montaje independiente", "Ciclo de dramaturgia chilena",
        "Función familiar"],
}

MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio",
         "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]

# Las franjas horarias, que son uno de los mandos del recomendador.
#
# Se siembran **desiguales** a propósito: si todo ocurriera de noche, el mando de
# franja no distinguiría nada y la pantalla prometería una precisión que los datos
# no tienen. El peso es la frecuencia relativa.
FRANJAS = [(11, 3), (17, 4), (20, 5)]
BOLSA_DE_FRANJAS = [hora for hora, peso in FRANJAS for _ in range(peso)]

# Quiénes organizaron el histórico.
#
# Van aparte de los organizadores sembrados a mano porque **el pasado es de la
# ciudad, no de ellos**: si los ~280 eventos cayeran sobre la organizadora del
# perfil mínimo, su perfil pasaría de 12 eventos a 295 y dejaría de ser el caso
# que se sembró para probar.
#
# Desiguales en tipo y en acreditación a propósito: un municipio y un colectivo
# sin acreditar no son lo mismo, y el modelo tiene una variable de calidad latente
# del organizador que necesita variedad para significar algo.
#
# El `plan` va con lo que cada uno es, no repartido al azar: un municipio que hace
# veinte eventos al año no cabe en el plan gratuito de un evento activo, y un
# colectivo que hace tres sí. Sembrar planes incoherentes con el volumen dejaría
# en la base estados que las reglas del producto no permiten —una cuenta gratuita
# con veinte eventos activos— y una demo que enseña un estado imposible es peor
# que una demo vacía.
#
# Dos de ocho en Productora. El número está calibrado hacia abajo a propósito: con
# tres salía el 50% de los eventos destacados, y con la mitad del mapa destacada el
# destacado no distingue nada. Con dos queda alrededor del 25%.
#
# Sigue siendo **generoso** frente a un freemium real, donde la oferta de pago
# suele ser el 5-20%. Es deliberado: en una demo hay que poder ver los dos estados
# sin ir a buscarlos. Conviene decirlo al presentar los datos en vez de dejar que
# alguien tome el 25% por una proyección de negocio, porque no lo es.
ORGANIZADORES_HISTORICOS = [
    {"nombre": "Municipalidad de Maipú",              "tipo": "municipio",   "acreditado": True,  "plan": "productora"},
    {"nombre": "Corporación Cultural de La Florida",  "tipo": "corporacion", "acreditado": True,  "plan": "productora"},
    {"nombre": "Productora Sur Sonoro",               "tipo": "productora",  "acreditado": True,  "plan": "gratis"},
    {"nombre": "Colectivo Plaza Viva",                "tipo": "colectivo",   "acreditado": False, "plan": "gratis"},
    {"nombre": "Municipalidad de Puente Alto",        "tipo": "municipio",   "acreditado": True,  "plan": "gratis"},
    {"nombre": "Red de Ferias Libres RM",             "tipo": "colectivo",   "acreditado": False, "plan": "gratis"},
    {"nombre": "Fundación Escena Abierta",            "tipo": "corporacion", "acreditado": True,  "plan": "gratis"},
    {"nombre": "Eventos Cordillera",                  "tipo": "productora",  "acreditado": False, "plan": "gratis"},
]

# Qué proporción de los eventos de un organizador del plan gratuito está
# destacada, o sea pagada de a uno. Es el camino de monetización más común —pagar
# por el evento que importa, no por una suscripción— y sin sembrarlo el destacado
# solo se vería en las cuentas Productora.
PROPORCION_DESTACADOS_SUELTOS = 0.08

# La cola larga de organizadores: colectivos, juntas de vecinos, un local, alguien
# que organiza una cosa al año.
#
# Existen porque **sin ellos el modelo de negocio no cuadra en los datos**. Con
# solo los ocho de arriba y un límite de un evento activo en el plan gratuito, las
# productoras acababan publicando el 84% de los eventos futuros y —como su plan
# destaca todo— el mapa salía casi entero destacado. La promesa de que pagar
# compra «antes y más arriba, nunca existir» se cumplía en el código y se
# incumplía en la pantalla.
#
# La ciudad real tiene ocho productoras y cientos de colectivos. El inventario
# gratuito es el que hace que la plataforma valga la pena para quien busca algo
# que hacer, y por tanto el que hace que la visibilidad se pueda vender. Es una
# conclusión del modelo de negocio que salió de sembrar los datos, no de pensarlo.
NOMBRES_ORGANIZADORES_PEQUENOS = [
    "Junta de Vecinos", "Colectivo", "Club Deportivo", "Centro Cultural",
    "Agrupación", "Taller", "Feria", "Escuela", "Biblioteca", "Peña",
]
APELLIDOS_ORGANIZADORES_PEQUENOS = [
    "Los Aromos", "Villa Bonita", "El Sauce", "Santa Julia", "Nuevo Amanecer",
    "La Pradera", "San Luis", "Los Nogales", "El Mirador", "Las Rosas",
    "Bellavista", "Chacabuco", "Lo Espejo", "El Bosque", "La Palma",
]
# Sesenta, y el número no es estético: es lo que hace que el inventario gratuito
# domine el mapa. Con 30 salía el 60% de los eventos futuros destacados, porque
# los organizadores gratuitos se agotan a un evento cada uno y el resto cae en las
# productoras, que no tienen tope. Para una ciudad como Santiago, sesenta
# organizadores vecinales sigue siendo una estimación conservadora.
CANTIDAD_ORGANIZADORES_PEQUENOS = 60

# Aforos posibles. `None` es aforo ilimitado, y tiene que existir en los datos
# porque es lo que declara una plaza abierta.
AFOROS = [None, 80, 150, 400, 800, 1500, 3000]


def antelacion_de(indice: int) -> int:
    """
    Cuántos días antes del evento se publicó.

    Se deriva del índice y **no se sortea**, igual que en el prototipo. El motivo
    ahí era que `Math.random()` daba una fecha distinta en cada render y las
    cifras bailaban al abrir y cerrar el panel; aquí es que ninguna cifra de
    interés se puede leer sin su ventana. Doce guardados en un evento publicado
    ayer y doce en uno publicado hace dos meses no son lo mismo, y sin la fecha de
    publicación el panel del organizador le haría tomar una decisión equivocada
    por culpa de la pantalla.
    """
    return 12 + (indice * 13) % 45


def publicado_de(fecha_evento, indice: int, ahora):
    """
    Cuándo se publicó el evento, sin publicarlo en el futuro.

    La guarda es la del prototipo y **no la porté la primera vez**, con una
    consecuencia visible: los eventos futuros quedaron con fecha de publicación
    posterior a hoy. Un evento del 20 de octubre menos 30 días de antelación se
    "publicó" el 20 de septiembre, que todavía no ha llegado.

    No es cosmético. `interes_7d` se mide en los 7 días siguientes a la
    publicación, así que una publicación futura deja una ventana que aún no ha
    empezado y el evento no puede tener interés medible. Y el panel del
    organizador enseñaría una fecha imposible.

    Un evento anunciado con mucha antelación se anunció **hace poco**, no en el
    futuro: es lo que pasa de verdad con un festival que se anuncia con un año de
    margen.
    """
    from datetime import timedelta

    publicado = fecha_evento - timedelta(days=antelacion_de(indice))
    if publicado > ahora:
        return ahora - timedelta(days=1 + (indice % 20))
    return publicado
