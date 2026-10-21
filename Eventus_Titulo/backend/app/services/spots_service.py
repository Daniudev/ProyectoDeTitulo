"""
El recomendador de zonas, en caliente: de la pregunta a las cinco celdas.

------------------------------------------------------------------------------
Qué contesta y qué NO contesta
------------------------------------------------------------------------------
Contesta *«de las zonas donde ya pasaron cosas, cuáles funcionan mejor para un
evento como el que estás pensando»*. No predice asistencia, no adivina si tu
evento va a salir bien, y no opina sobre zonas donde nunca pasó nada — ahí dice
que no sabe, que es distinto de decir que están mal.

Esa distinción no es modestia: una celda sin historia y una celda mala se ven
igual en un mapa si se las pinta con el mismo color, y las dos afirmaciones son
falsas. Se cuentan aparte, en `sin_evidencia`.

------------------------------------------------------------------------------
Dos fuentes, una sola historia
------------------------------------------------------------------------------
El histórico que alimenta esto son los 1.499 eventos sembrados **más** los
eventos reales que ya ocurrieron en la base. Se mezclan porque son lo mismo —
cosas que pasaron en la ciudad— y se **cuentan por separado** en `alimentado_con`
porque quien lee la recomendación tiene derecho a saber cuánta de esa historia
es de verdad. Un organizador que ve «6 reales» sabe cuánto fiarse; uno que no lo
ve, confía a ciegas.

------------------------------------------------------------------------------
Si no hay modelo, hay heurística — nunca un 503
------------------------------------------------------------------------------
Sin el `.joblib` el endpoint sigue devolviendo 200 y `estado: "heuristica"`, con
la puntuación de tres términos que el proyecto ya tenía en pantalla. Un 503 el
día de la defensa por un archivo que no se copió al contenedor sería la peor
forma posible de perder algo que funciona.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from datetime import date, datetime, timedelta
from functools import lru_cache
from typing import Iterable

from sqlalchemy.orm import Session

from app.core.time import as_aware, utcnow
from app.ml.caracteristicas import MINIMO_ANTECEDENTES, SUAVIZADO, cargar
from app.ml.categorias import SIN_HISTORIA, prototipo_de
from app.ml.geo import celda_de, centro_de_celda, poligono_de_celda
from app.ml.modelo import obtener_modelo, vector
from app.ml.objetivo import VENTANA_DIAS, nivel_de
from app.models.category import Category
from app.models.event import Event
from app.services.analytics_service import AnalyticsService
from app.services.event_service import EventService

#: Cuántos candidatos devuelve. Una lista que se defiende es corta.
CUANTOS_CANDIDATOS = 5

#: Los tres tramos de público, los mismos que ya usaba `spots.js`.
#:
#: `hasta` es el techo del tramo; un aforo sin declarar significa «sin límite» y
#: cuenta como grande, no como cero.
ESCALAS = {
    "pequeno": 300,
    "mediano": 2000,
    "grande": float("inf"),
}

#: El aforo representativo que se le pasa al modelo por cada escala.
AFORO_DE_LA_ESCALA = {"pequeno": 200, "mediano": 800, "grande": 3000}


def sirve_de_antecedente(aforo: int, escala: str) -> bool:
    """
    Si un evento pasado sirve para juzgar una zona a este tamaño de público.

    Un evento **sin aforo declarado sirve para los tres tramos**, y eso es un
    cambio respecto de `spots.js`, que lo trataba como «sin límite» y por tanto
    como grande. El motivo: un aforo sin declarar es una plaza abierta, y una
    plaza abierta acoge tanto una fiesta de junta de vecinos como una fonda de
    cinco mil personas. Mandarlas todas al tramo grande metía las fiestas de
    barrio en la misma bolsa que los conciertos, que es justo lo que el filtro
    viene a evitar. Son el 19 % de los eventos: dejarlos en un solo tramo los
    desperdicia en los otros dos.
    """
    if not aforo:
        return True
    return escala_de(aforo) == escala


def escala_de(aforo: int) -> str:
    """En qué tramo cae un evento con aforo declarado."""
    if not aforo:
        return "grande"
    for nombre, techo in ESCALAS.items():
        if aforo <= techo:
            return nombre
    return "grande"

#: Los pesos de la heurística, los mismos que la pantalla ya enseñaba.
PESOS = {"actividad": 40, "valoracion": 40, "competencia": -20}

#: Por debajo de esta nota, la zona lleva aviso aunque salga primera.
#:
#: 3,5 sobre 5 es el punto donde una valoración deja de ser «normal» y pasa a ser
#: «hubo algo que no funcionó». Es el mismo umbral con el que la ficha del evento
#: decide si el resumen de reseñas se escribe en positivo.
NOTA_QUE_PREOCUPA = 3.5


@dataclass
class Antecedente:
    """Un evento que ya pasó, venga de donde venga."""

    celda: str
    categoria: int
    interes_7d: int
    nota_media: float | None
    cuantas_resenas: int
    latitud: float
    longitud: float
    lugar: str
    aforo: int
    fecha: datetime
    real: bool


@lru_cache(maxsize=1)
def _del_dataset() -> tuple[Antecedente, ...]:
    """Los eventos sembrados, leídos una vez y cacheados."""
    import csv

    from app.ml.caracteristicas import CARPETA_DATOS

    salida = []
    with (CARPETA_DATOS / "eventos_sinteticos.csv").open(encoding="utf-8") as f:
        for fila in csv.DictReader(f):
            salida.append(
                Antecedente(
                    celda=fila["celda"],
                    categoria=int(fila["categoria"]),
                    interes_7d=int(fila["interes_7d"]),
                    nota_media=float(fila["nota_media"]) if fila["nota_media"] else None,
                    cuantas_resenas=int(fila["cuantas_resenas"] or 0),
                    latitud=float(fila["latitud"]),
                    longitud=float(fila["longitud"]),
                    lugar=fila["lugar"],
                    aforo=int(fila["aforo"]) if fila["aforo"] else 0,
                    # `as_aware` y no `fromisoformat` a secas: el CSV guarda las
                    # fechas sin zona y las de la base la llevan, y mezclarlas
                    # revienta al ordenarlas. Es otro sitio más donde aparece lo
                    # mismo; por eso `core/time.py` existe.
                    fecha=as_aware(datetime.fromisoformat(fila["fecha"])),
                    real=False,
                )
            )
    return tuple(salida)


def _de_la_base(db: Session) -> list[Antecedente]:
    """
    Los eventos reales que ya ocurrieron y cuya ventana de interés está cerrada.

    La condición de la ventana es la misma que en el entrenamiento: un evento
    cuenta cuando su `interes_7d` terminó de medirse, no cuando ocurrió. Sin eso,
    la historia de hoy incluiría cifras a medio contar y el modelo recibiría en
    producción algo distinto de lo que vio al entrenarse.
    """
    limite = utcnow() - timedelta(days=VENTANA_DIAS)
    eventos = (
        EventService._consulta_base(db)
        .filter(Event.date < utcnow(), Event.created_at < limite)
        .all()
    )
    if not eventos:
        return []

    ids = [e.id for e in eventos]
    interes = AnalyticsService.interes_de_eventos(db, ids)
    detalle = AnalyticsService.detalle_de_eventos(db, ids)
    nombres = dict(db.query(Category.id, Category.name).all())

    salida = []
    for evento in eventos:
        categoria = prototipo_de(nombres.get(evento.category_id))
        if categoria is None:
            # Una categoría sin equivalente en el histórico no puede alimentar al
            # modelo: no tendría con qué compararla. Se deja fuera y se dice.
            continue
        celda = celda_de(evento)
        if celda is None:
            continue
        datos = detalle.get(evento.id, {})
        salida.append(
            Antecedente(
                celda=celda.clave,
                categoria=categoria,
                interes_7d=interes.get(evento.id, 0),
                nota_media=datos.get("nota_media"),
                cuantas_resenas=datos.get("resenas", 0),
                latitud=float(evento.latitude),
                longitud=float(evento.longitude),
                lugar=evento.location,
                aforo=int(evento.max_attendees or 0),
                fecha=as_aware(evento.date),
                real=True,
            )
        )
    return salida


# ---------------------------------------------------------------------------
# Agregar la historia
# ---------------------------------------------------------------------------
def _agregar(antecedentes: Iterable[Antecedente]) -> dict:
    """Los mismos agregados que ve el modelo al entrenarse, calculados a hoy."""
    por_celda_categoria: dict[tuple[str, int], list[float]] = {}
    por_celda: dict[str, list[float]] = {}
    por_categoria: dict[int, list[float]] = {}
    global_ = [0.0, 0.0, 0.0, 0.0, 0.0, 0.0]

    def sumar(acumulador, a: Antecedente):
        acumulador[0] += 1
        acumulador[1] += a.interes_7d
        if a.nota_media is not None and a.cuantas_resenas > 0:
            acumulador[2] += a.nota_media * a.cuantas_resenas
            acumulador[3] += a.cuantas_resenas
        if a.aforo:
            acumulador[4] += a.aforo
            acumulador[5] += 1

    for a in antecedentes:
        sumar(por_celda_categoria.setdefault((a.celda, a.categoria), [0.0, 0.0, 0.0, 0.0, 0.0, 0.0]), a)
        sumar(por_celda.setdefault(a.celda, [0.0, 0.0, 0.0, 0.0, 0.0, 0.0]), a)
        sumar(por_categoria.setdefault(a.categoria, [0.0, 0.0, 0.0, 0.0, 0.0, 0.0]), a)
        sumar(global_, a)

    return {
        "celda_categoria": por_celda_categoria,
        "celda": por_celda,
        "categoria": por_categoria,
        "global": global_,
    }


def _promedio(acumulador, media_global: float) -> float:
    if not acumulador or acumulador[0] == 0:
        return media_global
    return (acumulador[1] + SUAVIZADO * media_global) / (acumulador[0] + SUAVIZADO)


def _nota(acumulador) -> float:
    if not acumulador or acumulador[3] == 0:
        return 0.0
    return acumulador[2] / acumulador[3]


def _coma(nota: float) -> str:
    """Una nota como se escribe en Chile: «3,0», no «3.0». Va en frases para leer."""
    return f"{nota:.1f}".replace(".", ",")


def _aforo_de_la_zona(acumulador) -> float:
    """El aforo medio de lo que ya se hizo ahí. Cero = nadie lo declaró."""
    if not acumulador or acumulador[5] == 0:
        return 0.0
    return acumulador[4] / acumulador[5]


def _ancla(antecedentes: list[Antecedente], celda: str) -> dict:
    """
    Dónde se planta el candidato: en el recinto con más eventos de la celda.

    En el centro geométrico solo si no hay ninguno recurrente. Es lo que hace que
    la recomendación tenga nombre: «Santander Arena» se puede buscar en el mapa y
    se puede vender; «celda 47» es una coordenada, no una recomendación.
    """
    dentro = [a for a in antecedentes if a.celda == celda]
    cuentas: dict[str, int] = {}
    for a in dentro:
        cuentas[a.lugar] = cuentas.get(a.lugar, 0) + 1
    if cuentas:
        lugar, veces = max(cuentas.items(), key=lambda kv: kv[1])
        if veces >= 2:
            uno = next(a for a in dentro if a.lugar == lugar)
            return {
                "nombre": lugar,
                "entorno": False,
                "latitude": uno.latitud,
                "longitude": uno.longitud,
            }
        punto = centro_de_celda(_celda_desde_clave(celda))
        return {"nombre": f"Entorno de {lugar}", "entorno": True, **punto}
    punto = centro_de_celda(_celda_desde_clave(celda))
    return {"nombre": "Esta zona", "entorno": True, **punto}


def _celda_desde_clave(clave: str):
    from app.ml.geo import Celda

    fila, columna = clave.split(":")
    return Celda(fila=int(fila), columna=int(columna), clave=clave)


# ---------------------------------------------------------------------------
# La respuesta
# ---------------------------------------------------------------------------
def recomendar(
    db: Session,
    *,
    category_id: int | None = None,
    fecha: date | None = None,
    mes: int | None = None,
    dia_semana: int | None = None,
    franja: int | None = None,
    escala: str = "mediano",
    limite: int = CUANTOS_CANDIDATOS,
    incluir_rejilla: bool = False,
) -> dict:
    ahora = utcnow()
    nombres = dict(db.query(Category.id, Category.name).all())
    nombre_categoria = nombres.get(category_id) if category_id else None
    categoria = prototipo_de(nombre_categoria)

    advertencias: list[str] = []

    # ------------------------------------------------------------------
    # Sin categoría no hay recomendación, y esto es una corrección
    # ------------------------------------------------------------------
    # Antes, sin categoría, se contestaba con el promedio de **todas** juntas. Lo
    # probó Daniel y el resultado es indefendible: *«¿por qué me recomiendas un
    # lugar donde no se hacen eventos de lo que yo hago? Si me dedico a la comida
    # y me mandas al Teatro Nescafé, no me sirve»*.
    #
    # Tenía razón, y no es un detalle de presentación: **la categoría es la
    # pregunta, no un filtro**. Toda la señal que este recomendador puede
    # encontrar es de la forma «la música funciona en el eje centro-Ñuñoa, la
    # gastronomía en las plazas de la periferia»; promediando las categorías esa
    # señal se cancela y lo que queda es dónde hay más gente, que el organizador
    # ya sabe.
    if not category_id:
        return {
            "estado": "falta_categoria",
            "escala": escala,
            "modelo": _ficha_del_modelo(obtener_modelo()),
            "alimentado_con": _alimentado_con(db),
            "candidatos": [],
            "rejilla": [],
            "sin_evidencia": 0,
            "advertencias": [
                "Elige de qué es tu evento. Lo que funciona en una zona depende de la "
                "categoría, y sin ella lo único que se puede decir es dónde hay más gente."
            ],
        }

    if categoria is None:
        advertencias.append(
            f"No hay historia de «{nombre_categoria}» en la ciudad, así que no se puede "
            "recomendar una zona para esa categoría todavía."
        )
        return {
            "estado": "sin_historia",
            "modelo": None,
            "alimentado_con": _alimentado_con(db),
            "candidatos": [],
            "rejilla": [],
            "sin_evidencia": 0,
            "advertencias": advertencias,
        }

    todos = [*_del_dataset(), *_de_la_base(db)]

    # ------------------------------------------------------------------
    # La historia se filtra por escala, y esto es lo que hace que la
    # recomendación sirva
    # ------------------------------------------------------------------
    # Sin filtrar, el recomendador contestaba **«haz tu feria de comida para 200
    # personas en el Santander Arena»** —nota 2,8— por encima de la Plaza de Maipú
    # —nota 4,5—. El promedio de esa celda era alto porque ahí se hacen conciertos
    # de tres mil personas, y comparar eso con una feria de barrio no compara
    # nada.
    #
    # El primer intento fue darle al modelo el aforo histórico de la zona como
    # columna, para que pudiera descontar. **No funcionó, y el motivo es el que
    # importa**: en el histórico nadie hizo nunca un evento pequeño en el Arena,
    # así que el modelo no tenía de dónde aprender qué pasa si lo haces. Esa
    # columna quedó última de 97 en importancia.
    #
    # No es un fallo del modelo: es que la pregunta no se puede contestar con
    # esos datos. Y cuando una pregunta no se puede contestar, lo correcto no es
    # extrapolar, es **no compararlas**. Así que la historia se filtra al tramo
    # de público que se está preguntando, y una zona que no tiene tres eventos de
    # ese tamaño pasa a «sin evidencia» — que es la verdad.
    #
    # Es exactamente lo que hacía `spots.js` con su filtro de escala, y se había
    # quedado sin portar.
    relevantes = [
        a
        for a in todos
        if (categoria is None or a.categoria == categoria)
        and sirve_de_antecedente(a.aforo, escala)
    ]
    agregados = _agregar(relevantes)
    media_global = (
        agregados["global"][1] / agregados["global"][0] if agregados["global"][0] else 0.0
    )

    celdas = sorted({a.celda for a in relevantes})
    paquete = obtener_modelo()

    # ------------------------------------------------------------------
    # Sin fecha no se habla de la fecha
    # ------------------------------------------------------------------
    # Antes, faltando la fecha, se usaba **hoy** para todo sin decirlo: el mes de
    # la predicción y la ventana de competencia salían del día en que se hacía la
    # consulta. Lo cazó Daniel: *«¿cómo sabe cuándo haré el evento? No tiene
    # sentido predecir algo sin saber la fecha»*.
    #
    # Tiene razón y son dos problemas distintos. La competencia es una afirmación
    # sobre un momento concreto —«esa semana ya hay dos eventos cerca»— y sin
    # fecha no hay ningún momento del que hablar, así que **no se dice nada**. El
    # mes sí entra en la predicción, porque la estacionalidad es real; lo que se
    # hace sin fecha es usar un mes neutro y avisar de que la cifra es la de un
    # mes cualquiera.
    hay_fecha = fecha is not None
    if hay_fecha:
        mes = fecha.month
        dia_semana = fecha.weekday()
    else:
        mes = mes or ahora.month
        dia_semana = dia_semana if dia_semana is not None else ahora.weekday()
    franja = franja or 20
    aforo = AFORO_DE_LA_ESCALA.get(escala, 800)

    filas = []
    for celda in celdas:
        clave = (celda, categoria) if categoria is not None else None
        acumulador = agregados["celda_categoria"].get(clave) if clave else agregados["celda"].get(celda)
        antecedentes_aqui = acumulador[0] if acumulador else 0
        caracteristicas = {
            f"categoria={categoria}": 1.0,
            f"celda={celda}": 1.0,
            f"mes={mes}": 1.0,
            f"dia_semana={dia_semana}": 1.0,
            f"franja={franja}": 1.0,
            "aforo": float(aforo),
            "sin_aforo": 0.0,
            # La antelación típica del histórico. No es un mando de la pantalla:
            # el organizador pregunta por una zona, no por cuándo anunciarla.
            "antelacion": 30.0,
            "historia_celda_categoria": _promedio(acumulador, media_global),
            "antecedentes": float(antecedentes_aqui),
            "suficientes": 1.0 if antecedentes_aqui >= MINIMO_ANTECEDENTES else 0.0,
            "historia_celda": _promedio(agregados["celda"].get(celda), media_global),
            "historia_categoria": _promedio(
                agregados["categoria"].get(categoria) if categoria else None, media_global
            ),
            "nota_de_la_zona": _nota(acumulador),
            "aforo_de_la_zona": _aforo_de_la_zona(acumulador),
            "competencia": float(_competencia(db, celda, fecha, category_id)) if hay_fecha else 0.0,
            "largo_del_nombre": 35.0,
            "dia_del_mes": 15.0,
            "ruido": 0.5,
            "hash_organizador": 0.0,
        }
        filas.append(
            {
                "celda": celda,
                "antecedentes": antecedentes_aqui,
                "caracteristicas": caracteristicas,
                "nota": _nota(acumulador),
                "competencia": caracteristicas["competencia"],
            }
        )

    con_evidencia = [f for f in filas if f["antecedentes"] >= MINIMO_ANTECEDENTES]
    sin_evidencia = len(filas) - len(con_evidencia)

    # El estado dice si **hay modelo**, no si hubo candidatos. Confundir las dos
    # cosas hacía que una pregunta sin respuesta —ninguna zona con historia
    # suficiente— se anunciara como «el modelo no está disponible», que es un
    # problema completamente distinto y manda a mirar el sitio equivocado.
    estado = "modelo" if paquete else "heuristica"
    if paquete and con_evidencia:
        X = [vector(f["caracteristicas"], paquete.columnas) for f in con_evidencia]
        predicciones = paquete.modelo.predict(X)
        for fila, prediccion in zip(con_evidencia, predicciones):
            fila["prediccion"] = float(prediccion)
            fila["nivel"] = nivel_de(float(prediccion), paquete.terciles)
    else:
        _puntuar_con_heuristica(con_evidencia)

    con_evidencia.sort(key=lambda f: -f["prediccion"])

    # ------------------------------------------------------------------
    # Un recinto, un candidato
    # ------------------------------------------------------------------
    # La lista enseñaba dos y hasta cuatro veces el mismo sitio, y Daniel
    # preguntó por qué. La causa es mía: a las coordenadas del generador se les
    # pone un desplazamiento de ±80 m —para que la celda no sea el recinto
    # disfrazado de zona— y eso cruza el borde cuando el recinto está cerca de
    # uno. La Plaza de Puente Alto acaba repartida en cuatro celdas, y cada una
    # compite por su cuenta.
    #
    # Para el modelo son cuatro zonas distintas y está bien que lo sean: la
    # rejilla es su unidad de medida. Para quien lee la pantalla **son la Plaza
    # de Puente Alto**, y ver el mismo nombre cuatro veces no es un detalle
    # estético: ocupa cuatro de los cinco puestos y esconde cuatro sitios que sí
    # eran distintos.
    #
    # Así que se fusionan por el nombre del ancla: se queda la celda que mejor
    # puntúa —que es la predicción que se enseña— y los hechos se recalculan
    # sobre **todas** sus celdas, que es lo que el organizador entiende por «lo
    # que pasó acá».
    por_recinto: dict[str, dict] = {}
    for fila in con_evidencia:
        fila["ancla"] = _ancla(relevantes, fila["celda"])
        nombre = fila["ancla"]["nombre"]
        if nombre in por_recinto:
            por_recinto[nombre]["celdas"].add(fila["celda"])
            por_recinto[nombre]["competencia"] += fila["competencia"]
            continue
        fila["celdas"] = {fila["celda"]}
        por_recinto[nombre] = fila

    elegidos = list(por_recinto.values())[:limite]
    if estado == "modelo":
        _desglosar(elegidos, con_evidencia, paquete)

    for fila in elegidos:
        fila["sostiene"] = _lo_que_sostiene(relevantes, fila["celdas"], categoria)
        # Los hechos hablan del recinto entero, no de una de sus celdas.
        fila["antecedentes"] = fila["sostiene"].get("eventos", fila["antecedentes"])
        if fila["sostiene"].get("nota") is not None:
            fila["nota"] = fila["sostiene"]["nota"]

    candidatos = [_como_candidato(f, relevantes, paquete, estado) for f in elegidos]

    rejilla = []
    if incluir_rejilla:
        rejilla = [
            {
                "celda": f["celda"],
                "poligono": poligono_de_celda(_celda_desde_clave(f["celda"])),
                "antecedentes": f["antecedentes"],
                "prediccion": round(f.get("prediccion", 0.0), 1),
                "suficiente": f["antecedentes"] >= MINIMO_ANTECEDENTES,
            }
            for f in filas
        ]

    if sin_evidencia:
        advertencias.append(
            f"{sin_evidencia} zonas quedaron fuera por tener menos de {MINIMO_ANTECEDENTES} "
            "eventos anteriores. No se puede decir que sean malas: no se sabe."
        )
    if not hay_fecha:
        advertencias.append(
            "Sin una fecha, la cifra es la de un mes cualquiera y no se puede decir con qué "
            "eventos competirías. Elige el día y la respuesta cambia."
        )
    if estado == "heuristica":
        advertencias.append(
            "El modelo entrenado no está disponible, así que esto sale de la heurística de tres "
            "términos. Ordena razonablemente, pero no predice cuánta gente va a ir."
        )

    return {
        "estado": estado,
        "escala": escala,
        "fecha": fecha.isoformat() if fecha else None,
        "modelo": _ficha_del_modelo(paquete),
        "alimentado_con": _alimentado_con(db),
        "candidatos": candidatos,
        "rejilla": rejilla,
        "sin_evidencia": sin_evidencia,
        "advertencias": advertencias,
    }


#: Cuántos días alrededor de la fecha cuentan como «la misma semana».
DIAS_DE_COMPETENCIA = 3


def _competencia(db: Session, celda: str, cuando: date, category_id: int | None) -> int:
    """
    Cuántos eventos ya anunciados hay en esa celda **la semana del evento**.

    Miraba los siete días siguientes a hoy, que es una pregunta distinta y que
    nadie hizo: si el evento es en diciembre, lo que pase esta semana no le
    afecta en nada.
    """
    desde = datetime.combine(cuando, datetime.min.time()) - timedelta(days=DIAS_DE_COMPETENCIA)
    hasta = datetime.combine(cuando, datetime.max.time()) + timedelta(days=DIAS_DE_COMPETENCIA)
    consulta = EventService._consulta_base(db).filter(
        Event.date >= as_aware(desde), Event.date <= as_aware(hasta)
    )
    if category_id:
        consulta = consulta.filter(Event.category_id == category_id)
    cuantos = 0
    for evento in consulta.all():
        propia = celda_de(evento)
        if propia and propia.clave == celda:
            cuantos += 1
    return cuantos


def _puntuar_con_heuristica(filas: list[dict]) -> None:
    """La puntuación de tres términos, cuando no hay modelo."""
    if not filas:
        return
    max_actividad = max(f["antecedentes"] for f in filas) or 1
    max_competencia = max((f["competencia"] for f in filas), default=0) or 1
    for fila in filas:
        actividad = min(1.0, fila["antecedentes"] / max_actividad)
        valoracion = (fila["nota"] - 1) / 4 if fila["nota"] > 0 else 0.0
        competencia = min(1.0, fila["competencia"] / max_competencia)
        fila["prediccion"] = (
            PESOS["actividad"] * actividad
            + PESOS["valoracion"] * valoracion
            + PESOS["competencia"] * competencia
        )
        fila["nivel"] = (
            "alto" if fila["prediccion"] >= 55 else "medio" if fila["prediccion"] >= 30 else "bajo"
        )


#: De qué está hecha la puntuación, en grupos que se puedan nombrar en pantalla.
#:
#: La ablación se hace por grupo y no columna a columna por una razón práctica:
#: «mes=9» no significa nada para quien lee, y «la temporada» sí. Además las
#: columnas de un mismo grupo están correlacionadas entre sí, así que quitarlas
#: de una en una reparte el efecto y ninguna parece importar.
GRUPOS = {
    "historia": (
        "lo que ya pasó acá",
        ("historia_celda_categoria", "antecedentes", "suficientes", "historia_celda",
         "historia_categoria"),
    ),
    "valoracion": ("cómo se valoró", ("nota_de_la_zona",)),
    "tamano": ("el tamaño del evento", ("aforo", "sin_aforo", "aforo_de_la_zona")),
    "temporada": ("la fecha y la hora", ("mes=", "dia_semana=", "franja=")),
    "competencia": ("lo que ya hay programado", ("competencia",)),
}


def _desglosar(filas: list[dict], referencia: list[dict], paquete) -> None:
    """
    Cuánto aporta cada grupo de columnas, por ablación uno-contra-mediana.

    ------------------------------------------------------------------------
    Qué se hace y por qué así
    ------------------------------------------------------------------------
    Se predice normal; después se vuelve a predecir sustituyendo un grupo de
    columnas por su mediana entre los candidatos —o sea, poniendo esa parte «en
    lo normal»— y la diferencia es lo que ese grupo estaba aportando **a esta
    celda en concreto**. Son cinco predicciones extra por candidato: instantáneo.

    No es una explicación del modelo entero: es por qué **esta zona** está donde
    está, que es la pregunta que hace quien la está mirando. Y se puede comprobar
    una por una contra el histórico, que es lo que la vuelve discutible en vez de
    creíble.

    Se descartó SHAP, que haría lo mismo mejor, por peso: son otra dependencia y
    otros megabytes en la imagen para una pantalla que se mira con cinco filas
    delante. La limitación honesta de la ablación es que si dos grupos se pisan
    —la historia y la valoración se parecen— el reparto entre los dos es
    discutible; el total no.
    """
    if not filas or not paquete:
        return
    columnas = paquete.columnas
    base = [vector(f["caracteristicas"], columnas) for f in filas]
    predicciones = paquete.modelo.predict(base)

    # La mediana sale de **todas las zonas con historia**, no de los cinco
    # elegidos. Fue el primer intento y salía todo en cero: los cinco finalistas
    # se parecen entre sí, así que sustituir una de sus columnas por la mediana
    # de ellos mismos no mueve nada. La comparación que informa es «contra una
    # zona cualquiera de la ciudad», no «contra las otras cuatro finalistas».
    poblacion = [vector(f["caracteristicas"], columnas) for f in (referencia or filas)]
    medianas = {
        nombre: float(np.median([fila[i] for fila in poblacion]))
        for i, nombre in enumerate(columnas)
    }

    for clave, (titulo, prefijos) in GRUPOS.items():
        afectadas = [
            i
            for i, nombre in enumerate(columnas)
            if any(nombre == p or nombre.startswith(p) for p in prefijos)
        ]
        if not afectadas:
            continue
        # Un grupo que vale lo mismo en todas las zonas no puede explicar por qué
        # una está por encima de otra. El aforo es el caso: lo fija quien
        # pregunta, así que es idéntico en las cinco. Se omite en vez de
        # dibujarle una barra en cero, que parecería «no importa» cuando lo que
        # pasa es «no distingue».
        if all(
            len({fila[i] for fila in poblacion}) == 1 for i in afectadas
        ):
            continue
        sin_el_grupo = [list(fila) for fila in base]
        for fila in sin_el_grupo:
            for i in afectadas:
                fila[i] = medianas[columnas[i]]
        aplanadas = paquete.modelo.predict(sin_el_grupo)
        for fila, entera, plana in zip(filas, predicciones, aplanadas):
            fila.setdefault("partes", {})[clave] = {
                "titulo": titulo,
                "aporta": float(entera - plana),
            }

    # Las barras se dibujan relativas al aporte más grande de la pantalla, no a
    # una escala inventada: lo que se compara es un grupo contra otro.
    mayor = max(
        (abs(p["aporta"]) for f in filas for p in f.get("partes", {}).values()), default=0.0
    ) or 1.0
    for fila in filas:
        for parte in fila.get("partes", {}).values():
            parte["fraccion"] = min(1.0, abs(parte["aporta"]) / mayor)


def _intervalo(prediccion: float, paquete) -> dict | None:
    """
    Entre cuántas y cuántas personas, de verdad.

    Sale de los percentiles de los residuos que midió el entrenamiento sobre
    cortes que el modelo no había visto, y están guardados en los metadatos. Es
    ancho —unas 38 personas— y ese ancho es el honesto: se comprobó que el
    intervalo estrecho que salía de la dispersión entre los árboles cubría el
    28 % de los casos cuando decía cubrir el 80.

    Un número solo promete una precisión que no existe, y quien lea «24
    personas» va a planificar para 24.
    """
    residuos = ((paquete.metadatos or {}).get("intervalos") or {}).get("por_residuos")
    if not residuos:
        return None
    return {
        "desde": max(0, round(prediccion + residuos["desde"])),
        "hasta": round(prediccion + residuos["hasta"]),
        "cubre": residuos.get("cobertura"),
    }


#: Cuántos recintos se nombran al decir dónde se hicieron los eventos.
#: Dos, porque la frase tiene que caber en una línea y porque a partir del
#: tercero deja de ser un dato y pasa a ser una lista.
CUANTOS_LUGARES = 2


def _lo_que_sostiene(
    antecedentes: list[Antecedente], celdas: set[str], categoria: int | None
) -> dict:
    """
    El detalle comprobable de una zona: desde cuándo, dónde y cuántos reseñados.

    Existe porque «29 eventos acá» es cierto y no se puede comprobar. Con el
    tramo de fechas y los recintos con nombre, quien lo lee puede ir a buscarlos
    —o reconocerlos— y eso es la diferencia entre un dato y una afirmación.
    """
    dentro = [
        a
        for a in antecedentes
        if a.celda in celdas and (categoria is None or a.categoria == categoria)
    ]
    if not dentro:
        return {}

    cuentas: dict[str, int] = {}
    for a in dentro:
        cuentas[a.lugar] = cuentas.get(a.lugar, 0) + 1
    lugares = sorted(cuentas.items(), key=lambda kv: -kv[1])[:CUANTOS_LUGARES]

    fechas = sorted(a.fecha for a in dentro)
    con_nota = sum(1 for a in dentro if a.nota_media is not None)
    notas = [
        (a.nota_media, a.cuantas_resenas)
        for a in dentro
        if a.nota_media is not None and a.cuantas_resenas
    ]
    peso = sum(c for _, c in notas)
    return {
        "eventos": len(dentro),
        "nota": round(sum(n * c for n, c in notas) / peso, 1) if peso else None,
        "celdas": len(celdas),
        "desde": fechas[0].date().isoformat(),
        "hasta": fechas[-1].date().isoformat(),
        "lugares": [{"nombre": nombre, "cuantos": cuantos} for nombre, cuantos in lugares],
        "con_nota": con_nota,
        "reales": sum(1 for a in dentro if a.real),
    }


def _como_candidato(fila, antecedentes, paquete, estado) -> dict:
    return {
        "celda": fila["celda"],
        "poligono": poligono_de_celda(_celda_desde_clave(fila["celda"])),
        "ancla": fila.get("ancla") or _ancla(antecedentes, fila["celda"]),
        "prediccion": round(fila["prediccion"], 1),
        "nivel": fila["nivel"],
        "antecedentes": fila["antecedentes"],
        "nota_de_la_zona": round(fila["nota"], 1) if fila["nota"] else None,
        "competencia": int(fila["competencia"]),
        "sostiene": fila.get("sostiene"),
        "partes": fila.get("partes"),
        "intervalo": _intervalo(fila["prediccion"], paquete) if estado == "modelo" else None,
        "porque": _porque(fila, paquete, estado),
    }


def _porque(fila, paquete, estado) -> list[str]:
    """
    Por qué esta zona, en frases que se puedan leer en voz alta.

    No es una explicación del modelo —eso sería el gráfico de importancias— sino
    las tres o cuatro cosas concretas de **esta** celda que la ponen donde está.
    Cada una es trazable a filas del histórico, que es lo que permite que alguien
    pregunte «¿de dónde sacaste eso?» y haya respuesta.
    """
    razones = [
        f"{int(fila['antecedentes'])} eventos anteriores acá",
    ]
    if fila["nota"]:
        razones.append(f"nota media de {_coma(fila['nota'])} en los que se reseñaron")
        # El aviso que evita una recomendación que suena mejor de lo que es.
        #
        # Pasa de verdad y está medido: para una feria de comida, el centro sale
        # arriba con nota 2,8 mientras la Plaza de Maipú tiene 4,5. Y el modelo
        # **no se está equivocando**: al centro va más gente porque vive más
        # gente cerca, y eso es lo que predice. Lo que no puede ver es que la
        # gente que fue lo pasó peor, porque la calidad del organizador —la mitad
        # de por qué el centro sale alto— no es una columna que exista.
        #
        # Callarlo sería vender «el mejor sitio» cuando lo que se midió es «el
        # sitio con más gente». Son dos cosas distintas y el organizador tiene
        # derecho a elegir cuál quiere.
        if fila["nota"] < NOTA_QUE_PREOCUPA:
            razones.append(
                f"ojo: de los que fueron, la valoración es baja ({_coma(fila['nota'])} de 5). "
                "Acá llega más gente, no necesariamente lo pasa mejor"
            )
    if fila["competencia"]:
        razones.append(f"{int(fila['competencia'])} eventos ya programados cerca esta semana")
    else:
        razones.append("no hay nada más programado cerca esta semana")
    if estado == "heuristica":
        razones.append("puntuación de tres términos: el modelo entrenado no está disponible")
    return razones


def _ficha_del_modelo(paquete) -> dict | None:
    if not paquete:
        return None
    metadatos = paquete.metadatos or {}
    anidada = metadatos.get("anidada", {})
    return {
        "version": metadatos.get("version", "v1"),
        "familia": metadatos.get("familia"),
        "mae": anidada.get("mae"),
        "mae_b3": anidada.get("mae_b3"),
        "spearman": anidada.get("spearman"),
        "medido_sobre": anidada.get("n"),
    }


def _alimentado_con(db: Session) -> dict:
    sembrados = _del_dataset()
    reales = _de_la_base(db)
    return {
        "eventos": len(sembrados) + len(reales),
        "sinteticos": len(sembrados),
        "reales": len(reales),
        "celdas": len({a.celda for a in (*sembrados, *reales)}),
    }


# ---------------------------------------------------------------------------
# Qué dijo la gente de los eventos de una zona
# ---------------------------------------------------------------------------
def resenas_de_la_zona(
    db: Session, celda: str, category_id: int | None = None, tope: int = 120
) -> dict:
    """
    Las reseñas con texto de los eventos que ya ocurrieron en una celda.

    ------------------------------------------------------------------------
    Para qué, y por qué no la escribe un modelo
    ------------------------------------------------------------------------
    El recomendador dice **dónde** y con cuánta gente contar. Esto contesta la
    pregunta siguiente, que es la que un organizador hace de verdad: *«y los que
    fueron, ¿de qué se quejaron?»*. Una nota de 3,1 no dice si el problema fue el
    sonido, la comida o que no había dónde estacionar — y esas tres se arreglan
    de forma distinta.

    Lo que sale de acá son **los textos**, en crudo. El análisis por aspectos lo
    hace `aspectos.js` en el cliente, que ya existía y ya está probado, y que
    **cita en vez de redactar**: enseña la frase literal de quien la escribió. Un
    resumen generado podría poner en boca de alguien algo que no dijo, y esto es
    un producto sobre la reputación de terceros.

    Solo hay texto de eventos reales: los 1.499 sembrados tienen nota pero no
    reseña escrita. Así que la cobertura es parcial y la pantalla tiene que poder
    decir «todavía nadie ha escrito nada de esta zona», que es verdad y no un
    error.
    """
    eventos = (
        EventService._consulta_base(db)
        .filter(Event.date < utcnow())
        .all()
    )
    ids = []
    for evento in eventos:
        if category_id and evento.category_id != category_id:
            continue
        propia = celda_de(evento)
        if propia and propia.clave == celda:
            ids.append(evento.id)

    if not ids and category_id:
        # Sin eventos de esa categoría en la zona, se mira la zona entera.
        #
        # Lo pidió la pantalla: filtrando por categoría, muchas zonas quedaban
        # con una reseña o ninguna, y una tarjeta que casi siempre dice «no hay
        # nada» deja de mirarse. Lo que dijo la gente de **otros** eventos del
        # mismo sitio sigue sirviendo —el estacionamiento, el ruido y el acceso
        # son del lugar, no de la categoría— siempre que se diga que son de otro
        # tipo, que es lo que hace `mezclada`.
        return {**resenas_de_la_zona(db, celda, None, tope), "mezclada": True}
    if not ids:
        return {"eventos": 0, "resenas": [], "mezclada": False}

    from app.models.review import Review
    from app.models.user import User

    filas = (
        db.query(Review, User.first_name)
        .join(User, User.id == Review.user_id)
        .filter(
            Review.event_id.in_(ids),
            Review.texto.isnot(None),
            Review.texto != "",
        )
        .order_by(Review.created_at.desc())
        .limit(tope)
        .all()
    )
    return {
        "eventos": len(ids),
        "mezclada": False,
        "resenas": [
            {"id": r.id, "autor": nombre, "texto": r.texto, "estrellas": r.rating}
            for r, nombre in filas
        ],
    }
