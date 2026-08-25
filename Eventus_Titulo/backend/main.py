"""
Eventus-NG v2.0 - FastAPI Backend
Aplicación principal FastAPI para el sistema de gestión de eventos
"""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
import uvicorn

from app.core.config import settings
from app.core.database import engine, Base
from fastapi.staticfiles import StaticFiles

from app.core import almacen
from app.models import (  # Importar para que SQLAlchemy lo reconozca
    user, category, event, comment, like, saved_event, support_ticket,
    attendance, review, event_image, event_document,
)
from app.routes import (
    users, categories, events, comments, likes, saved_events, support_tickets,
    attendance as rutas_attendance, reviews as rutas_reviews,
    analytics as rutas_analytics,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    Ciclo de vida de la aplicación.

    Las tablas se crean al arrancar, no al importar el módulo: así importar
    `main` (por ejemplo en los tests) no toca la base de datos.
    """
    Base.metadata.create_all(bind=engine)
    yield


# Configuración de la aplicación
app = FastAPI(
    title="Eventus-NG API",
    description="API REST para el sistema de gestión de eventos Eventus-NG v2.0",
    version="2.0.0",
    docs_url="/docs",  # Swagger UI
    redoc_url="/redoc",  # ReDoc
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


# Endpoint de prueba - Tu primer endpoint! 🎉
@app.get("/")
async def root():
    """
    Endpoint raíz - Prueba básica de funcionamiento
    """
    return {
        "message": "¡Bienvenido a Eventus-NG v2.0 API! 🎪",
        "status": "✅ API funcionando correctamente",
        "version": "2.0.0",
        "docs": "/docs"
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
        "version": "2.0.0"
    }

# Endpoint de información de la API
@app.get("/api/info")
async def api_info():
    """
    Información detallada de la API
    """
    return {
        "api_name": "Eventus-NG API",
        "version": "2.0.0",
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
    
if __name__ == "__main__":
    # Para ejecutar directamente con python main.py
    uvicorn.run(
        "main:app", 
        host="0.0.0.0", 
        port=8000, 
        reload=True,  # Auto-reload en desarrollo
        log_level="info"
    )
