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
from datetime import timedelta

from app.core.auth import get_password_hash
from app.core.database import Base, SessionLocal, engine
from app.core.time import utcnow

# Importar todos los modelos para que `Base.metadata` los conozca: sin esto,
# `create_all` y `drop_all` solo verían las tablas de los modelos importados.
from app.models import (  # noqa: F401
    attendance, category, comment, event, like, review, saved_event,
    support_ticket, user,
)
from app.models.category import Category
from app.models.event import Event
from app.models.user import User

SEMILLA_POR_DEFECTO = 20260805  # la misma del generador del prototipo

# Los perfiles, de menor a mayor. El orden ES la relación de inclusión.
PERFILES = ("minimo", "demo", "historico")


# ---------------------------------------------------------------------------
# RUT
# ---------------------------------------------------------------------------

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

# Recintos reales de Santiago, con sus coordenadas.
#
# Vienen del generador del prototipo (`prototipo/datos.js`), donde la lista es
# la pieza sobre la que se siembra la señal espacial que el modelo tiene que
# recuperar: la música funciona en el eje centro-Ñuñoa y la gastronomía en las
# plazas de la periferia. En el perfil `minimo` esa señal todavía no se usa —
# aquí solo hacen falta puntos creíbles y bien repartidos por el mapa— pero se
# usan los mismos recintos para que `historico` no tenga que mover nada.
RECINTOS = [
    ("Parque O'Higgins, Santiago", -33.4649, -70.6612),
    ("Parque Bustamante, Providencia", -33.4396, -70.6338),
    ("Plaza Ñuñoa, Ñuñoa", -33.4560, -70.5966),
    ("Movistar Arena, Santiago", -33.4667, -70.6650),
    ("Parque Forestal, Santiago", -33.4351, -70.6423),
    ("Estadio Nacional, Ñuñoa", -33.4644, -70.6103),
    ("Plaza de Maipú, Maipú", -33.5107, -70.7580),
    ("Plaza de La Florida, La Florida", -33.5292, -70.5990),
    ("Plaza de Puente Alto, Puente Alto", -33.6113, -70.5762),
    ("Teatro Municipal, Santiago", -33.4394, -70.6503),
    ("Centro Cívico de Peñalolén, Peñalolén", -33.4884, -70.5432),
    ("Gimnasio de San Miguel, San Miguel", -33.4974, -70.6512),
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
        "first_name": "Admin", "last_name": "Eventus", "cuerpo_rut": 11111111,
        "is_admin": True, "is_organizer": False,
    },
    {
        "username": "organizadora", "email": "organizadora@eventus.cl",
        "first_name": "Camila", "last_name": "Rojas", "cuerpo_rut": 12345678,
        "is_admin": False, "is_organizer": True, "documents_verified": True,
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
        "organization_description": "Colectivo cultural en formación, pendiente de acreditación.",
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
    # Medianoche de hoy en UTC: ver la nota sobre reproducibilidad de la cabecera.
    hoy = utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    creados = 0

    for indice, (nombre_categoria, nombre, dias) in enumerate(EVENTOS):
        if nombre in ya_estan:
            continue
        recinto, lat, lng = RECINTOS[indice % len(RECINTOS)]
        aforo = azar.choice([None, 80, 150, 300, 500, 1200])
        db.add(Event(
            name=nombre,
            description=(
                f"{nombre} en {recinto.split(',')[0]}. Evento sembrado por "
                f"scripts/seed.py para desarrollo y pruebas."
            ),
            date=hoy + timedelta(days=dias, hours=azar.randint(9, 22)),
            location=recinto,
            latitude=lat,
            longitude=lng,
            max_attendees=aforo,
            category_id=categorias[nombre_categoria].id,
            organizer_id=organizadora.id,
        ))
        creados += 1

    db.commit()
    total = db.query(Event).count()
    print(f"  eventos     {creados} nuevos, {total} en total")
    return creados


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


def sembrar(perfil: str, reset: bool, semilla: int) -> int:
    if perfil not in PERFILES:
        print(f"Perfil desconocido: {perfil}. Opciones: {', '.join(PERFILES)}")
        return 2

    if reset:
        print("Reiniciando la base (drop_all + create_all)...")
        reiniciar_base()
    else:
        Base.metadata.create_all(bind=engine)

    azar = random.Random(semilla)
    db = SessionLocal()
    try:
        print(f"\nPerfil «{perfil}», semilla {semilla}:")
        categorias = sembrar_categorias(db)
        usuarios = sembrar_usuarios(db)
        sembrar_eventos(db, categorias, usuarios, azar)

        if perfil in ("demo", "historico"):
            print(f"\n  ⚠ El perfil «{perfil}» todavía no está implementado.")
            print("    Necesita el port del generador de `prototipo/datos.js:630-960`,")
            print("    que es el punto 2.c-2.d del plan. Se sembró «minimo».")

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
