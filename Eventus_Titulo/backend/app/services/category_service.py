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
    def contar_eventos(db: Session, category_id: int, solo_vigentes: bool = False) -> int:
        """
        Cuántos eventos apuntan a esta categoría.

        Por defecto cuenta **todos**, incluidos los dados de baja, y eso importa:
        `Event.category_id` es obligatoria en la base, así que una fila dada de
        baja sigue apuntando aquí. Contando solo los vigentes, una categoría cuyos
        eventos estuvieran todos de baja pasaría la comprobación de borrado y
        reventaría después con un error de integridad.

        `solo_vigentes=True` es para lo que se le enseña al administrador, que es
        otra pregunta: cuántos eventos vivos se verían afectados.
        """
        from app.models.event import Event

        consulta = db.query(Event).filter(Event.category_id == category_id)
        if solo_vigentes:
            consulta = consulta.filter(Event.deleted_at.is_(None))
        return consulta.count()

    @staticmethod
    def traspasar_eventos(db: Session, origen_id: int, destino_id: int) -> int:
        """
        Mueve todos los eventos de una categoría a otra. Devuelve cuántos movió.

        Es el paso previo obligatorio para borrar una categoría. Un traspaso
        explícito deja constancia de a dónde fueron los eventos; el borrado
        directo que había antes los dejaba con `category_id = NULL` y esa
        información no se podía reconstruir.
        """
        from app.models.event import Event

        origen = CategoryService.get_category_by_id(db, origen_id)
        destino = CategoryService.get_category_by_id(db, destino_id)
        if not origen or not destino:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="La categoría de origen o la de destino no existe"
            )
        if origen_id == destino_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="El origen y el destino son la misma categoría"
            )

        movidos = db.query(Event).filter(Event.category_id == origen_id).update(
            {Event.category_id: destino_id}, synchronize_session=False
        )
        db.commit()
        return movidos

    @staticmethod
    def delete_category(db: Session, category_id: int) -> bool:
        """
        Eliminar una categoría, y solo si no le queda ningún evento.

        Antes esto era `db.delete(category)` a secas. Como `Event.category_id`
        admite nulos, no fallaba: devolvía 200, borraba la fila y dejaba sus
        eventos con la categoría en blanco **en silencio**. Verificado el 23 de
        agosto borrando «Música»: dos eventos quedaron sin categoría y no había
        forma de saber cuál tenían. En el mapa esos eventos pierden ícono y color.

        Decisión de Daniel (23 ago 2026): una categoría no se borra directamente.
        Borrarla es un trámite administrativo — primero se traspasan sus eventos
        a otra categoría, y solo entonces se puede eliminar la que quedó vacía.

        Que el borrado de una categoría vacía sí sea real, y no una baja lógica
        como en los eventos, es coherente y no una excepción: lo que se protege
        es lo que la gente generó, y una categoría sin eventos no guarda nada.
        """
        category = CategoryService.get_category_by_id(db, category_id)
        if not category:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Categoría no encontrada"
            )

        en_uso = CategoryService.contar_eventos(db, category_id)
        if en_uso:
            vigentes = CategoryService.contar_eventos(db, category_id, solo_vigentes=True)
            de_baja = en_uso - vigentes
            detalle = f"{vigentes} evento(s) vigente(s)"
            if de_baja:
                detalle += f" y {de_baja} dado(s) de baja"
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"«{category.name}» tiene {detalle}, así que no se puede borrar. "
                    f"Traspasa sus eventos a otra categoría "
                    f"(POST /api/categories/{category_id}/traspasar/{{destino_id}}) "
                    f"y vuelve a intentarlo."
                )
            )

        db.delete(category)
        db.commit()
        return True