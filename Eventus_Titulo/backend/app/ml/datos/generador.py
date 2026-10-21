"""
El generador del dataset sintético: hace correr el mundo de `mundo.py`.

    python -m app.ml.datos.generador --semilla 42

Escribe tres archivos en `app/ml/datos/`:

    eventos_sinteticos.csv   lo observable — lo único que el modelo puede ver
    verdad_oculta.csv        lo latente — afinidad, calidad, mu sin ruido
    manifest.json            semilla, versión y hash de la configuración

------------------------------------------------------------------------------
Por qué son dos archivos y no uno con más columnas
------------------------------------------------------------------------------
Porque un archivo con las latentes dentro se entrena por accidente. Basta un
`df.drop(columns=[...])` al que se le olvide una, o un `select_dtypes` que
arrastre una columna numérica, y el modelo recibe la respuesta. Separados, para
entrenar sobre la verdad oculta hay que **abrir otro archivo a propósito**, que
es una cosa que no se hace sin querer.

`verdad_oculta.csv` tiene un solo consumidor legítimo: el oráculo B6, que es el
baseline que dice cuál es el mejor resultado alcanzable.

------------------------------------------------------------------------------
Cómo se produce cada cifra de interés
------------------------------------------------------------------------------
No se sortea un conteo. Se simula gente decidiendo, y el conteo es el resultado:

    para cada evento:
        para cada una de las 400 personas:
            probabilidad = gusto por la categoría
                         × cercanía (cae a la mitad cada 6 km)
                         × lo activa que es
                         × qué tan bueno es ese recinto PARA esa categoría
                         × estacionalidad del mes
                         × calidad del organizador
                         × tamaño del recinto
                         × «cuánta gente se enteró» (una gamma por evento)
            se sortea si le da like o lo guarda

    interes_7d = cuántas personas distintas lo hicieron

La gamma de la penúltima línea es lo que convierte el conteo en una **binomial
negativa**: una mezcla gamma-Poisson es exactamente eso. Sin ella los conteos
saldrían con la dispersión de una binomial, demasiado limpia, y el modelo
parecería mejor de lo que es.

------------------------------------------------------------------------------
Las trampas sembradas a propósito
------------------------------------------------------------------------------
1. **El confusor.** Los organizadores buenos hacen sus eventos en el centro, y
   los recintos del centro son más grandes. Así que el centro sale mejor en
   bruto **para todo**, incluida la gastronomía — que es la única categoría cuya
   afinidad está sembrada íntegramente fuera del centro. Un baseline que
   promedia por celda acaba recomendando el Santander Arena para una feria de
   comida.

   **Medido, y no salió como estaba escrito.** La versión original de esta nota
   decía «condicionando en aforo, la mejor zona es Maipú». Los datos dijeron que
   no: igualar el aforo reduce la ventaja del centro a menos de la mitad, pero no
   la borra, porque la otra mitad la pone la calidad del organizador y **eso el
   modelo no lo ve**. Se deja como salió porque es lo que pasa en cualquier
   recomendador construido sobre datos observacionales: condicionar en lo
   observable acerca a la verdad y no llega del todo. Está medido en
   `tests/test_dataset_sintetico.py`.
2. **El 10% de fracasos.** Eventos con interés casi nulo por razones que no
   están en ninguna columna. Son los que mantienen el R² lejos de 1 y hacen el
   número honesto.
3. **El cambio de régimen** en el último trimestre. Un split aleatorio lo
   atraviesa y hace parecer mejor al modelo de lo que es; el split temporal lo
   deja fuera del entrenamiento, que es donde tiene que estar.
4. **Las features placebo.** Tres columnas sin ningún efecto. Si alguna sube en
   la importancia por permutación, hay sobreajuste o hay fuga.
5. **El soporte desigual.** Los dos teatros siguen haciendo 3 y 1 evento al año
   aunque todo lo demás se escale: son el caso de «no hay historia suficiente
   para recomendar aquí», y escalarlos lo borraría.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
from dataclasses import asdict, dataclass, field
from datetime import date, datetime, timedelta
from pathlib import Path

from app.ml.datos.azar_continuo import gamma, normal
from app.ml.datos.catalogo import (
    BOLSA_DE_FRANJAS,
    CATEGORIA_DEL_PROTOTIPO,
    LUGARES_HISTORICOS,
    MESES,
    NOMBRES,
    SUELTOS,
    Azar,
    antelacion_de,
    calidad_para,
)
from app.ml.datos.mundo import (
    CUANTOS_USUARIOS,
    NOMBRE_DE_CATEGORIA,
    UsuarioSimulado,
    estacionalidad,
    generar_usuarios,
    organizadores_latentes,
)
from app.ml.geo import celda_de, distancia_km

VERSION_DEL_DATASET = "1.0"

CARPETA = Path(__file__).resolve().parent
ARCHIVO_EVENTOS = CARPETA / "eventos_sinteticos.csv"
ARCHIVO_VERDAD = CARPETA / "verdad_oculta.csv"
ARCHIVO_MANIFEST = CARPETA / "manifest.json"


# ---------------------------------------------------------------------------
# Configuración
# ---------------------------------------------------------------------------
@dataclass(frozen=True)
class Configuracion:
    """
    Todo lo que decide cómo sale el dataset, en un solo objeto.

    Se serializa entera al manifest y se le saca un hash. Así, dos datasets con
    el mismo hash son el mismo dataset, y uno con un hash distinto avisa de que
    algo cambió aunque la semilla sea la misma — que es el caso que de otra
    forma se descubre tarde y mal.
    """

    semilla: int = 42
    #: Hasta cuándo llega la historia. **Fija y no «hoy»**: un dataset que
    #: depende del día en que se generó no es reproducible, y el informe de la
    #: defensa tiene que poder regenerarse igual en diciembre.
    fecha_final: date = date(2026, 9, 30)
    meses_de_historia: int = 24
    eventos_objetivo: int = 1500
    cuantos_usuarios: int = CUANTOS_USUARIOS
    proporcion_de_fracasos: float = 0.10
    #: Forma de la gamma que produce la sobredispersión. Más baja, más
    #: desigualdad entre eventos parecidos. 2,5 da una desviación de ~63% de la
    #: media, que es lo que se ve en conteos de este tipo.
    forma_de_la_gamma: float = 2.5
    meses_del_nuevo_regimen: int = 3

    def hash(self) -> str:
        crudo = json.dumps(
            {k: (v.isoformat() if isinstance(v, date) else v) for k, v in asdict(self).items()},
            sort_keys=True,
        )
        return hashlib.sha256(crudo.encode()).hexdigest()[:16]


# ---------------------------------------------------------------------------
# Los recintos, con lo que el catálogo no dice
# ---------------------------------------------------------------------------
# El eje centro-Ñuñoa. Es donde está sembrada la señal de música, y **es también
# donde se arma el confusor**: aquí van los organizadores buenos y los recintos
# grandes.
COMUNAS_DEL_CENTRO = {"Santiago", "Providencia", "Ñuñoa"}

# Cuántos eventos al año hace un recinto para que se considere «sembrado pobre»
# y no se escale con el resto. Los dos teatros, que hacen 3 y 1.
UMBRAL_DE_SOPORTE_POBRE = 3


def _comuna(nombre_del_lugar: str) -> str:
    return nombre_del_lugar.split(",")[-1].strip()


# Cuántas veces se añade la gastronomía a la bolsa de categorías de un recinto
# del centro, **solo para este dataset**.
#
# Por qué hace falta: el confusor se mide comparando la misma categoría en dos
# zonas, y sin eventos de gastronomía en el centro no hay nada que comparar. Con
# el catálogo tal cual, el centro hacía 30 eventos de gastronomía contra los 104
# de Maipú, y la trampa no llegaba a formarse.
#
# Por qué no es un truco para forzar el resultado: en Santiago el centro está
# lleno de ferias de comida —la Estación Mapocho las tiene todo el año— y que
# los recintos del centro no hicieran gastronomía era la simplificación del
# prototipo, no la realidad. Lo que el dataset necesita y la ciudad tiene
# coinciden aquí; cuando no coincidan, manda la ciudad.
#
# Y por eso **solo a los recintos que hacen ferias** (`ferias` en el catálogo):
# la Estación Mapocho y el GAM. Hasta el 21 de octubre se añadía a todos los del
# centro, y con parques genéricos pasaba; con recintos reales habría puesto
# ferias de comida en el Teatro Oriente. Tampoco al Estadio Nacional, por
# decisión de Daniel: «un estadio no tiene sentido que tenga eventos de
# gastronomía».
#
# Son dos recintos en vez de seis, así que cada uno recibe más (10) y el GAM
# hace 20 eventos al año. Con menos, el centro se quedaba en 16 ferias de comida
# en el último trimestre y `test_el_ultimo_trimestre_no_se_parece_al_resto` pide
# 20 para que el cambio de régimen le pase a alguien. Queda justo en el borde.
#
# Y lo que **no** cambia: la afinidad. El centro sigue siendo malo para la
# gastronomía (`AJENO` se le aplica igual), y por eso la respuesta correcta
# sigue siendo Maipú. Lo único que se añade es la oportunidad de equivocarse.
GASTRONOMIA_EN_EL_CENTRO = 10

# Y el catálogo del seed no se toca. Este ajuste vive aquí porque es del
# dataset de ML: `scripts/generador.py` siembra la base de la aplicación y su
# reparto de categorías por recinto ya está probado en pantalla.


def es_del_centro(lugar: dict) -> bool:
    return _comuna(lugar["n"]) in COMUNAS_DEL_CENTRO


def aforo_tipico(lugar: dict, azar: Azar) -> int | None:
    """
    Cuánta gente cabe, según qué clase de sitio es **y dónde está**.

    En el seed el aforo se sorteaba de una lista igual para todos, y para el
    dataset de ML eso rompe el confusor: **el aforo tiene que ir con el recinto**,
    porque la mitad de la trampa es que el centro concentra los recintos grandes.

    Y la comuna importa tanto como el tipo. Con la bolsa repartida solo por el
    nombre, un parque del centro y una plaza de barrio sacaban los mismos aforos
    —los dos son «Parque» o «Plaza»— y el confusor del aforo **se desactivaba
    entero**: quedaba la ventaja del centro reducida a que ahí están el Arena y
    el Estadio. Se midió y la diferencia entre centro y periferia se volvió
    negativa, o sea que no había nada que confundir.

    Que un recinto del centro reciba más gente que una feria de La Florida no es
    un artificio: el Caupolicán recibe a toda la ciudad y la plaza de Puente
    Alto recibe a Puente Alto.

    `None` es aforo ilimitado y tiene que existir: es lo que declara una plaza
    abierta, y son alrededor del 15 % de los casos.
    """
    # Cada recinto declara su bolsa en el catálogo. Antes se adivinaba por el
    # nombre —«Arena», «Teatro», «Parque»— y con nombres reales no aguanta: el
    # Caupolicán es un teatro de cuatro mil personas y la Estación Mapocho no se
    # llama parque aunque reciba ferias de la ciudad entera.
    return azar.uno(lugar.get("aforos") or AFORO_DE_UNA_SEDE_VECINAL)


# Lo que cabe en una sede de junta de vecinos, que es lo que son los puntos sin
# recinto de la cola larga.
AFORO_DE_UNA_SEDE_VECINAL = [80, 150, 150, 300]


# Cuánto multiplica el aforo la probabilidad de que alguien se entere.
#
# **Este es el confusor, y por eso pega fuerte.** Un recinto grande hace que más
# gente se entere, y los recintos grandes están en el centro. Resultado: el
# centro acumula mejor engagement bruto para todo, incluida la gastronomía, que
# es justo lo que el centro **no** hace bien.
#
# Un baseline que promedia por celda no tiene forma de deshacer eso y va a
# recomendar el Santander Arena para una feria de comida. Un modelo que recibe el
# aforo como columna sí puede, y ahí está la diferencia que se mide.
#
# Hubo un intento de acotarlo —de 0,85 a 1,29— porque «el Arena arriba» parecía
# un error del generador. No lo era: **era yo leyendo mal el ranking**. La
# pregunta que contesta el recomendador no es «qué celda es mejor en abstracto»
# sino «qué celda es mejor para el evento que yo voy a hacer», y ahí el aforo
# está fijo. Acotarlo quitaba la trampa entera para arreglar una lectura.
#
# No es proporcional, eso sí: un recinto de 3.000 no convoca veinte veces más
# que uno de 150. La potencia achata la escala.
def factor_de_aforo(aforo: int | None) -> float:
    if aforo is None:
        # Una plaza abierta convoca como un recinto mediano: no tiene puerta,
        # pero tampoco tiene la producción de un estadio.
        return 1.0
    return (aforo / 500) ** 0.45


# ---------------------------------------------------------------------------
# El confusor: quién organiza dónde
# ---------------------------------------------------------------------------
# Probabilidad de que un evento del centro lo organice alguien del tercio bueno.
# Con 0,7 el sesgo es fuerte y visible; con 0,5 no habría confusor.
SESGO_DE_LOS_BUENOS_AL_CENTRO = 0.70


def elegir_organizador(azar: Azar, organizadores: list, del_centro: bool):
    """
    Quién organiza este evento, y aquí está media trampa.

    Los organizadores buenos hacen sus cosas en el centro. Es verdad en la
    realidad —tienen presupuesto y los recintos del centro cuestan— y produce
    exactamente la trampa tipo Simpson que el dataset necesita: el centro
    acumula mejor engagement bruto **sin ser mejor sitio**, porque lo que cambia
    es quién organiza, no dónde.

    Un baseline que promedia por celda no tiene forma de ver eso. Un modelo que
    recibe categoría y aforo sí puede, y esa diferencia es el resultado.
    """
    ordenados = sorted(organizadores, key=lambda o: o.calidad, reverse=True)
    corte = max(1, len(ordenados) // 3)
    buenos, resto = ordenados[:corte], ordenados[corte:]
    if del_centro:
        bolsa = buenos if azar.siguiente() < SESGO_DE_LOS_BUENOS_AL_CENTRO else resto
    else:
        bolsa = resto if azar.siguiente() < SESGO_DE_LOS_BUENOS_AL_CENTRO else buenos
    return azar.uno(bolsa)


# ---------------------------------------------------------------------------
# El cambio de régimen
# ---------------------------------------------------------------------------
# En el último trimestre, **las ferias de comida dejan de darse en el centro**:
# el municipio aprieta los permisos en el casco histórico y las ferias se van a
# las plazas de la periferia.
#
# Por qué esta y no otra: el primer intento fue mudar la tecnología a un polo de
# oficinas, y al medirlo había **cero eventos** después del corte — la tecnología
# es la categoría más fina del catálogo y en esas zonas hace nueve eventos en dos
# años. Un cambio de régimen que no le pasa a nadie no cambia ningún régimen.
# La gastronomía tiene cientos de eventos a los dos lados del corte, así que el
# efecto se ve.
#
# Y es la clase de cosa que le pasa de verdad a esta plataforma: el permiso del
# recinto es una pieza del producto, y que una municipalidad cambie su criterio
# es exactamente lo que descoloca a un recomendador entrenado con el histórico.
#
# Para qué está: un split aleatorio reparte estos meses entre entrenamiento y
# prueba, y el modelo «acierta» el futuro porque ya lo vio. Con split temporal el
# cambio queda entero fuera del entrenamiento, que es donde tiene que estar, y
# el error que aparece es el error de verdad.
CATEGORIA_QUE_SE_MUDA = 4  # Gastronomía
FACTOR_CENTRO_TRAS_EL_CAMBIO = 0.60
FACTOR_PERIFERIA_TRAS_EL_CAMBIO = 1.30


def factor_de_regimen(categoria: int, lugar: dict, fecha: date, desde: date) -> float:
    if categoria != CATEGORIA_QUE_SE_MUDA or fecha < desde:
        return 1.0
    if _comuna(lugar["n"]) in COMUNAS_DEL_CENTRO:
        return FACTOR_CENTRO_TRAS_EL_CAMBIO
    return FACTOR_PERIFERIA_TRAS_EL_CAMBIO


# ---------------------------------------------------------------------------
# La demanda
# ---------------------------------------------------------------------------
# Calibrada para que el interés medio quede en unas pocas decenas de personas,
# que es el orden de magnitud de un evento de barrio en una plataforma nueva.
# Se ajustó midiendo: con 0,11 la media salía en 4,7 y casi una quinta parte de
# los eventos quedaba en cero, y un objetivo así de aplastado contra el suelo
# convierte el problema en «adivinar si es cero» en vez de en ordenar zonas.
PROBABILIDAD_BASE = 0.58
#: La distancia a la que la probabilidad cae a la mitad.
DISTANCIA_MEDIA_KM = 6.0
#: Tope por persona. Nadie va a todo, ni siquiera a lo que le encanta al lado de
#: su casa; sin tope, los eventos del centro saturarían en 1,0 y el modelo vería
#: una meseta artificial donde debería haber señal.
TOPE_POR_PERSONA = 0.85
#: Cuánto queda de un evento fracasado. No cero: un fracaso tiene algún like.
FACTOR_DE_FRACASO = 0.06


# ---------------------------------------------------------------------------
# Las reseñas
# ---------------------------------------------------------------------------
# Las notas son **observables**, y hacen falta por una razón concreta: la
# heurística de `spots.js` —que es el baseline B5, el «sistema experto propio»
# contra el que se mide el modelo— puntúa 40% actividad, 40% valoración y −20%
# competencia. Sin notas, B5 compite sin una de sus dos patas principales y
# ganarle no demostraría nada.
#
# Y no son fuga. La nota de un evento se sabe **después** de que ocurrió, así que
# nadie puede usar la suya para predecirlo; lo que sí se puede usar, y es lo que
# usa tanto B5 como el modelo, es la nota histórica de los eventos anteriores de
# esa zona. Esa distinción la hace `caracteristicas.py` con su ventana.
#
# La nota sale de la calidad latente del recinto para esa categoría, con ruido.
# O sea que es un proxy **ruidoso** de la afinidad: se puede deducir de ahí, pero
# no leerla. Si la nota fuera la afinidad exacta, el dataset estaría regalando la
# respuesta por otra puerta.
DESVIACION_DE_LA_NOTA = 0.55

#: Qué proporción de la gente que se interesó acaba dejando reseña. Baja a
#: propósito: en el seed el 45% de las reseñas se queda en estrellas sin texto, y
#: aquí lo que importa es que muchos eventos tengan pocas o ninguna, porque es lo
#: que hace que el término de valoración de B5 tenga que apañárselas con poco.
PROPORCION_QUE_RESENA = 0.18


def factor_de_antelacion(dias: int) -> float:
    """
    Avisar con tiempo sirve, y cada día extra sirve menos.

    Se añadió después de medir: la antelación está en la lista de características
    del plan y **no tenía ningún efecto**, o sea que era un cuarto placebo
    disfrazado de columna útil. Un dataset donde una característica declarada no
    significa nada enseña al modelo a ignorarla, y eso está bien; lo que está mal
    es no haberlo decidido.

    Un evento anunciado con tres días se lo pierde quien ya tenía plan. Uno
    anunciado con dos meses tampoco convoca el doble que uno con uno: la gente no
    organiza su vida con esa antelación. De ahí el logaritmo.
    """
    return 0.80 + 0.14 * math.log(max(dias, 3) / 3)

#: Cuánto se mueve el punto de cada evento respecto del recinto, en grados.
#: ~0,0007° son unos 80 m.
#:
#: No es realismo decorativo. Sin esto, **el recinto sería perfectamente
#: recuperable desde la celda**: cada recinto tendría una coordenada exacta y
#: única, y la celda sería un identificador del recinto disfrazado de zona. El
#: modelo aprendería recintos y lo llamaríamos zonificación. Con el
#: desplazamiento, un evento del mismo recinto cae a veces en la celda de al
#: lado, que es lo que pasa de verdad: un festival ocupa un parque entero, no un
#: punto.
JITTER_GRADOS = 0.0007


def _cercania(usuario: UsuarioSimulado, lat: float, lng: float) -> float:
    d = distancia_km(
        {"lat": usuario.latitud, "lng": usuario.longitud}, {"lat": lat, "lng": lng}
    )
    return 0.5 ** (d / DISTANCIA_MEDIA_KM)


@dataclass
class EventoGenerado:
    # Observable
    id: int
    nombre: str
    categoria: int
    categoria_nombre: str
    lugar: str
    latitud: float
    longitud: float
    celda: str
    fecha: datetime
    publicado: datetime
    mes: int
    dia_semana: int
    dia_del_mes: int
    franja: int
    aforo: int | None
    antelacion: int
    organizador: int
    largo_del_nombre: int
    hash_organizador: int
    ruido: float
    interes_7d: int = 0
    nota_media: float | None = None
    cuantas_resenas: int = 0
    # Latente
    afinidad: int = 0
    calidad_del_recinto: float = 0.0
    calidad_del_organizador: float = 0.0
    estacionalidad: float = 0.0
    factor_gamma: float = 0.0
    factor_regimen: float = 1.0
    es_fracaso: int = 0
    mu_verdadero: float = 0.0


#: Cuántos sitios de una sola vez, sin recinto con nombre, se añaden a la cola
#: larga.
#:
#: El plan pide ~25 de cola larga y el catálogo portado trae 15. Los que faltan
#: **no se inventan como lugares reales**: poner un nombre de plaza de Santiago
#: con una coordenada aproximada mete un dato falso en un archivo que se va a
#: mirar. Se generan como puntos sin recinto, que además es literalmente el caso
#: que la cola larga existe para crear: *«aquí se hizo algo una vez y no hay
#: ningún sitio con nombre»*. Es la celda ante la que el recomendador tiene que
#: saber decir que no tiene con qué recomendar.
#:
#: La comuna sale del recinto conocido más cercano, así que no hace falta
#: inventar una geografía nueva.
CUANTOS_PUNTOS_SUELTOS = 10

# Talleres, una once comunitaria, una tocata o un campeonato de barrio. No un
# hackatón.
CATEGORIAS_DE_UNA_SEDE_VECINAL = [3, 4, 2, 1]


def _puntos_sin_recinto(azar: Azar, cuantos: int) -> list[dict]:
    """Sitios de una sola vez, repartidos por la región y sin nombre propio."""
    conocidos = [*LUGARES_HISTORICOS, *SUELTOS]
    lats = [l["lat"] for l in conocidos]
    lngs = [l["lng"] for l in conocidos]
    salida = []
    for i in range(cuantos):
        lat = min(lats) + azar.siguiente() * (max(lats) - min(lats))
        lng = min(lngs) + azar.siguiente() * (max(lngs) - min(lngs))
        cerca = min(conocidos, key=lambda l: distancia_km({"lat": lat, "lng": lng}, l))
        salida.append(
            {"n": f"Sede vecinal {i + 1}, {_comuna(cerca['n'])}", "lat": lat, "lng": lng}
        )
    return salida


def _catalogo_para_el_dataset(config: Configuracion, azar: Azar) -> list[dict]:
    """
    Los recintos con cuántos eventos hace cada uno en el periodo.

    El escalado respeta la proporción del catálogo —que es donde vive la señal—
    pero **deja fuera a los sembrados pobres**: los dos teatros siguen haciendo
    3 y 1 al año. Escalarlos con el resto los llevaría a 9 y 3, y con eso se
    perdería el caso de «no hay historia suficiente para recomendar aquí», que
    es la pantalla que más credibilidad da de todo el recomendador.
    """
    anios = config.meses_de_historia / 12
    sin_escalar = sum(
        l["por_ano"] for l in LUGARES_HISTORICOS if l["por_ano"] <= UMBRAL_DE_SOPORTE_POBRE
    )
    escalables = sum(
        l["por_ano"] for l in LUGARES_HISTORICOS if l["por_ano"] > UMBRAL_DE_SOPORTE_POBRE
    )
    # Los sueltos aportan 1-3 cada uno en todo el periodo: son la cola larga.
    de_la_cola = (len(SUELTOS) + CUANTOS_PUNTOS_SUELTOS) * 2
    faltan = config.eventos_objetivo - round(sin_escalar * anios) - de_la_cola
    factor = max(1.0, faltan / (escalables * anios))

    catalogo = []
    for lugar in LUGARES_HISTORICOS:
        pobre = lugar["por_ano"] <= UMBRAL_DE_SOPORTE_POBRE
        cuantos = lugar["por_ano"] * anios * (1.0 if pobre else factor)
        cats = list(lugar["cats"])
        if es_del_centro(lugar) and lugar.get("ferias") and 4 not in lugar["afines"]:
            cats += [4] * GASTRONOMIA_EN_EL_CENTRO
        catalogo.append(
            {**lugar, "cats": cats, "cuantos": max(1, round(cuantos)), "recurrente": True}
        )
    for lugar in [*SUELTOS, *_puntos_sin_recinto(azar, CUANTOS_PUNTOS_SUELTOS)]:
        catalogo.append(
            {
                **lugar,
                # La cola larga no tiene afinidad con nada: un sitio donde se
                # hizo algo una vez no ha demostrado que sirva para eso. Pero sí
                # tiene lo que se hace ahí; la sede vecinal, lo de una junta de
                # vecinos.
                "cats": lugar.get("cats", CATEGORIAS_DE_UNA_SEDE_VECINAL),
                "afines": [],
                "calidad": 3.8,
                "cuantos": 2,
                "recurrente": False,
            }
        )
    return catalogo


def generar(config: Configuracion | None = None) -> tuple[list[EventoGenerado], dict]:
    """Hace correr el mundo entero y devuelve los eventos y el manifest."""
    config = config or Configuracion()
    azar = Azar(config.semilla)

    organizadores = organizadores_latentes(azar)
    usuarios = generar_usuarios(azar, config.cuantos_usuarios)
    catalogo = _catalogo_para_el_dataset(config, azar)

    dias = round(config.meses_de_historia * 30.44)
    primer_dia = config.fecha_final - timedelta(days=dias)
    inicio_del_nuevo_regimen = config.fecha_final - timedelta(
        days=round(config.meses_del_nuevo_regimen * 30.44)
    )

    eventos: list[EventoGenerado] = []
    siguiente_id = 1

    for lugar in catalogo:
        del_centro = es_del_centro(lugar)
        for i in range(lugar["cuantos"]):
            # Repartidos por el periodo con un empujón al azar: a intervalos
            # exactos se ve sembrado a la primera mirada, y además dejaría el
            # día de la semana correlacionado con el orden.
            avance = (i + 0.5) / lugar["cuantos"]
            dia = round(avance * dias) + azar.entre(-6, 6)
            dia = min(max(dia, 0), dias)
            fecha_dia = primer_dia + timedelta(days=dia)

            lat = lugar["lat"] + (azar.siguiente() * 2 - 1) * JITTER_GRADOS
            lng = lugar["lng"] + (azar.siguiente() * 2 - 1) * JITTER_GRADOS

            categoria = azar.uno(lugar["cats"])
            hora = azar.uno(BOLSA_DE_FRANJAS)
            fecha = datetime(fecha_dia.year, fecha_dia.month, fecha_dia.day, hora)
            nombre = (
                f"{azar.uno(NOMBRES[categoria])} · {fecha_dia.day} de {MESES[fecha_dia.month - 1]}"
            )
            aforo = aforo_tipico(lugar, azar)
            organizador = elegir_organizador(azar, organizadores, del_centro)
            antelacion = antelacion_de(siguiente_id)
            publicado = fecha - timedelta(days=antelacion)

            calidad_recinto = calidad_para(lugar, categoria)
            estacion = estacionalidad(categoria, fecha_dia.month)
            regimen = factor_de_regimen(categoria, lugar, fecha_dia, inicio_del_nuevo_regimen)
            sorpresa = gamma(azar, config.forma_de_la_gamma, 1 / config.forma_de_la_gamma)
            fracaso = azar.siguiente() < config.proporcion_de_fracasos

            comun = (
                PROBABILIDAD_BASE
                # La calidad del recinto **para esa categoría**, normalizada
                # sobre 5. Aquí es donde entra la afinidad, que es la señal que
                # el modelo tiene que recuperar sin que nadie se la diga.
                * (calidad_recinto / 5.0)
                * estacion
                * organizador.calidad
                * factor_de_aforo(aforo)
                * factor_de_antelacion(antelacion)
                * regimen
            )

            mu_sin_ruido = 0.0
            interes = 0
            for u in usuarios:
                p = comun * u.gusto_por(categoria) * u.actividad * _cercania(u, lat, lng)
                # El oráculo es lo mejor que se puede predecir: no sabe de la
                # sorpresa ni del fracaso, porque nadie puede saberlo.
                mu_sin_ruido += min(p, TOPE_POR_PERSONA)
                p_real = p * sorpresa * (FACTOR_DE_FRACASO if fracaso else 1.0)
                if azar.siguiente() < min(p_real, TOPE_POR_PERSONA):
                    interes += 1

            # Las reseñas llegan después del evento, de parte de quien fue.
            cuantas_resenas = 0
            nota_media = None
            for _ in range(interes):
                if azar.siguiente() < PROPORCION_QUE_RESENA:
                    cuantas_resenas += 1
            if cuantas_resenas:
                suma = 0.0
                for _ in range(cuantas_resenas):
                    suma += normal(azar, calidad_recinto, DESVIACION_DE_LA_NOTA)
                nota_media = round(min(5.0, max(1.0, suma / cuantas_resenas)), 1)

            eventos.append(
                EventoGenerado(
                    id=siguiente_id,
                    nombre=nombre,
                    categoria=categoria,
                    categoria_nombre=CATEGORIA_DEL_PROTOTIPO[categoria],
                    lugar=lugar["n"],
                    latitud=round(lat, 6),
                    longitud=round(lng, 6),
                    celda=celda_de({"lat": lat, "lng": lng}).clave,
                    fecha=fecha,
                    publicado=publicado,
                    mes=fecha_dia.month,
                    dia_semana=fecha_dia.weekday(),
                    dia_del_mes=fecha_dia.day,
                    franja=hora,
                    aforo=aforo,
                    antelacion=antelacion,
                    organizador=organizador.indice,
                    largo_del_nombre=len(nombre),
                    # **Esto NO es un placebo, y creerlo fue un error.**
                    #
                    # Estaba puesto como tercera columna sin significado, y al
                    # medir la importancia por permutación quedó en el puesto 19
                    # de 93 — muy arriba para algo que no debería decir nada. El
                    # motivo es obvio una vez visto: un hash del organizador
                    # **sigue siendo una función del organizador**, y la calidad
                    # del organizador es la mitad del confusor. Repartir catorce
                    # organizadores en siete cubos no borra que unos convocan el
                    # doble que otros.
                    #
                    # Se queda, porque mide algo que vale la pena saber: cuánta
                    # identidad sobrevive a un hash. Pero el placebo de verdad es
                    # `ruido`, que no es función de nada.
                    hash_organizador=(organizador.indice * 2654435761) % 7,
                    # El placebo honesto: un número al azar, independiente de
                    # todo lo demás por construcción. Si este sube en la
                    # importancia, hay sobreajuste y no hay excusa posible.
                    ruido=round(azar.siguiente(), 6),
                    interes_7d=interes,
                    nota_media=nota_media,
                    cuantas_resenas=cuantas_resenas,
                    afinidad=1 if categoria in lugar["afines"] else 0,
                    calidad_del_recinto=round(calidad_recinto, 4),
                    calidad_del_organizador=organizador.calidad,
                    estacionalidad=estacion,
                    factor_gamma=round(sorpresa, 4),
                    factor_regimen=regimen,
                    es_fracaso=1 if fracaso else 0,
                    mu_verdadero=round(mu_sin_ruido, 4),
                )
            )
            siguiente_id += 1

    eventos.sort(key=lambda e: e.fecha)

    manifest = {
        "version": VERSION_DEL_DATASET,
        "hash_de_configuracion": config.hash(),
        "configuracion": {
            k: (v.isoformat() if isinstance(v, date) else v) for k, v in asdict(config).items()
        },
        "cuantos_eventos": len(eventos),
        "cuantos_usuarios": len(usuarios),
        "cuantas_celdas": len({e.celda for e in eventos}),
        "cuantos_recintos": len({e.lugar for e in eventos}),
        "primer_evento": eventos[0].fecha.isoformat(),
        "ultimo_evento": eventos[-1].fecha.isoformat(),
        "inicio_del_nuevo_regimen": inicio_del_nuevo_regimen.isoformat(),
        "interes_medio": round(sum(e.interes_7d for e in eventos) / len(eventos), 3),
    }
    return eventos, manifest


# ---------------------------------------------------------------------------
# Lo que se escribe, y dónde
# ---------------------------------------------------------------------------
COLUMNAS_OBSERVABLES = [
    "id", "nombre", "categoria", "categoria_nombre", "lugar", "latitud", "longitud",
    "celda", "fecha", "publicado", "mes", "dia_semana", "dia_del_mes", "franja",
    "aforo", "antelacion", "organizador", "largo_del_nombre", "hash_organizador",
    "nota_media", "cuantas_resenas", "ruido", "interes_7d",
]

COLUMNAS_OCULTAS = [
    "id", "afinidad", "calidad_del_recinto", "calidad_del_organizador",
    "estacionalidad", "factor_gamma", "factor_regimen", "es_fracaso", "mu_verdadero",
]

#: Las que no significan nada. Están en el CSV observable a propósito: el
#: entrenamiento las usa como cualquier otra, y la importancia por permutación
#: tiene que dejarlas al fondo. Si alguna sube, hay fuga o sobreajuste.
#:
#: `hash_organizador` **no está acá**, y estuvo hasta que se midió. Ver la nota
#: en el constructor: un hash del organizador sigue siendo el organizador.
#:
#: `largo_del_nombre` salió por lo mismo, y es el segundo placebo que resulta no
#: serlo. Los nombres se sacan de una bolsa por categoría —«Feria gastronómica»
#: mide distinto que «Ciclo de dramaturgia chilena»— así que su largo lleva una
#: traza de la categoría, que sí importa. Se midió en +0,12 de correlación con el
#: objetivo. Un placebo con señal no sirve como placebo: la prueba deja de ser
#: falsable, que es lo único que la hacía valiosa.
PLACEBOS = ("dia_del_mes", "ruido")


def escribir(eventos: list[EventoGenerado], manifest: dict, carpeta: Path = CARPETA) -> None:
    carpeta.mkdir(parents=True, exist_ok=True)

    with (carpeta / ARCHIVO_EVENTOS.name).open("w", newline="", encoding="utf-8") as f:
        # `lineterminator="\n"`: el módulo `csv` escribe CRLF por defecto, y en un
        # repositorio que normaliza finales de línea eso deja el archivo marcado
        # como modificado nada más generarlo.
        escritor = csv.DictWriter(f, fieldnames=COLUMNAS_OBSERVABLES, lineterminator="\n")
        escritor.writeheader()
        for e in eventos:
            fila = {c: getattr(e, c) for c in COLUMNAS_OBSERVABLES}
            fila["fecha"] = e.fecha.isoformat()
            fila["publicado"] = e.publicado.isoformat()
            escritor.writerow(fila)

    with (carpeta / ARCHIVO_VERDAD.name).open("w", newline="", encoding="utf-8") as f:
        escritor = csv.DictWriter(f, fieldnames=COLUMNAS_OCULTAS, lineterminator="\n")
        escritor.writeheader()
        for e in eventos:
            escritor.writerow({c: getattr(e, c) for c in COLUMNAS_OCULTAS})

    (carpeta / ARCHIVO_MANIFEST.name).write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )


def main() -> None:
    partes = argparse.ArgumentParser(description="Genera el dataset sintético del recomendador.")
    partes.add_argument("--semilla", type=int, default=Configuracion.semilla)
    partes.add_argument("--eventos", type=int, default=Configuracion.eventos_objetivo)
    partes.add_argument(
        "--carpeta", type=Path, default=CARPETA, help="dónde escribir los tres archivos"
    )
    args = partes.parse_args()

    config = Configuracion(semilla=args.semilla, eventos_objetivo=args.eventos)
    eventos, manifest = generar(config)
    escribir(eventos, manifest, args.carpeta)

    print(f"{manifest['cuantos_eventos']} eventos · {manifest['cuantas_celdas']} celdas · "
          f"{manifest['cuantos_recintos']} recintos")
    print(f"interés medio: {manifest['interes_medio']} personas por evento")
    print(f"semilla {config.semilla} · hash de configuración {manifest['hash_de_configuracion']}")
    print(f"escrito en {args.carpeta}")


if __name__ == "__main__":
    main()
