"""
Servicios CRUD para Comentarios
Lógica de negocio para sistema de comentarios
"""
from sqlalchemy.orm import Session, joinedload
from fastapi import HTTPException, status
from typing import List, Optional

from app.models.comment import Comment
from app.core.time import as_aware, utcnow
from app.models.event import Event
from app.schemas.comment import CommentCreate, CommentUpdate, CommentFilters

class CommentService:
    """
    Servicios para operaciones CRUD de comentarios
    """
    
    @staticmethod
    def create_comment(db: Session, comment_data: CommentCreate, user_id: int) -> Comment:
        """
        Crear nuevo comentario
        """
        # Verificar que el evento existe y no está dado de baja
        event = db.query(Event).filter(
            Event.id == comment_data.event_id, Event.deleted_at.is_(None)
        ).first()
        if not event:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Evento no encontrado"
            )

        # ------------------------------------------------------------------
        # Los comentarios se cierran cuando el evento termina
        # ------------------------------------------------------------------
        # Es el **espejo** del guard de reseñas, que rechaza reseñar algo que
        # todavía no ocurrió diciendo «si tienes una duda antes del evento, deja
        # un comentario». Esa frase le promete a quien la lee que los dos canales
        # se reparten el tiempo, y hasta hoy solo la mitad se cumplía: se podía
        # comentar un evento de hace tres meses.
        #
        # No es simetría por elegancia. Un comentario de Eventus es una **pregunta
        # de logística** —«¿hay estacionamiento?», «¿a qué hora abren?»— y una
        # pregunta sobre algo que ya pasó no tiene respuesta útil ni para quien la
        # hace ni para quien organiza. Lo que sí tiene sentido después es decir
        # cómo estuvo, y para eso está la reseña.
        #
        # Y hay una consecuencia que se aprovecha: deja los dos corpus de texto
        # limpios por momento. Las preguntas repetidas de un evento son de antes,
        # y los aspectos de sus reseñas son de después, así que el panel puede
        # enseñar las dos cosas sin tener que datar nada.
        if as_aware(event.date) <= utcnow():
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    "Este evento ya ocurrió y los comentarios están cerrados. "
                    "Si quieres decir cómo estuvo, deja una reseña."
                ),
            )
        
        # Crear el comentario
        db_comment = Comment(
            content=comment_data.content,
            event_id=comment_data.event_id,
            user_id=user_id
        )
        
        db.add(db_comment)
        db.commit()
        db.refresh(db_comment)
        return db_comment
    
    @staticmethod
    def get_comments_by_event(
        db: Session, 
        event_id: int, 
        skip: int = 0, 
        limit: int = 10,
        include_user: bool = True
    ) -> List[Comment]:
        """
        Obtener comentarios de un evento específico
        """
        query = db.query(Comment).filter(Comment.event_id == event_id)
        
        if include_user:
            query = query.options(joinedload(Comment.user))
        
        return query.order_by(Comment.created_at.desc()).offset(skip).limit(limit).all()
    
    @staticmethod
    def get_comments_by_user(
        db: Session,
        user_id: int,
        skip: int = 0,
        limit: int = 10
    ) -> List[dict]:
        """
        Los comentarios de una persona, con el nombre del evento de cada uno.

        Devuelve diccionarios y no filas de `Comment` porque el nombre del evento
        no es una columna de `comments`: pegarlo al objeto del ORM funcionaría,
        pero deja una instancia con un atributo que la tabla no tiene, y el
        siguiente que la lea no sabrá de dónde salió. Un diccionario con la forma
        exacta de `CommentResponseSimple` no engaña a nadie.

        El `join` es interno y no externo a propósito: un evento dado de baja
        conserva su fila —`delete_event` marca `deleted_at`, no borra— así que su
        nombre sigue ahí y el comentario no desaparece de la lista de quien lo
        escribió. La clave ajena impide el caso contrario.
        """
        filas = (
            db.query(Comment, Event.name)
            .join(Event, Event.id == Comment.event_id)
            .filter(Comment.user_id == user_id)
            .order_by(Comment.created_at.desc())
            .offset(skip)
            .limit(limit)
            .all()
        )
        return [
            {
                "id": c.id,
                "content": c.content,
                "event_id": c.event_id,
                "event_name": nombre,
                "user_id": c.user_id,
                "created_at": c.created_at,
                "updated_at": c.updated_at,
            }
            for c, nombre in filas
        ]
    
    @staticmethod
    def get_comment_by_id(db: Session, comment_id: int, include_relations: bool = True) -> Optional[Comment]:
        """
        Obtener comentario por ID
        """
        query = db.query(Comment)
        if include_relations:
            query = query.options(joinedload(Comment.user), joinedload(Comment.event))
        
        return query.filter(Comment.id == comment_id).first()
    
    @staticmethod
    def update_comment(
        db: Session, 
        comment_id: int, 
        comment_update: CommentUpdate, 
        current_user_id: int
    ) -> Comment:
        """
        Actualizar comentario (solo el autor puede actualizar)
        """
        comment = CommentService.get_comment_by_id(db, comment_id, include_relations=False)
        if not comment:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Comentario no encontrado"
            )
        
        # Verificar que el usuario es el autor
        if comment.user_id != current_user_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Solo el autor puede actualizar este comentario"
            )
        
        # Actualizar contenido
        comment.content = comment_update.content
        
        db.commit()
        db.refresh(comment)
        return comment
    
    @staticmethod
    def delete_comment(db: Session, comment_id: int, current_user_id: int) -> bool:
        """
        Eliminar comentario (solo el autor puede eliminar)
        """
        comment = CommentService.get_comment_by_id(db, comment_id, include_relations=False)
        if not comment:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Comentario no encontrado"
            )
        
        # Verificar que el usuario es el autor
        if comment.user_id != current_user_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Solo el autor puede eliminar este comentario"
            )
        
        db.delete(comment)
        db.commit()
        return True
    
    @staticmethod
    def get_comment_count_by_event(db: Session, event_id: int) -> int:
        """
        Contar comentarios de un evento
        """
        return db.query(Comment).filter(Comment.event_id == event_id).count()