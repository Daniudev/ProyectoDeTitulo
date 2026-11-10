"""
El catálogo de planes: precios, límites y qué incluye cada uno.

**Todo lo que se puede negociar vive aquí y en ningún otro sitio.** Los precios y
los límites son decisiones de negocio que se van a mover —Daniel ya lo dijo al
fijarlos el 23 de agosto de 2026— y una decisión que se va a mover repartida por
seis archivos es una decisión que la próxima vez se cambia mal.

------------------------------------------------------------------------
El modelo, en tres líneas
------------------------------------------------------------------------
    gratis        1 evento activo a la vez, ventana estándar, sin prioridad,
                  1 imagen por evento
    por evento    se paga un evento suelto: se publica además del gratuito,
                  va destacado con ventana ampliada y admite 5 imágenes
    productora    suscripción mensual: eventos ilimitados, todos destacados
                  con 5 imágenes, más el recomendador de zonas y asesoría

El plan es de la **cuenta**; el destacado es del **evento**. Son dos cosas
distintas a propósito: un organizador gratuito puede pagar por un evento concreto
sin suscribirse a nada, que es el caso más común y el que hace que el escalón de
gratis a pago no sea un salto al vacío.

------------------------------------------------------------------------
El límite es de eventos ACTIVOS, no de eventos en total
------------------------------------------------------------------------
Un evento que ya ocurrió deja de contar. La consecuencia es deliberada: un
organizador del plan gratuito puede hacer un evento al mes durante años sin pagar
nunca, y está bien —no es el cliente, es el inventario que hace que la plataforma
valga la pena para quien busca algo que hacer.

Lo que dispara el pago es necesitar **dos cosas a la vez**, que es exactamente
cuando alguien deja de ser un vecino organizando algo y empieza a ser un negocio.
Un límite sobre el total acumulado castigaría al vecino constante y dejaría pasar
gratis a la productora que hace tres eventos y desaparece: al revés de lo que
tiene sentido.

------------------------------------------------------------------------
Pagar compra ANTES y MÁS ARRIBA, nunca EXISTIR
------------------------------------------------------------------------
Un evento gratuito **siempre** aparece en la búsqueda, siempre tiene su página y
siempre entra al mapa dentro de la ventana estándar. Pagar adelanta su entrada al
mapa y lo sube en las listas. Nadie queda invisible.

No es un escrúpulo, es el negocio: si los eventos gratuitos no se vieran, quien
busca algo que hacer encontraría menos, volvería menos, y entonces la visibilidad
que se vende valdría menos. Es la espiral con la que se hunden los marketplaces
que se monetizan por encima de su propio inventario.
"""
from __future__ import annotations

GRATIS = "gratis"
POR_EVENTO = "por_evento"
PRODUCTORA = "productora"

# La ventana estándar del mapa, en días. Es el horizonte con el que alguien planea
# una salida: ver `routes/events.py`.
VENTANA_ESTANDAR_DIAS = 14

# La ventana que compra un evento pagado. Dos meses es antelación de campaña: da
# tiempo a que alguien reserve la fecha, que es lo que un organizador está
# comprando de verdad.
VENTANA_AMPLIADA_DIAS = 60

# Precios en pesos chilenos, sin IVA.
#
# Son **anclas para validar, no datos de mercado**. Fijadas por Daniel el 23 de
# agosto de 2026 con este razonamiento:
#
#   - El evento suelto tiene que costar claramente menos que la pauta de Instagram
#     que ese mismo organizador pagaría para el mismo evento (~$20-50 mil), o no
#     hay decisión que tomar.
#   - El plan mensual equivale a tres eventos sueltos: se paga solo si publicas
#     más de tres al mes, que es justo el perfil de una productora.
#   - Lo que sostiene el precio del plan es el recomendador. Su valor no es «más
#     visitas», es **no arrendar el recinto equivocado**, y eso son entre $200 mil
#     y $2 millones.
#
# Pendiente: validarlos con 3 o 4 organizadores reales (una productora chica, un
# municipio, un colectivo). Es la misma clase de tarea externa que las 50
# consultas del buscador, y es la diferencia entre «propusimos estos precios» y
# «los preguntamos».
PRECIO_POR_EVENTO_CLP = 12_990
PRECIO_PRODUCTORA_MENSUAL_CLP = 39_990

def en_pesos(monto: int) -> str:
    """
    Un monto en pesos chilenos, escrito como se escribe en Chile: `$12.990`.

    ------------------------------------------------------------------------
    Por qué existe esta función de tres líneas
    ------------------------------------------------------------------------
    Porque lo que había era `f"${monto:,}".replace(",", ".")`, y ese `.replace`
    **no distingue el separador de miles de una coma del texto**. Metido dentro de
    un `f-string` largo se llevaba por delante la puntuación de la frase entera.
    Así salía el 402 del cupo, medido el 24 de agosto de 2026:

        «Puedes esperar a que termine. darlo de baja. publicar este evento por…»

    Tres oraciones donde había una enumeración, con minúscula detrás de cada
    punto. No es un error que rompa nada: es un mensaje que se lee como escrito a
    medias, y es el mensaje que ve alguien justo en el momento en que se le está
    pidiendo pagar.

    La lección, que es la de siempre en este proyecto: un `.replace` sobre el
    texto ya montado no sabe qué parte es dato y qué parte es prosa. Se formatea el
    dato, y se formatea antes.
    """
    return f"${monto:,}".replace(",", ".")


PLANES = {
    GRATIS: {
        "nombre": "Gratis",
        "precio_clp": 0,
        "periodo": None,
        "eventos_activos": 1,
        "ventana_dias": VENTANA_ESTANDAR_DIAS,
        "destaca_eventos": False,
        "recomendador": False,
        "asesoria": False,
        "imagenes": 1,
        "renovable_dias_antes": None,
        # Una línea: lo que incluye lo dicen las filas de la pantalla de Planes.
        "descripcion": "Para quien organiza algo de vez en cuando.",
    },
    POR_EVENTO: {
        "nombre": "Evento destacado",
        "precio_clp": PRECIO_POR_EVENTO_CLP,
        "periodo": "evento",
        # No es un plan de cuenta: se compra por evento. El cupo que otorga es
        # de un evento adicional, y por eso aquí es 1.
        "eventos_activos": 1,
        "ventana_dias": VENTANA_AMPLIADA_DIAS,
        "destaca_eventos": True,
        "recomendador": False,
        "asesoria": False,
        "imagenes": 5,
        "renovable_dias_antes": None,
        "descripcion": "Destaca un evento suelto, sin suscripción.",
    },
    PRODUCTORA: {
        "nombre": "Productora",
        "precio_clp": PRECIO_PRODUCTORA_MENSUAL_CLP,
        "periodo": "mes",
        "eventos_activos": None,          # sin límite
        "ventana_dias": VENTANA_AMPLIADA_DIAS,
        "destaca_eventos": True,
        "recomendador": True,
        "asesoria": True,
        "imagenes": 5,
        # Es mensual y vence (`PagoService.vencer_planes`). En su última semana
        # se puede pagar el mes siguiente, que se suma al que queda: sin esto,
        # renovar obligaba a dejarlo vencer y los eventos perdían el destacado
        # hasta volver a pagar. Vive aquí para que la pantalla lo lea del
        # catálogo en vez de repetir el número.
        "renovable_dias_antes": 7,
        "descripcion": "Para quien organiza todos los meses.",
    },
}

# Los planes que se pueden tener como cuenta. `por_evento` no está: es una compra,
# no una suscripción.
PLANES_DE_CUENTA = (GRATIS, PRODUCTORA)


def plan_valido(nombre: str) -> bool:
    """Si es un plan que una cuenta puede tener."""
    return nombre in PLANES_DE_CUENTA


def limite_de_eventos_activos(plan: str) -> int | None:
    """Cuántos eventos activos permite el plan. `None` es sin límite."""
    return PLANES.get(plan, PLANES[GRATIS])["eventos_activos"]


def ventana_de(plan: str) -> int:
    """Cuántos días antes entra al mapa un evento de este plan."""
    return PLANES.get(plan, PLANES[GRATIS])["ventana_dias"]


def limite_de_imagenes(plan: str, evento_destacado: bool = False) -> int:
    """
    Cuántas imágenes admite un evento: **1 gratis, 5 pagando.**

    ------------------------------------------------------------------------
    Es un extra pequeño a propósito
    ------------------------------------------------------------------------
    Decisión de Daniel del 24 de agosto de 2026, y sus palabras describen bien lo
    que tiene que ser: «algo como un mini extra, no muy influyente pero puede
    ayudar a captar».

    Y esa medida importa. Cuatro imágenes más ayudan a que una feria se explique
    —se ve el sitio, la gente, los puestos— pero **no cambian nada de lo que el
    mapa muestra o esconde**, ni el orden de nadie, ni la posición. O sea que
    encaja en el principio del que cuelga la credibilidad del producto entero: lo
    pagado puede añadir, nunca quitar; puede enfatizar, nunca esconder.

    Si esto fuera «gratis publica sin imagen», sería otra cosa: sería vender la
    existencia, y un evento sin ninguna imagen en una lista donde los demás la
    tienen queda invisible de hecho. Por eso el plan gratuito tiene **una** y no
    cero.

    ------------------------------------------------------------------------
    Vale la vía por la que se pagó, no el plan
    ------------------------------------------------------------------------
    `evento_destacado` está para eso. Un organizador del plan gratuito que compra
    la promoción de **un** evento suelto tiene sus cinco imágenes en ese evento —
    pagó por él— y sigue con una en el resto. Mirar solo el plan de la cuenta le
    cobraría la suscripción entera para conseguir lo que ya compró.

    Es la misma forma que tiene el resto del modelo: el plan es de la cuenta y el
    destacado es del evento, y son dos cosas distintas a propósito.
    """
    if evento_destacado:
        return PLANES[POR_EVENTO]["imagenes"]
    return PLANES.get(plan, PLANES[GRATIS])["imagenes"]


def tiene_recomendador(plan: str) -> bool:
    """
    Si el plan incluye el recomendador de zonas.

    Se escribió antes que el recomendador, porque era la comprobación que iba a
    necesitar, y se quedó sin usar: hasta el 9 de noviembre de 2026 «dónde
    publicar» le contestaba a cualquiera con sesión mientras la pantalla de
    Planes lo vendía como de Productora. Desde entonces la usan las dos rutas
    del recomendador en `routes/analytics.py`.

    El argumento de la defensa se apoya en ella — el componente de Machine
    Learning no es un requisito que se rellenó, es lo único del producto por lo
    que un organizador pagaría.
    """
    return PLANES.get(plan, PLANES[GRATIS])["recomendador"]
