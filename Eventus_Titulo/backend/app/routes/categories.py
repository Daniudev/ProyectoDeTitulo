"""
Endpoints de la API para Categorías
Rutas CRUD para gestión de categorías
"""
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.services.category_service import CategoryService
from app.schemas.category import CategoryUpdate, CategoryResponse
from app.routes.users import require_admin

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

# No hay endpoint para crear categorías, y es una decisión, no un olvido.
#
# Decisión de Daniel (23 ago 2026): el catálogo de categorías es fijo. No lo crean
# los usuarios corrientes, ni los organizadores, ni el administrador desde la
# aplicación. Si hace falta una categoría nueva, se añade a `scripts/seed.py` y
# se siembra — es un cambio de desarrollo, con revisión y con historial en git.
#
# El motivo es que una categoría no es un dato del usuario, es taxonomía
# compartida: gobierna el ícono y el color de los pines del mapa (hay una paleta
# curada en `MapComponent.jsx:38-48`, y una categoría fuera de esa lista recibe un
# color calculado por hash), el filtro de la búsqueda, y es una de las variables
# del modelo de ML. Dejar que se creen desde una pantalla significa que el mapa y
# el modelo pueden encontrarse mañana con categorías que nadie diseñó.
#
# `CategoryService.create_category` sigue existiendo para quien la necesite; el
# generador no la usa, construye los modelos directamente.

@router.put("/{category_id}", response_model=CategoryResponse)
async def update_category(
    category_id: int,
    category_update: CategoryUpdate,
    db: Session = Depends(get_db),
    current_user = Depends(require_admin)
):
    """
    Actualizar categoría existente
    Solo administradores
    """
    return CategoryService.update_category(db, category_id, category_update)

@router.post("/{category_id}/traspasar/{destino_id}")
async def traspasar_eventos_de_categoria(
    category_id: int,
    destino_id: int,
    db: Session = Depends(get_db),
    current_user = Depends(require_admin)
):
    """
    Mover todos los eventos de una categoría a otra. Solo administradores.

    Es el paso previo obligatorio para borrar una categoría: sin esto, borrarla
    dejaba sus eventos sin categoría y sin rastro de cuál tenían.
    """
    movidos = CategoryService.traspasar_eventos(db, category_id, destino_id)
    return {
        "message": f"Se traspasaron {movidos} evento(s)",
        "origen_id": category_id,
        "destino_id": destino_id,
        "eventos_traspasados": movidos,
    }

@router.delete("/{category_id}")
async def delete_category(
    category_id: int,
    db: Session = Depends(get_db),
    current_user = Depends(require_admin)
):
    """
    Eliminar una categoría vacía. Solo administradores.

    Devuelve 409 si todavía tiene eventos: hay que traspasarlos primero. Ver el
    docstring de `CategoryService.delete_category` para el motivo.
    """
    CategoryService.delete_category(db, category_id)
    return {"message": "Categoría eliminada exitosamente"}
