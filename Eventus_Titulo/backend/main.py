"""
Eventus-NG v2.0 - FastAPI Backend
Aplicación principal FastAPI para el sistema de gestión de eventos
"""

import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
import uvicorn

from app.core.config import settings
from app.core.database import engine, Base, SessionLocal
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core import almacen
from app.models import (  # Importar para que SQLAlchemy lo reconozca
    user, category, event, comment, like, saved_event, support_ticket,
    attendance, review, event_image, event_document, pago, archivo,
)
from app.routes import (
    users, categories, events, comments, likes, saved_events, support_tickets,
    attendance as rutas_attendance, reviews as rutas_reviews,
    analytics as rutas_analytics, search as rutas_search, pagos as rutas_pagos,
)
# El simulador de Webpay: su tabla y sus rutas. Es «Transbank», no Eventus, y
# por eso vive en su propio paquete. Ver `app/simulador_webpay/__init__.py`.
from app.simulador_webpay import modelo as modelo_webpay  # noqa: F401
from app.simulador_webpay import rutas as rutas_webpay
from app.services.pago_service import PagoService

# Cada cuánto se vence el plan Productora de quien no ha vuelto a entrar. A quien
# entra se le vence al pedir (`get_current_user`); esto es por sus eventos, que
# siguen saliendo destacados en el mapa aunque esa persona no entre.
VENCER_PLANES_CADA_SEGUNDOS = 10 * 60


async def vencer_planes_cada(segundos: int) -> None:
    """El plan Productora es mensual: ver `PagoService.vencer_planes`."""
    def una_vuelta():
        with SessionLocal() as db:
            PagoService.vencer_planes(db)

    while True:
        try:
            await asyncio.to_thread(una_vuelta)
        except Exception:
            # Una vuelta fallida —la base caída un momento— no apaga las siguientes.
            logging.getLogger("eventus").exception("No se pudieron vencer los planes")
        await asyncio.sleep(segundos)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    Ciclo de vida de la aplicación.

    Las tablas se crean al arrancar, no al importar el módulo: así importar
    `main` (por ejemplo en los tests) no toca la base de datos.

    Y queda corriendo el vencimiento de los planes: una vuelta al arrancar y
    otra cada diez minutos.
    """
    Base.metadata.create_all(bind=engine)
    # Sin disco (Azure Express), los archivos vuelven desde la base al arrancar.
    # Ver `almacen.restaurar`.
    if almacen.en_la_base():
        restaurados = almacen.restaurar()
        logging.getLogger("eventus").info("Archivos restaurados desde la base: %s", restaurados)
    vencimientos = asyncio.create_task(vencer_planes_cada(VENCER_PLANES_CADA_SEGUNDOS))
    yield
    vencimientos.cancel()


# Configuración de la aplicación
# `/docs` y `/redoc` se apagan con `EXPOSE_DOCS=false`, y apagarlos es poner las
# dos URLs en `None`: no hay una forma de «dejarlas pero protegidas». En
# desarrollo siguen encendidas, que es donde se usan de verdad.
app = FastAPI(
    title="Eventus-NG API",
    description="API REST para el sistema de gestión de eventos Eventus-NG v2.0",
    version=settings.APP_VERSION,
    docs_url="/docs" if settings.EXPOSE_DOCS else None,
    redoc_url="/redoc" if settings.EXPOSE_DOCS else None,
    lifespan=lifespan,
)

# Configuración CORS para conectar con React
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    # Sin esto el navegador no deja leer la cabecera desde JavaScript, aunque el
    # servidor la mande: por defecto CORS solo expone un puñado de cabeceras.
    expose_headers=["X-Total-Count"],
)

# ------------------------------------------------------------------------------
# Los archivos que sube la gente, servidos como estáticos.
#
# `check_dir=False` a propósito: sin él, arrancar sin la carpeta creada lanza al
# montar y la API entera no levanta. La carpeta se versiona con su `.gitignore`,
# pero un despliegue nuevo o un contenedor sin volumen puede no tenerla, y quedarse
# sin API por no tener imágenes es peor que no tener imágenes.
#
# **Sin volumen, un contenedor pierde estos archivos al recrearse.** Es exactamente
# lo que pasó con la base de datos antes de ponerle el suyo: 12 eventos que se
# quedaron en 0. Está anotado en `docker-compose.yml`.
# ------------------------------------------------------------------------------
app.mount(
    "/uploads",
    StaticFiles(directory=almacen.RAIZ / "uploads", check_dir=False),
    name="uploads",
)

app.include_router(users.router)
app.include_router(categories.router)
app.include_router(events.router)
app.include_router(comments.router)
app.include_router(likes.router)
app.include_router(saved_events.router)
app.include_router(support_tickets.router)
app.include_router(rutas_attendance.router)
app.include_router(rutas_reviews.router)
app.include_router(rutas_analytics.router)
app.include_router(rutas_search.router)
app.include_router(rutas_pagos.router)
app.include_router(rutas_webpay.router)


# Endpoint de prueba - Tu primer endpoint! 🎉
#
# Solo cuando el backend **no** sirve el frontend. Si lo sirve, la raíz es la
# aplicación de React y no un saludo en JSON: quien escribe la dirección a secas
# quiere la web, y esta ruta está registrada antes que el montaje del build, así
# que le ganaría.
if not settings.SERVE_FRONTEND:

    @app.get("/")
    async def root():
        """
        Endpoint raíz - Prueba básica de funcionamiento
        """
        return {
            "message": "¡Bienvenido a Eventus-NG v2.0 API! 🎪",
            "status": "✅ API funcionando correctamente",
            "version": settings.APP_VERSION,
            "docs": "/docs" if settings.EXPOSE_DOCS else None,
        }

# Endpoint de salud del sistema
@app.get("/health")
async def health_check():
    """
    Endpoint para verificar el estado del sistema
    """
    return {
        "status": "healthy",
        "service": "eventus-ng-api",
        "version": settings.APP_VERSION,
    }


@app.get("/health/ready")
async def readiness_check():
    """
    Si la aplicación puede **atender**, que no es lo mismo que estar viva.

    `/health` contesta con el proceso en pie aunque la base esté caída, así que
    como sonda de arranque miente: el orquestador manda tráfico a una réplica
    que va a contestar 500 a todo. Esta hace la consulta más barata que existe
    —`SELECT 1`— y con eso comprueba lo único que puede fallar y no se ve:
    que haya conexión y que el pool entregue una.

    Contesta **503** cuando no la hay, que es el código que un balanceador
    entiende como «a esta no le mandes nada todavía». Y no dice por qué falló
    hacia fuera: el mensaje de una excepción de base de datos lleva el servidor,
    el puerto y el usuario. Eso va al log, donde lo lee quien despliega.
    """
    try:
        with engine.connect() as conexion:
            conexion.execute(text("SELECT 1"))
    except Exception:
        # Sin `raise ... from` ni traza hacia fuera: el detalle, al log.
        import logging

        logging.getLogger("eventus").exception("La base no responde a /health/ready")
        return JSONResponse(
            status_code=503,
            content={"status": "not ready", "database": "unreachable"},
        )

    return {
        "status": "ready",
        "database": "ok",
        "version": settings.APP_VERSION,
    }

# Endpoint de información de la API
@app.get("/api/info")
async def api_info():
    """
    Información detallada de la API
    """
    return {
        "api_name": "Eventus-NG API",
        "version": settings.APP_VERSION,
        "framework": "FastAPI",
        "python_version": "3.14+",
        "features": [
            "Gestión de eventos",
            "Sistema de usuarios",
            "Autenticación JWT", 
            "Sistema de comentarios",
            "Geolocalización",
            "Upload de archivos"
        ],
        "endpoints_available": [
            "/docs - Documentación Swagger",
            "/redoc - Documentación ReDoc",
            "/health - Health check",
            "/api/info - Esta información"
        ]
    }

# Manejo de errores global
@app.exception_handler(404)
async def not_found_handler(request, exc):
    """
    Un 404 que **no se come el mensaje de quien lo lanzó**.

    Este manejador atrapa *todos* los 404, no solo los de una ruta inexistente, y
    tal como estaba los reescribía todos como «La ruta /api/events/87 no existe».
    O sea que un evento que no existe —o que es de otro— se anunciaba como si el
    endpoint fuera el que faltaba: falso, y además desorienta a quien depura,
    porque manda a mirar el enrutado cuando el problema son los datos.

    Y borraba de paso todos los `detail` que los servicios escriben con cuidado
    («Evento no encontrado», «El evento no existe»), que son los que la pantalla
    enseña tal cual.

    Ahora: si el 404 trae mensaje propio, se respeta y se devuelve en `detail`,
    que es la forma que usa el resto de la API. Solo cuando no lo trae —una ruta
    de verdad inexistente— se responde lo de la ruta.
    """
    detalle = getattr(exc, "detail", None)
    # `Not Found` es el texto por defecto de Starlette cuando no hay ruta.
    if detalle and detalle != "Not Found":
        return JSONResponse(status_code=404, content={"detail": detalle})

    return JSONResponse(
        status_code=404,
        content={
            "error": "Endpoint no encontrado",
            "message": f"La ruta {request.url.path} no existe",
            "suggestion": "Visita /docs para ver los endpoints disponibles"
        }
    )
    
# ------------------------------------------------------------------------------
# El frontend servido por el backend (`SERVE_FRONTEND=true`)
#
# En desarrollo son dos procesos y dos puertos: Vite en el 5173 con su recarga en
# caliente, uvicorn en el 8000. La imagen de producción despliega **una sola
# cosa**, y entonces el build de React lo sirve este mismo proceso. Eso vale
# más de lo que parece: mismo origen, así que no hay CORS que configurar ni
# `VITE_API_BASE` que apuntar a ningún sitio, y por tanto no hay una tercera
# combinación de URLs que pueda estar mal.
#
# Va **al final**, después de los routers, y el orden es la única razón de que
# funcione: FastAPI prueba las rutas en el orden en que se registraron, así que
# `/api/...`, `/health` y `/uploads` ganan, y solo lo que no coincide con nada
# llega hasta aquí.
# ------------------------------------------------------------------------------
if settings.SERVE_FRONTEND:

    # Las rutas que son del servidor y nunca de la aplicación de React. Si una de
    # estas no existe, la respuesta correcta es un 404 de la API —no la página—,
    # porque quien la pidió es código, no una persona mirando.
    RUTAS_DEL_SERVIDOR = ("api", "uploads", "health", "docs", "redoc", "openapi.json")

    class SpaEstatica(StaticFiles):
        """
        Los archivos del build, con la página que toque como último recurso.

        Una aplicación de React con rutas propias necesita esto. Quien entra
        directo a `/eventos/14` —o simplemente recarga estando ahí— pide al
        servidor un archivo que no existe: la ruta la resuelve el navegador
        después de cargar la aplicación, no el disco. Servido tal cual, un
        `StaticFiles` normal contesta 404 y **recargar rompe la web**, que es de
        los fallos que solo aparecen una vez desplegado.

        **Y son dos páginas, no una**: `index.html` es la aplicación y
        `admin.html` el panel del equipo, tal como las declara `vite.config.js`.
        Devolver siempre `index.html` dejaría a quien recarga dentro del panel
        mirando la aplicación pública, sin ningún error de por medio.

        Lo que no se hace es devolver una página para todo: las rutas del
        servidor conservan su 404 de verdad.
        """

        async def get_response(self, path: str, scope):
            try:
                return await super().get_response(path, scope)
            except StarletteHTTPException as exc:
                if exc.status_code != 404:
                    raise
                primer_tramo = path.split("/", 1)[0]
                if primer_tramo in RUTAS_DEL_SERVIDOR:
                    raise
                pagina = "admin.html" if primer_tramo == "admin" else "index.html"
                return await super().get_response(pagina, scope)

    # `check_dir=False` por lo mismo que en `/uploads`: si alguien enciende la
    # variable sin haber construido el frontend, es mejor una API en pie y sin
    # web que ninguna de las dos.
    app.mount(
        "/",
        SpaEstatica(directory=settings.FRONTEND_DIST, html=True, check_dir=False),
        name="frontend",
    )


if __name__ == "__main__":
    # Para ejecutar directamente con python main.py
    uvicorn.run(
        "main:app", 
        host="0.0.0.0", 
        port=8000, 
        reload=True,  # Auto-reload en desarrollo
        log_level="info"
    )
