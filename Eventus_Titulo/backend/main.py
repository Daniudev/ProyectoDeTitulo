"""
Eventus-NG v2.0 - FastAPI Backend
Aplicación principal FastAPI para el sistema de gestión de eventos
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
import uvicorn
# Imports para la base de datos
from app.core.database import engine, Base
from app.models import user, category, event, comment, like, saved_event, support_ticket  # Importar para que SQLAlchemy lo reconozca
from app.routes import users, categories, events, comments, likes, saved_events, support_tickets

# Crear las tablas en la base de datos
Base.metadata.create_all(bind=engine)

# Migración simple: agregar columna is_admin si no existe (sin Alembic)
from sqlalchemy import text
with engine.connect() as _conn:
    try:
        _conn.execute(text("ALTER TABLE users ADD COLUMN is_admin BOOLEAN DEFAULT 0"))
        _conn.commit()
    except Exception:
        pass  # La columna ya existe

# Configuración de la aplicación
app = FastAPI(
    title="Eventus-NG API",
    description="API REST para el sistema de gestión de eventos Eventus-NG v2.0",
    version="2.0.0",
    docs_url="/docs",  # Swagger UI
    redoc_url="/redoc"  # ReDoc
)

# Configuración CORS para conectar con React
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000", "http://127.0.0.1:3000",  # React dev server (puerto por defecto)
        "http://localhost:5173", "http://127.0.0.1:5173",  # Vite puerto por defecto  
        "http://localhost:5174", "http://127.0.0.1:5174",  # Vite puerto alternativo
        "http://localhost:5175", "http://127.0.0.1:5175"   # Por si cambia de nuevo
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(users.router)
app.include_router(categories.router)
app.include_router(events.router)
app.include_router(comments.router)
app.include_router(likes.router)
app.include_router(saved_events.router)
app.include_router(support_tickets.router)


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
        "python_version": "3.12+",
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
    return JSONResponse(
        status_code=404,
        content={
            "error": "Endpoint no encontrado",
            "message": f"La ruta {request.url.path} no existe",
            "suggestion": "Visita /docs para ver los endpoints disponibles"
        }
    )
    
# Endpoint temporal para verificar la base de datos
@app.get("/api/test-db")
async def test_database():
    """
    Endpoint temporal para verificar que la base de datos funciona
    """
    from app.core.database import SessionLocal
    from app.models.user import User
    
    db = SessionLocal()
    try:
        # Contar usuarios en la base de datos
        user_count = db.query(User).count()
        return {
            "status": "✅ Base de datos conectada",
            "database_file": "database/eventus.db",
            "users_table": "✅ Creada correctamente",
            "users_count": user_count,
            "message": "¡La base de datos está funcionando!"
        }
    except Exception as e:
        return {
            "status": "❌ Error en base de datos",
            "error": str(e)
        }
    finally:
        db.close()

if __name__ == "__main__":
    # Para ejecutar directamente con python main.py
    uvicorn.run(
        "main:app", 
        host="0.0.0.0", 
        port=8000, 
        reload=True,  # Auto-reload en desarrollo
        log_level="info"
    )
