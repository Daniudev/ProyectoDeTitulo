"""
Endpoints de la API para Categorías
Rutas CRUD para gestión de categorías
"""
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.services.category_service import CategoryService
from app.schemas.category import CategoryCreate, CategoryUpdate, CategoryResponse
from app.routes.users import get_current_user

# Crear router
router = APIRouter(prefix="/api/categories", tags=["categorías"])

@router.get("/", response_model=List[CategoryResponse])
async def get_all_categories(db: Session = Depends(get_db)):
    """
    Obtener todas las categorías
    Endpoint público - no requiere autenticación
    """
    return CategoryService.get_all_categories(db)

@router.get("/{category_id}", response_model=CategoryResponse)
async def get_category(
    category_id: int,
    db: Session = Depends(get_db)
):
    """
    Obtener categoría por ID
    """
    category = CategoryService.get_category_by_id(db, category_id)
    if not category:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Categoría no encontrada"
        )
    return category

@router.post("/", response_model=CategoryResponse, status_code=status.HTTP_201_CREATED)
async def create_category(
    category_data: CategoryCreate,
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Crear nueva categoría
    Solo usuarios autenticados pueden crear categorías
    """
    return CategoryService.create_category(db, category_data)

@router.put("/{category_id}", response_model=CategoryResponse)
async def update_category(
    category_id: int,
    category_update: CategoryUpdate,
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Actualizar categoría existente
    Solo usuarios autenticados pueden actualizar
    """
    return CategoryService.update_category(db, category_id, category_update)

@router.delete("/{category_id}")
async def delete_category(
    category_id: int,
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Eliminar categoría
    Solo usuarios autenticados pueden eliminar
    """
    CategoryService.delete_category(db, category_id)
    return {"message": "Categoría eliminada exitosamente"}

@router.post("/seed")
async def seed_categories(
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Crear categorías por defecto (basadas en el sistema legacy)
    Solo para desarrollo/testing
    """
    default_categories = [
        {"name": "Arte y Cultura", "description": "Exposiciones, teatro, conciertos", "icon": "palette"},
        {"name": "Deportes", "description": "Eventos deportivos y competencias", "icon": "trophy"},
        {"name": "Tecnología", "description": "Conferencias tech, workshops", "icon": "laptop"},
        {"name": "Gastronomía", "description": "Festivales de comida y bebida", "icon": "fork-knife"},
        {"name": "Música", "description": "Conciertos y festivales musicales", "icon": "music-note"},
        {"name": "Educación", "description": "Talleres y seminarios educativos", "icon": "book"},
        {"name": "Negocios", "description": "Networking y eventos empresariales", "icon": "briefcase"},
        {"name": "Familiar", "description": "Eventos para toda la familia", "icon": "people"}
    ]
    
    created_categories = []
    for cat_data in default_categories:
        # Verificar si ya existe
        existing = CategoryService.get_category_by_name(db, cat_data["name"])
        if not existing:
            category_create = CategoryCreate(**cat_data)
            created_cat = CategoryService.create_category(db, category_create)
            created_categories.append(created_cat)
    
    return {
        "message": f"Se crearon {len(created_categories)} categorías",
        "categories": created_categories
    }