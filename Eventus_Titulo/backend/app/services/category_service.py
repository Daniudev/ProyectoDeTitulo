"""
Servicios CRUD para Categorías
Lógica de negocio para manejo de categorías
"""
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from fastapi import HTTPException, status
from typing import List, Optional

from app.models.category import Category
from app.schemas.category import CategoryCreate, CategoryUpdate

class CategoryService:
    """
    Servicios para operaciones CRUD de categorías
    """
    
    @staticmethod
    def create_category(db: Session, category_data: CategoryCreate) -> Category:
        """
        Crear nueva categoría
        """
        try:
            db_category = Category(
                name=category_data.name,
                description=category_data.description,
                icon=category_data.icon
            )
            
            db.add(db_category)
            db.commit()
            db.refresh(db_category)
            return db_category
            
        except IntegrityError:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Ya existe una categoría con ese nombre"
            )
    
    @staticmethod
    def get_all_categories(db: Session) -> List[Category]:
        """
        Obtener todas las categorías
        """
        return db.query(Category).order_by(Category.name).all()
    
    @staticmethod
    def get_category_by_id(db: Session, category_id: int) -> Optional[Category]:
        """
        Obtener categoría por ID
        """
        return db.query(Category).filter(Category.id == category_id).first()
    
    @staticmethod
    def get_category_by_name(db: Session, name: str) -> Optional[Category]:
        """
        Obtener categoría por nombre
        """
        return db.query(Category).filter(Category.name == name).first()
    
    @staticmethod
    def update_category(db: Session, category_id: int, category_update: CategoryUpdate) -> Category:
        """
        Actualizar categoría
        """
        category = CategoryService.get_category_by_id(db, category_id)
        if not category:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Categoría no encontrada"
            )
        
        # Actualizar solo campos enviados
        update_data = category_update.dict(exclude_unset=True)
        for field, value in update_data.items():
            setattr(category, field, value)
        
        try:
            db.commit()
            db.refresh(category)
            return category
        except IntegrityError:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Ya existe una categoría con ese nombre"
            )
    
    @staticmethod
    def delete_category(db: Session, category_id: int) -> bool:
        """
        Eliminar categoría
        """
        category = CategoryService.get_category_by_id(db, category_id)
        if not category:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Categoría no encontrada"
            )
        
        db.delete(category)
        db.commit()
        return True