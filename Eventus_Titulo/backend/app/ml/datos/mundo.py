"""
El mundo latente: lo que decide qué pasa y el modelo **no** ve nunca.

------------------------------------------------------------------------------
La línea que hace válido todo el ejercicio
------------------------------------------------------------------------------
El riesgo del dataset sintético es la circularidad: generar datos con reglas y
entrenar un modelo para redescubrir esas reglas no demuestra nada. Lo que lo
neutraliza es una separación que tiene que ser física y no de buenas
intenciones — por eso lo latente vive en este archivo y en ningún otro.

    Lo que hay aquí                  Lo que el modelo recibe
    ------------------------------   ------------------------------
    afinidad recinto × categoría     categoría, celda
    calidad latente del organizador  mes, día de la semana, franja
    estacionalidad                   aforo, antelación
    preferencias de cada usuario     densidad histórica de la celda

Si una sola de las columnas de la izquierda cruzara a la derecha, el «modelo»
sería una tabla de consulta. Es el punto 1 de las siete decisiones de §2.1 del
plan maestro, y el que no se recorta ni aunque falte tiempo.

Lo de la izquierda no es arbitrario: es lo que en el mundo real existe pero no
se puede medir a tiempo. Nadie sabe de antemano si un recinto «va» con una
categoría; se descubre después de veinte eventos. El modelo tiene que llegar a
esa conclusión desde lo observable, que es exactamente lo que se le pide a un
recomendador que sirva para algo.

------------------------------------------------------------------------------
Qué NO está aquí todavía
------------------------------------------------------------------------------
La generación de eventos e interacciones (semana 8): el ruido binomial
negativo, los fracasos, el confusor, el cambio de régimen y las features
placebo. Este archivo define el mundo; el generador lo hace correr.
"""
from __future__ import annotations

from dataclasses import dataclass, field

from app.ml.datos.catalogo import (
    APELLIDOS_ORGANIZADORES_PEQUENOS,
    LUGARES_HISTORICOS,
    NOMBRES_ORGANIZADORES_PEQUENOS,
    ORGANIZADORES_HISTORICOS,
    SUELTOS,
    Azar,
)
from app.ml.geo import Celda, celda_de

# Las seis categorías del prototipo, que son las que llevan la señal sembrada.
# La traducción a las ocho reales del proyecto la hace `CATEGORIA_DEL_PROTOTIPO`
# en el catálogo; aquí se trabaja con las del prototipo porque son las que tienen
# afinidad con los recintos.
CATEGORIAS = (1, 2, 3, 4, 5, 6)

NOMBRE_DE_CATEGORIA = {
    1: "Música",
    2: "Deportes",
    3: "Arte y Cultura",
    4: "Gastronomía",
    5: "Tecnología",
    6: "Teatro",
}


# ---------------------------------------------------------------------------
# Estacionalidad
# ---------------------------------------------------------------------------
# Multiplicador de demanda por categoría y mes. 1,0 es un mes normal para esa
# categoría; 0,5 es la mitad de lo habitual.
#
# ⚠️ Santiago está en el **hemisferio sur**, y esto no es un detalle de color: el
# verano es diciembre-febrero y el invierno junio-agosto. Una tabla copiada de un
# ejemplo del hemisferio norte pondría los festivales al aire libre en julio, y
# el modelo aprendería una estacionalidad invertida que después no se parecería a
# nada de lo que el organizador ve en su ciudad.
#
# Las tres cosas que mandan en el calendario real de eventos de Santiago, y que
# están sembradas a propósito:
#
#   1. **Enero y febrero la ciudad se vacía.** Son las vacaciones: la agenda
#      cultural urbana cae en picado aunque haga el mejor clima del año. Es el
#      caso que rompe la regla ingenua «verano = más eventos», y tenerlo obliga
#      al modelo a aprender el mes de verdad en vez de una curva de temperatura.
#   2. **Septiembre son las Fiestas Patrias**, que para gastronomía y música es
#      el mes del año. Un pico de un solo mes es la clase de cosa que un modelo
#      lineal sobre el mes no puede representar y un árbol sí — o sea que es
#      parte del resultado que se quiere poder enseñar.
#   3. **La temporada de teatro y de las salas va de marzo a diciembre**, con el
#      invierno a favor y no en contra: se hace bajo techo.
#
# El mes **sí** es una característica del modelo. La estacionalidad es latente,
# el mes es observable, y por eso esto es señal aprendible y no fuga: el modelo
# tiene que deducir la curva desde los datos, igual que un organizador la deduce
# de su experiencia.
#
# Los números son estimaciones de dominio, no datos medidos. Están calibrados
# para que la media anual de cada categoría quede cerca de 1,0 y para que las
# tres afirmaciones de arriba se puedan comprobar en los datos que salgan.
ESTACIONALIDAD: dict[int, tuple[float, ...]] = {
    #          ene   feb   mar   abr   may   jun   jul   ago   sep   oct   nov   dic
    1: (0.70, 0.65, 1.05, 1.05, 0.95, 0.85, 0.85, 0.95, 1.45, 1.20, 1.25, 1.15),  # Música
    2: (0.80, 0.75, 1.20, 1.15, 0.95, 0.75, 0.70, 0.90, 1.20, 1.30, 1.30, 1.05),  # Deportes
    3: (0.60, 0.70, 1.15, 1.15, 1.10, 1.00, 1.00, 1.10, 1.15, 1.15, 1.20, 0.90),  # Arte y Cultura
    4: (0.85, 0.75, 1.15, 1.10, 0.90, 0.80, 0.75, 0.85, 1.70, 1.15, 1.15, 1.10),  # Gastronomía
    5: (0.45, 0.60, 1.20, 1.25, 1.20, 1.05, 1.00, 1.20, 1.10, 1.25, 1.30, 0.60),  # Tecnología
    6: (0.55, 0.60, 1.15, 1.20, 1.15, 1.10, 1.05, 1.15, 1.05, 1.20, 1.30, 0.80),  # Teatro
}


def estacionalidad(categoria: int, mes: int) -> float:
    """
    Cuánto multiplica la demanda esa categoría en ese mes.

    `mes` va de 1 a 12, como `datetime.month`, y no de 0 a 11: el origen de este
    proyecto es JavaScript, donde los meses empiezan en cero, y mezclar los dos
    criterios sería un desfase de un mes que no da ningún error y desplaza las
    Fiestas Patrias a octubre.
    """
    if not 1 <= mes <= 12:
        raise ValueError(f"mes fuera de rango: {mes}")
    return ESTACIONALIDAD[categoria][mes - 1]


# ---------------------------------------------------------------------------
# La calidad latente del organizador
# ---------------------------------------------------------------------------
# Cuánto suma o resta quién organiza, más allá del sitio y de la fecha.
#
# Existe porque es verdad —un municipio con equipo de comunicaciones no llena
# igual que un colectivo que avisa por WhatsApp— y porque es **la mitad del
# confusor** que se arma en la semana 8: los organizadores buenos hacen sus
# eventos en el centro, así que el centro sale mejor en bruto sin que el centro
# sea mejor. Un baseline ingenuo cae en esa trampa y un modelo que condiciona en
# categoría y aforo no, y esa diferencia es el resultado más valioso del bloque.
#
# Se deriva del tipo y de la acreditación, con dispersión propia: no es un número
# por tipo, porque entonces «tipo» sería un proxy perfecto y el modelo podría
# recuperar la latente exacta desde una columna observable.
BASE_POR_TIPO = {
    "municipio": 1.25,    # equipo, presupuesto y canales propios
    "corporacion": 1.15,
    "productora": 1.10,
    "colectivo": 0.85,    # convocan poco, pero convocan
}
SUMA_POR_ACREDITADO = 0.10
# Cuánto puede alejarse cada organizador de la base de su tipo. Con ±0,30 dos
# colectivos pueden diferir más entre sí que un colectivo de una productora, que
# es como es en la realidad y lo que impide que el tipo sea el dato.
DISPERSION = 0.30


@dataclass(frozen=True)
class OrganizadorLatente:
    indice: int
    nombre: str
    tipo: str
    acreditado: bool
    calidad: float


#: Cuántos organizadores pequeños acompañan a los ocho del histórico.
#:
#: El plan pide ~14 y con los ocho del catálogo se quedaba en 8. La diferencia
#: no es de volumen, es de **variedad**: la calidad del organizador es una
#: variable latente y con ocho valores, seis de ellos entre 1,0 y 1,4, casi no
#: hay nada que confundir. El confusor —los buenos se concentran en el centro—
#: solo tiene fuerza si los que se quedan fuera son claramente peores.
#:
#: Son colectivos y juntas de vecinos sin acreditar, que es la cola real: la
#: ciudad tiene ocho productoras y cientos de agrupaciones. Salen del mismo
#: catálogo que usa el seed para la suya.
CUANTOS_ORGANIZADORES_PEQUENOS = 6


def organizadores_latentes(azar: Azar) -> list[OrganizadorLatente]:
    """
    La calidad latente de los organizadores: los ocho del histórico y la cola.

    El orden importa y por eso los pequeños van después: `indice` acaba siendo
    la columna `organizador` del CSV, y si el orden cambiara entre dos corridas
    el mismo número señalaría a personas distintas.
    """
    salida = []
    for indice, o in enumerate(ORGANIZADORES_HISTORICOS):
        base = BASE_POR_TIPO[o["tipo"]]
        if o["acreditado"]:
            base += SUMA_POR_ACREDITADO
        desvio = (azar.siguiente() * 2 - 1) * DISPERSION
        salida.append(
            OrganizadorLatente(
                indice=indice,
                nombre=o["nombre"],
                tipo=o["tipo"],
                acreditado=o["acreditado"],
                # Nunca por debajo de 0,5: un organizador malo convoca poco, no
                # convoca en negativo, y un multiplicador que se acerca a cero
                # produciría ceros artificiales que se confundirían con los
                # eventos «fracaso» que se siembran aparte y a propósito.
                calidad=round(max(0.5, base + desvio), 4),
            )
        )

    usados = {o.nombre for o in salida}
    for i in range(CUANTOS_ORGANIZADORES_PEQUENOS):
        # Sin repetir nombre. Dos organizadores distintos llamados igual no dan
        # ningún error y ensucian cualquier tabla que agrupe por nombre, que es
        # como se van a mirar estos datos al revisarlos.
        nombre = ""
        for _ in range(50):
            nombre = (
                f"{azar.uno(NOMBRES_ORGANIZADORES_PEQUENOS)} "
                f"{azar.uno(APELLIDOS_ORGANIZADORES_PEQUENOS)}"
            )
            if nombre not in usados:
                break
        usados.add(nombre)
        desvio = (azar.siguiente() * 2 - 1) * DISPERSION
        salida.append(
            OrganizadorLatente(
                indice=len(ORGANIZADORES_HISTORICOS) + i,
                nombre=nombre,
                tipo="colectivo",
                acreditado=False,
                calidad=round(max(0.5, BASE_POR_TIPO["colectivo"] + desvio), 4),
            )
        )
    return salida


# ---------------------------------------------------------------------------
# Dónde vive la gente
# ---------------------------------------------------------------------------
# Las comunas salen de los nombres de los recintos que ya están en el catálogo
# («Plaza de Maipú, Maipú»), y su coordenada es la del recinto. No se escribe una
# tabla de centroides nueva: sería una segunda fuente de coordenadas que puede
# desincronizarse de la primera, y para repartir gente por la ciudad el error de
# poner el centro de Maipú en su plaza es irrelevante.
#
# Los pesos son la población aproximada en miles (censo de 2017, redondeada). Son
# estimaciones y están aquí para una sola cosa: que la demanda simulada se
# reparta como se reparte la gente. Sin esto, Puente Alto —que tiene medio millón
# de habitantes— pesaría lo mismo que Vitacura, y la señal espacial mediría dónde
# hay recintos en vez de dónde hay público.
POBLACION_APROXIMADA = {
    "Puente Alto": 568, "Maipú": 521, "Santiago": 404, "La Florida": 366,
    "San Bernardo": 301, "Las Condes": 294, "Peñalolén": 241, "Quilicura": 210,
    "Ñuñoa": 208, "Recoleta": 157, "Estación Central": 147, "Renca": 147,
    "Colina": 146, "Providencia": 142, "Macul": 116, "San Miguel": 107,
    "Independencia": 100, "Huechuraba": 98, "San Joaquín": 94, "La Reina": 92,
    "La Cisterna": 90, "Vitacura": 85, "Cerrillos": 80, "Talagante": 78,
    "San José de Maipo": 18,
}
# Para una comuna que aparezca en el catálogo y no esté en la tabla. Pequeña a
# propósito: mejor subrepresentar una comuna que inventarle medio millón de
# habitantes.
POBLACION_POR_DEFECTO = 50


def _comuna_de(nombre_del_lugar: str) -> str:
    """La comuna de «Plaza de Maipú, Maipú». Sin coma, el nombre entero."""
    return nombre_del_lugar.split(",")[-1].strip()


def comunas() -> list[dict]:
    """
    Las comunas del mundo, con su punto y su peso de población.

    Se recorren los recintos recurrentes primero y la cola larga después, y la
    primera aparición de cada comuna se queda con su coordenada. El orden es
    estable, que es lo que hace que dos ejecuciones den el mismo reparto.
    """
    vistas: dict[str, dict] = {}
    for lugar in [*LUGARES_HISTORICOS, *SUELTOS]:
        comuna = _comuna_de(lugar["n"])
        if comuna in vistas:
            continue
        vistas[comuna] = {
            "comuna": comuna,
            "lat": lugar["lat"],
            "lng": lugar["lng"],
            "peso": POBLACION_APROXIMADA.get(comuna, POBLACION_POR_DEFECTO),
        }
    return list(vistas.values())


# ---------------------------------------------------------------------------
# Los usuarios simulados
# ---------------------------------------------------------------------------
# Se simula gente y **no se sortean conteos**, y cuesta un par de horas más.
# Lo que se gana:
#
#   1. **Sobredispersión realista**: unos pocos usuarios muy activos y una cola
#      de usuarios que aparecen una vez. Sortear un conteo por evento da una
#      dispersión demasiado limpia, y el modelo parecería mejor de lo que es.
#   2. **Usuarios recurrentes**, que es lo que permite que exista el concepto de
#      «usuarios distintos» en `interes_7d`.
#   3. **Consistencia con la base**: `EventLike` y `SavedEvent` tienen
#      `UniqueConstraint(user_id, event_id)`. Sorteando conteos se viola sin
#      darse cuenta —un evento con 40 likes y 30 usuarios en total—, y el fallo
#      aparecería recién al intentar cargar el dataset en la base.

# Cuántos usuarios simulados. El plan pide ~400; con menos, las combinaciones de
# categoría × celda con poco soporte se quedan sin nadie y el caso de «poca
# historia» dejaría de ser poca historia para ser ninguna.
CUANTOS_USUARIOS = 400

# Cuántas categorías le gustan de verdad a una persona. Una o dos: alguien a
# quien le gusta todo por igual no informa de nada, y el vector de preferencia
# dejaría de tener forma.
PREFERENCIA_ALTA = 1.0
PREFERENCIA_SECUNDARIA = 0.45
PREFERENCIA_DE_FONDO = 0.10

# Hasta dónde llega alguien. Es la distancia a la que la probabilidad de ir cae a
# la mitad, no un corte: la gente va lejos si le interesa mucho, solo que menos.
# 6 km es cruzar dos o tres comunas en Santiago.
DISTANCIA_MEDIA_KM = 6.0


@dataclass(frozen=True)
class UsuarioSimulado:
    """
    Una persona del mundo simulado.

    `preferencias` es su gusto por cada categoría y `actividad` cuánto sale en
    general. Las dos son latentes: el modelo no ve usuarios, ve el conteo
    agregado que resulta de que estas personas decidan.
    """

    indice: int
    comuna: str
    latitud: float
    longitud: float
    celda: Celda
    actividad: float
    preferencias: dict[int, float] = field(default_factory=dict)

    def gusto_por(self, categoria: int) -> float:
        return self.preferencias.get(categoria, PREFERENCIA_DE_FONDO)


# Cuánto se separa una persona del centro de su comuna, en grados. ~0,02° son
# unos 2 km: reparte a la gente dentro de su comuna en vez de amontonarla toda
# en un punto, que haría que la celda de residencia fuera la misma para los
# cincuenta vecinos y la señal espacial quedara en escalones.
DISPERSION_DENTRO_DE_LA_COMUNA = 0.02


def generar_usuarios(azar: Azar, cuantos: int = CUANTOS_USUARIOS) -> list[UsuarioSimulado]:
    """
    Las ~400 personas que van a decidir evento a evento.

    Reproducible: con el mismo `Azar` salen exactamente los mismos usuarios, que
    es lo que permite volver a medir un cambio y saber si mejoró algo.
    """
    lista_de_comunas = comunas()
    # Ruleta por población: se acumulan los pesos una vez y cada usuario cae
    # donde toque. Es O(n) por usuario y son 400; no merece un bisect.
    total = sum(c["peso"] for c in lista_de_comunas)

    usuarios = []
    for indice in range(cuantos):
        objetivo = azar.siguiente() * total
        acumulado = 0.0
        elegida = lista_de_comunas[-1]
        for c in lista_de_comunas:
            acumulado += c["peso"]
            if objetivo <= acumulado:
                elegida = c
                break

        lat = elegida["lat"] + (azar.siguiente() * 2 - 1) * DISPERSION_DENTRO_DE_LA_COMUNA
        lng = elegida["lng"] + (azar.siguiente() * 2 - 1) * DISPERSION_DENTRO_DE_LA_COMUNA

        favorita = azar.uno(CATEGORIAS)
        preferencias = {c: PREFERENCIA_DE_FONDO for c in CATEGORIAS}
        preferencias[favorita] = PREFERENCIA_ALTA
        # La mitad de la gente tiene una segunda categoría. La otra mitad es
        # monotemática, y esa es la que hace que la afinidad categoría × zona se
        # note en los datos.
        if azar.siguiente() < 0.5:
            segunda = azar.uno(CATEGORIAS)
            if segunda != favorita:
                preferencias[segunda] = PREFERENCIA_SECUNDARIA

        # Actividad con cola larga: la mayoría sale poco y unos pocos salen
        # mucho. Es el cubo de un uniforme, que da esa forma sin traer una
        # distribución nueva ni una dependencia.
        actividad = round(0.25 + 3.5 * azar.siguiente() ** 3, 4)

        usuarios.append(
            UsuarioSimulado(
                indice=indice,
                comuna=elegida["comuna"],
                latitud=round(lat, 6),
                longitud=round(lng, 6),
                celda=celda_de({"lat": lat, "lng": lng}),
                actividad=actividad,
                preferencias=preferencias,
            )
        )
    return usuarios
