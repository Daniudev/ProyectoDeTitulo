"""
Lo que el buscador saca de una consulta **por reglas**: cuándo, dónde y si es gratis.

El clasificador contesta una sola cosa —de qué categoría habla la consulta— y todo
lo demás va acá. La división no es por comodidad, es por dónde cada técnica es más
confiable:

- **Una fecha relativa no se aprende, se calcula.** «Este finde» dicho un jueves y
  dicho un domingo son dos rangos distintos, y ningún modelo entrenado sobre texto
  puede saber qué día es hoy. Lo único que hace falta es reconocer la expresión.
- **Las comunas son una lista cerrada.** Son 52 en la Región Metropolitana; un modelo
  que las «aprendiera» de 300 ejemplos se equivocaría con las que no vio, y una lista
  no se equivoca con ninguna.
- **«Gratis» es una palabra**, y el evento ya trae `is_free`.

Mezclar ML donde aporta y reglas donde son más confiables es una decisión de diseño,
y es la que se defiende en el informe.

**Lo que esto no es: un resultado medido.** Estas reglas se escribieron después de
haber leído las consultas del test externo, así que medir su acierto sobre ese test
no valdría nada —sería medir cuánto se acuerda quien las escribió—. El número que se
reporta es el del clasificador, cuyo entrenamiento lo escribió alguien que no vio el
test. Ver `README.md`.
"""
from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field
from datetime import date, timedelta

# ---------------------------------------------------------------------------
# Normalizar
# ---------------------------------------------------------------------------


def normalizar(texto: str) -> str:
    """Minúsculas, sin tildes y con la ñ como n: «Ñuñoa» y «nunoa» son lo mismo."""
    sin_tildes = unicodedata.normalize("NFD", texto.lower())
    sin_tildes = "".join(c for c in sin_tildes if unicodedata.category(c) != "Mn")
    return re.sub(r"\s+", " ", sin_tildes).strip()


def _palabras(frase: str) -> str:
    """Un patrón que solo calza palabras enteras: «once» no está dentro de «doce»."""
    return r"(?<![a-z0-9])" + frase + r"(?![a-z0-9])"


# ---------------------------------------------------------------------------
# Dónde
# ---------------------------------------------------------------------------

# Las 52 comunas de la Región Metropolitana. Una lista cerrada y oficial.
COMUNAS = [
    "Alhué", "Buin", "Calera de Tango", "Cerrillos", "Cerro Navia", "Colina", "Conchalí",
    "Curacaví", "El Bosque", "El Monte", "Estación Central", "Huechuraba", "Independencia",
    "Isla de Maipo", "La Cisterna", "La Florida", "La Granja", "La Pintana", "La Reina",
    "Lampa", "Las Condes", "Lo Barnechea", "Lo Espejo", "Lo Prado", "Macul", "Maipú",
    "María Pinto", "Melipilla", "Ñuñoa", "Padre Hurtado", "Paine", "Pedro Aguirre Cerda",
    "Peñaflor", "Peñalolén", "Pirque", "Providencia", "Pudahuel", "Puente Alto", "Quilicura",
    "Quinta Normal", "Recoleta", "Renca", "San Bernardo", "San Joaquín", "San José de Maipo",
    "San Miguel", "San Pedro", "San Ramón", "Santiago", "Talagante", "Tiltil", "Vitacura",
]

# Cómo se escriben de verdad algunas. Solo abreviaturas de uso general, no barrios:
# un barrio cae en una comuna u otra según a quién se le pregunte.
ABREVIATURAS = {
    "pac": "Pedro Aguirre Cerda",
    "est central": "Estación Central",
    "estacion central": "Estación Central",
    "santiago centro": "Santiago",
    "stgo centro": "Santiago",
    "til til": "Tiltil",
}

# «Santiago» a secas casi nunca es la comuna: es la ciudad. Quien escribe «eventos en
# santiago» no está pidiendo el centro, está pidiendo la ciudad, y filtrar por la
# comuna le escondería todo lo demás. Se reconoce y se dice, pero no filtra.
LA_CIUDAD = ["santiago", "stgo", "stg", "region metropolitana", "rm"]

# «Cerca» sin comuna: lo único que lo resuelve es la ubicación de quien pregunta, y
# eso lo tiene el navegador, no el servidor.
CERCA = ["cerca", "cerquita", "cercano", "cercana", "cercanos", "cercanas"]

# Comunas que también son palabras o fechas de uso común: «el día de la
# independencia», «una colina», «la reina del sur», «San Pedro de Atacama». Solo
# cuentan como comuna si se dicen como lugar: «en Colina», «comuna de Independencia»,
# o si son lo único que se escribió.
AMBIGUAS = {"Independencia", "Colina", "La Reina", "San Pedro", "El Monte", "Padre Hurtado", "Paine", "Lampa"}
PREFIJOS_DE_LUGAR = r"(?:en|comuna de|comuna|por|de la comuna de|cerca de|sector)\s+$"

# Un lugar que lleva el nombre de una comuna no es la comuna: el Parque Padre Hurtado
# está en La Reina, y la avenida Providencia cruza tres comunas.
NO_ES_LA_COMUNA = r"(?:parque|plaza|avenida|av|calle|mall|hospital|teatro|estadio|cerro)\s+$"


def _indice_de_lugares() -> list[tuple[str, str]]:
    """(patrón normalizado, comuna), los más largos primero: «San José de Maipo» antes que «Maipú»."""
    # «Santiago» solo no entra: es la ciudad (ver `LA_CIUDAD`). La comuna se pide con
    # «santiago centro», que está en las abreviaturas.
    pares = [(normalizar(c), c) for c in COMUNAS if c != "Santiago"]
    pares += [(normalizar(k), v) for k, v in ABREVIATURAS.items()]
    return sorted(pares, key=lambda p: len(p[0]), reverse=True)


_LUGARES = _indice_de_lugares()


# ---------------------------------------------------------------------------
# Cuánto cuesta
# ---------------------------------------------------------------------------

# Barato no es gratis: es un tope de precio, y lo gratis también cabe debajo.
BARATO = ["barato", "barata", "baratos", "baratas", "baratito", "economico", "economica",
          "economicos", "economicas", "a luca", "lucas", "low cost", "poca plata"]
TOPE_BARATO = 5000

GRATIS = [
    "gratis", "gratuito", "gratuita", "gratuitos", "gratuitas", "free", "sin costo",
    "entrada liberada", "liberado", "liberada", "no cueste", "no cuesten", "sin pagar",
    "no pagar", "0 pesos",
]


# ---------------------------------------------------------------------------
# Cuándo
# ---------------------------------------------------------------------------

DIAS = ["lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo"]

MESES = [
    "enero", "febrero", "marzo", "abril", "mayo", "junio",
    "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
]


def _primero_del_mes_siguiente(dia: date) -> date:
    return (dia.replace(day=28) + timedelta(days=4)).replace(day=1)

FINDE = ["fin de semana largo", "finde largo", "fin de semana", "fin de semna", "finde", "fds",
         "weekend", "fin d semana"]


@dataclass
class Interpretacion:
    """Lo que las reglas encontraron, con el trozo de texto que lo justifica."""

    comuna: str | None = None
    en_la_ciudad: bool = False
    cerca: bool = False
    gratis: bool = False
    barato: bool = False
    desde: date | None = None
    hasta: date | None = None
    cuando: str | None = None
    # Los trozos que ya se usaron, para no volver a contarlos como términos libres.
    usados: list[str] = field(default_factory=list)


def _buscar(texto: str, frases: list[str]) -> str | None:
    for frase in sorted(frases, key=len, reverse=True):
        m = re.search(_palabras(re.escape(frase)), texto)
        if m:
            return m.group(0)
    return None


def _proximo(hoy: date, indice_dia: int) -> date:
    """El próximo día de la semana con ese índice (lunes = 0), hoy incluido."""
    return hoy + timedelta(days=(indice_dia - hoy.weekday()) % 7)


def _cuando(texto: str, hoy: date) -> tuple[date, date, str, str] | None:
    """(desde, hasta, cómo se dice, trozo usado) de la primera expresión de tiempo que calce."""
    domingo = hoy + timedelta(days=6 - hoy.weekday())

    trozo = _buscar(texto, ["pasado manana"])
    if trozo:
        d = hoy + timedelta(days=2)
        return d, d, "pasado mañana", trozo

    # «mañana» es el día de mañana, salvo que sea la franja: «en la mañana».
    m = re.search(_palabras("manana"), texto)
    if m and not re.search(r"(en|por|de|la) (la )?manana$", texto[: m.end()]):
        d = hoy + timedelta(days=1)
        return d, d, "mañana", m.group(0)

    trozo = _buscar(texto, ["hoy", "esta noche", "hoy en la noche", "ahora", "ahorita"])
    if trozo:
        return hoy, hoy, "hoy", trozo

    # Fechas con nombre propio. Van primero porque llevan palabras que otras reglas
    # leerían mal: «año nuevo», «fin de mes».
    trozo = _buscar(texto, ["fiestas patrias", "dieciocho", "18 de septiembre"])
    if trozo:
        anio = hoy.year if (hoy.month, hoy.day) <= (9, 19) else hoy.year + 1
        return date(anio, 9, 17), date(anio, 9, 19), "en Fiestas Patrias", trozo

    trozo = _buscar(texto, ["navidad", "nochebuena"])
    if trozo:
        anio = hoy.year if (hoy.month, hoy.day) <= (12, 25) else hoy.year + 1
        return date(anio, 12, 24), date(anio, 12, 25), "en Navidad", trozo

    trozo = _buscar(texto, ["ano nuevo", "fin de ano"])
    if trozo:
        anio = hoy.year if (hoy.month, hoy.day) <= (12, 31) else hoy.year + 1
        return date(anio, 12, 31), date(anio + 1, 1, 1), "en Año Nuevo", trozo

    trozo = _buscar(texto, ["fin de mes", "fines de mes"])
    if trozo:
        ultimo = _primero_del_mes_siguiente(hoy) - timedelta(days=1)
        return max(hoy, ultimo - timedelta(days=6)), ultimo, "a fin de mes", trozo

    # Un día con número: «el 31 de octubre», «15 de noviembre», «el 15».
    m = re.search(r"(?<![a-z0-9])(?:el\s+)?(\d{1,2})\s+de\s+(" + "|".join(MESES) + r")(?![a-z])", texto)
    if m:
        dia, mes = int(m.group(1)), MESES.index(m.group(2)) + 1
        try:
            d = date(hoy.year, mes, dia)
            if d < hoy:
                d = date(hoy.year + 1, mes, dia)
            return d, d, f"el {dia} de {MESES[mes - 1]}", m.group(0)
        except ValueError:
            pass
    m = re.search(r"(?<![a-z0-9])el\s+(\d{1,2})(?![0-9])(?!\s*(?:lucas|pesos|personas))", texto)
    if m and 1 <= int(m.group(1)) <= 31:
        dia = int(m.group(1))
        mes_ref = hoy if dia >= hoy.day else _primero_del_mes_siguiente(hoy)
        try:
            d = date(mes_ref.year, mes_ref.month, dia)
            return d, d, f"el {dia} de {MESES[d.month - 1]}", m.group(0)
        except ValueError:
            pass

    # El fin de semana que viene, dicho a propósito: si hoy ya es finde, el siguiente.
    trozo = _buscar(
        texto,
        ["finde que viene", "fin de semana que viene", "proximo finde", "proximo fin de semana",
         "el otro finde", "siguiente finde"],
    )
    if trozo:
        viernes = _proximo(hoy, 4) if hoy.weekday() < 4 else _proximo(hoy + timedelta(days=3), 4)
        return viernes, viernes + timedelta(days=2), "el próximo fin de semana", trozo

    trozo = _buscar(texto, FINDE)
    if trozo:
        # De viernes a domingo: en Chile el carrete del viernes es fin de semana
        # (decisión de Daniel, 21 oct). Dicho un viernes, sábado o domingo es el que
        # está pasando, desde hoy; si no, el que viene.
        if hoy.weekday() >= 4:
            return hoy, domingo, "este fin de semana", trozo
        viernes = _proximo(hoy, 4)
        return viernes, viernes + timedelta(days=2), "este fin de semana", trozo

    trozo = _buscar(texto, ["proxima semana", "la otra semana", "semana que viene"])
    if trozo:
        lunes = domingo + timedelta(days=1)
        return lunes, lunes + timedelta(days=6), "la próxima semana", trozo

    trozo = _buscar(texto, ["esta semana"])
    if trozo:
        return hoy, domingo, "esta semana", trozo

    trozo = _buscar(texto, ["este mes"])
    if trozo:
        return hoy, _primero_del_mes_siguiente(hoy) - timedelta(days=1), "este mes", trozo

    # Antes que «pronto»: «el próximo mes» contiene «próximo», y esa regla lo leía
    # como las próximas dos semanas. Lo cazó Daniel buscando «feria el próximo mes».
    trozo = _buscar(
        texto,
        ["proximo mes", "proxima mes", "el otro mes", "mes que viene", "siguiente mes", "mes siguiente"],
    )
    if trozo:
        inicio = _primero_del_mes_siguiente(hoy)
        return inicio, _primero_del_mes_siguiente(inicio) - timedelta(days=1), f"en {MESES[inicio.month - 1]}", trozo

    # El nombre de un mes: el próximo que tenga ese nombre, este incluido. «En
    # diciembre» dicho en octubre es este año; «en marzo», el que viene.
    for i, mes in enumerate(MESES):
        trozo = _buscar(texto, [mes])
        if trozo:
            anio = hoy.year if i + 1 >= hoy.month else hoy.year + 1
            inicio = date(anio, i + 1, 1)
            desde = max(inicio, hoy)
            return desde, _primero_del_mes_siguiente(inicio) - timedelta(days=1), f"en {MESES[i]}", trozo

    for i, dia in enumerate(DIAS):
        trozo = _buscar(texto, [dia, dia + "s"])
        if trozo:
            d = _proximo(hoy, i)
            nombre = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"][i]
            return d, d, f"el {nombre}", trozo

    trozo = _buscar(
        texto, ["pronto", "proximos", "proximas", "proximo", "proxima", "proximamente", "que viene"]
    )
    if trozo:
        return hoy, hoy + timedelta(days=14), "en las próximas dos semanas", trozo

    return None


def interpretar(consulta: str, hoy: date) -> Interpretacion:
    """
    Lo que se puede sacar de la consulta sin modelo.

    `hoy` es un parámetro y no `date.today()`: la fecha de referencia es parte de la
    pregunta. Es la lección de «dónde publicar», donde el servidor usaba hoy sin
    decirlo; acá además hace que las reglas se puedan probar con un día fijo.
    """
    texto = normalizar(consulta)
    r = Interpretacion()

    for patron, comuna in _LUGARES:
        for m in re.finditer(_palabras(re.escape(patron)), texto):
            antes = texto[: m.start()]
            if re.search(NO_ES_LA_COMUNA, antes):
                continue
            sola = texto.strip() == m.group(0)
            if comuna in AMBIGUAS and not sola and not re.search(PREFIJOS_DE_LUGAR, antes):
                continue
            r.comuna = comuna
            r.usados.append(m.group(0))
            break
        if r.comuna:
            break

    if r.comuna is None:
        trozo = _buscar(texto, LA_CIUDAD)
        if trozo:
            r.en_la_ciudad = True
            r.usados.append(trozo)
        trozo = _buscar(texto, CERCA)
        if trozo:
            r.cerca = True
            r.usados.append(trozo)

    trozo = _buscar(texto, GRATIS)
    if trozo:
        r.gratis = True
        r.usados.append(trozo)
    else:
        trozo = _buscar(texto, BARATO)
        if trozo:
            r.barato = True
            r.usados.append(trozo)
            # «menos de 5 lucas»: el número y el «menos de» van con el precio.
            for extra in re.findall(r"(?:menos de\s+)?\d+\s*(?=" + re.escape(trozo) + ")", texto):
                r.usados.append(extra.strip())

    cuando = _cuando(texto, hoy)
    if cuando:
        r.desde, r.hasta, r.cuando, trozo = cuando
        r.usados.append(trozo)

    return r


# Palabras que piden «algo» sin decir qué. Se quitan de los términos libres: buscar
# «panoramas» en el nombre de los eventos no encuentra nada que valga la pena.
VACIAS = {
    "a", "al", "algo", "actividad", "actividades", "alguna", "algun", "busco", "como",
    "con", "cosa", "cosas", "cual", "cuales", "de", "del", "donde", "el", "en", "es",
    "esta", "este", "evento", "eventos", "hacer", "hay", "ir", "la", "las", "lo", "los",
    "me", "mi", "mis", "o", "panorama", "panoramas", "para", "plan", "planes", "por",
    "que", "quiero", "salir", "se", "si", "su", "un", "una", "unas", "uno", "unos", "y",
    # La franja: el filtro de eventos no la usa, y como texto no encuentra nada.
    "manana", "tarde", "noche",
    # Lo que acompaña a una fecha y queda suelto al quitarla: «el próximo lunes».
    "proximo", "proxima", "proximos", "proximas", "siguiente", "otro", "otra",
    "viene", "dia", "dias", "semana", "semanas", "mes", "meses", "ano", "fecha", "fechas",
    # Con quién se va. Dice algo de la salida, no del evento, y buscarlo en el nombre
    # no encuentra nada: «con mi polola» vaciaba el mapa.
    "amigo", "amigos", "amiga", "amigas", "pareja", "polola", "pololo", "pololos",
    "novia", "novio", "esposa", "esposo", "senora", "solo", "sola", "colegas", "companeros",
    # Lo que se dice al pedir y no es lo pedido.
    "harto", "hartos", "bueno", "buena", "buenos", "buenas", "bonito", "bonita", "entretenido",
    "entretenida", "bacan", "ver", "ciudad", "casa", "hoy", "ahora", "favor", "porfa", "gracias",
    "menos", "mas", "muy", "pa", "pal", "tranqui",
}


def terminos_libres(consulta: str, usados: list[str]) -> list[str]:
    """Lo que queda de la consulta después de quitar lo reconocido y las palabras vacías."""
    texto = normalizar(consulta)
    for trozo in usados:
        texto = re.sub(_palabras(re.escape(trozo)), " ", texto, count=1)
    # Los números sueltos tampoco: «el 15» que no se leyó como fecha no está en ningún nombre.
    return [
        p for p in re.findall(r"[a-z0-9]+", texto) if p not in VACIAS and len(p) > 1 and not p.isdigit()
    ]
