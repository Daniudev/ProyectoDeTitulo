from fastapi import HTTPException, status
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import func, and_
from app.models.support_ticket import SupportTicket, TicketType, TicketPriority
from app.models.user import User
from app.schemas.support_ticket import SupportTicketCreate, SupportTicketUpdate
from typing import Optional

from app.core.time import utcnow


class SupportTicketService:
    
    @staticmethod
    def create_ticket(db: Session, ticket_data: SupportTicketCreate, user_id: int) -> SupportTicket:
        """Crear un nuevo ticket de soporte"""
        ticket = SupportTicket(
            user_id=user_id,
            ticket_type=ticket_data.ticket_type,
            priority=ticket_data.priority,
            subject=ticket_data.subject,
            description=ticket_data.description,
            screenshot=ticket_data.screenshot,
            event_id=ticket_data.event_id,
        )
        db.add(ticket)
        db.commit()
        db.refresh(ticket)
        
        # Cargar el usuario para la respuesta
        ticket = db.query(SupportTicket).options(
            joinedload(SupportTicket.user)
        ).filter(SupportTicket.id == ticket.id).first()
        
        return ticket

    @staticmethod
    def crear_ticket_de_acceso(db: Session, datos) -> SupportTicket:
        """
        El ticket de «no puedo entrar», sin cuenta detrás.

        El tipo y la prioridad **se ponen aquí y no llegan del cliente**: ver la
        nota de la ruta. Y el asunto también, porque un asunto escrito por quien
        no puede entrar no ayuda a triar la bandeja, mientras uno fijo agrupa
        todos estos tickets a la vista.

        `user_id` queda en `None`, que es lo que hizo falta volver nullable en el
        modelo, y el correo de contacto va en `contacto`: sin él el ticket llega
        a la bandeja y no hay forma de responderlo.
        """
        ticket = SupportTicket(
            user_id=None,
            contacto=datos.contacto,
            ticket_type=TicketType.ACCESS,
            priority=TicketPriority.MEDIUM,
            subject="No puedo entrar en mi cuenta",
            description=datos.descripcion,
        )
        db.add(ticket)
        db.commit()
        db.refresh(ticket)
        return ticket
    
    @staticmethod
    def get_user_tickets(db: Session, user_id: int, skip: int = 0, limit: int = 20) -> tuple[list[SupportTicket], int]:
        """Obtener todos los tickets de un usuario con paginación"""
        query = db.query(SupportTicket).options(
            joinedload(SupportTicket.user)
        ).filter(SupportTicket.user_id == user_id)
        
        total = query.count()
        tickets = query.order_by(SupportTicket.created_at.desc()).offset(skip).limit(limit).all()
        
        return tickets, total
    
    @staticmethod
    def get_all_tickets(db: Session, skip: int = 0, limit: int = 20, 
                       resolved: Optional[bool] = None, 
                       ticket_type: Optional[TicketType] = None,
                       priority: Optional[TicketPriority] = None) -> tuple[list[SupportTicket], int]:
        """Obtener todos los tickets con filtros (para administradores)"""
        query = db.query(SupportTicket).options(
            joinedload(SupportTicket.user)
        )
        
        # Aplicar filtros
        if resolved is not None:
            query = query.filter(SupportTicket.resolved == resolved)
        if ticket_type:
            query = query.filter(SupportTicket.ticket_type == ticket_type)
        if priority:
            query = query.filter(SupportTicket.priority == priority)
        
        total = query.count()
        tickets = query.order_by(SupportTicket.created_at.desc()).offset(skip).limit(limit).all()
        
        return tickets, total
    
    @staticmethod
    def get_ticket_by_id(db: Session, ticket_id: int, user_id: Optional[int] = None) -> Optional[SupportTicket]:
        """Obtener un ticket específico por ID"""
        query = db.query(SupportTicket).options(
            joinedload(SupportTicket.user)
        ).filter(SupportTicket.id == ticket_id)
        
        # Si se proporciona user_id, verificar que el ticket pertenezca al usuario
        if user_id:
            query = query.filter(SupportTicket.user_id == user_id)
        
        return query.first()
    
    @staticmethod
    def update_ticket(db: Session, ticket_id: int, ticket_data: SupportTicketUpdate, user_id: int) -> Optional[SupportTicket]:
        """Actualizar un ticket (solo por el creador)"""
        ticket = db.query(SupportTicket).filter(
            and_(SupportTicket.id == ticket_id, SupportTicket.user_id == user_id)
        ).first()
        
        if not ticket:
            return None
        
        # Solo se pueden actualizar tickets no resueltos
        if ticket.resolved:
            return None
            
        # Actualizar campos si se proporcionan
        update_data = ticket_data.model_dump(exclude_unset=True)
        for field, value in update_data.items():
            setattr(ticket, field, value)
        
        db.commit()
        db.refresh(ticket)
        return ticket
    
    @staticmethod
    def resolve_ticket(
        db: Session, ticket_id: int, resolucion: Optional[str] = None
    ) -> Optional[SupportTicket]:
        """
        Resolver un ticket, diciendo **cómo** se resolvió.

        La nota es opcional en el esquema y no en la práctica: la pantalla la
        pide. Se deja opcional aquí para que los tickets que ya estaban resueltos
        antes de que esto existiera sigan siendo válidos, no para invitar a
        cerrar sin explicar.

        Si se resuelve sin nota, la que hubiera **no se borra**: un ticket que se
        reabre y se vuelve a cerrar sin escribir nada conserva lo último que se
        supo de él, que es más útil que un hueco.
        """
        ticket = db.query(SupportTicket).filter(SupportTicket.id == ticket_id).first()
        if not ticket:
            return None

        ticket.resolved = True
        ticket.resolved_at = utcnow()
        if resolucion and resolucion.strip():
            ticket.resolucion = resolucion.strip()

        db.commit()
        db.refresh(ticket)
        return ticket
    
    @staticmethod
    def reabrir_ticket(db: Session, ticket_id: int) -> Optional[SupportTicket]:
        """
        Reabrir un ticket que se resolvió y no estaba resuelto.

        Existe porque **resolver es una opinión, no un hecho**. Un administrador
        marca «resuelto» según lo que entendió del reporte, y a veces se
        equivoca: el problema no era el que creía, o volvió a pasar. Sin reabrir,
        la única salida es que la persona abra un ticket nuevo, y entonces se
        pierde el hilo — el reporte original, lo que ya se probó y lo que se
        descartó quedan en otro sitio.

        No se borra `resolved_at`: se conserva como registro de que **hubo** un
        cierre y de cuándo. Un ticket reabierto no es un ticket que nunca se
        cerró, y la diferencia importa para saber si el equipo de soporte cierra
        cosas antes de tiempo.
        """
        ticket = db.query(SupportTicket).filter(SupportTicket.id == ticket_id).first()
        if not ticket:
            return None
        if not ticket.resolved:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Este ticket no está resuelto, así que no hay nada que reabrir"
            )

        ticket.resolved = False
        db.commit()
        db.refresh(ticket)
        return ticket

    @staticmethod
    def delete_ticket(db: Session, ticket_id: int, user_id: int) -> bool:
        """Eliminar un ticket (solo por el creador y solo si no está resuelto)"""
        ticket = db.query(SupportTicket).filter(
            and_(
                SupportTicket.id == ticket_id, 
                SupportTicket.user_id == user_id,
                SupportTicket.resolved == False
            )
        ).first()
        
        if not ticket:
            return False
            
        db.delete(ticket)
        db.commit()
        return True
    
    @staticmethod
    def get_ticket_stats(db: Session) -> dict:
        """Obtener estadísticas de tickets"""
        total_tickets = db.query(SupportTicket).count()
        open_tickets = db.query(SupportTicket).filter(SupportTicket.resolved == False).count()
        resolved_tickets = db.query(SupportTicket).filter(SupportTicket.resolved == True).count()
        
        # Estadísticas por tipo
        type_stats = db.query(
            SupportTicket.ticket_type,
            func.count(SupportTicket.id)
        ).group_by(SupportTicket.ticket_type).all()
        
        # Estadísticas por prioridad
        priority_stats = db.query(
            SupportTicket.priority,
            func.count(SupportTicket.id)
        ).group_by(SupportTicket.priority).all()
        
        return {
            "total_tickets": total_tickets,
            "open_tickets": open_tickets,
            "resolved_tickets": resolved_tickets,
            "by_type": {str(t[0]): t[1] for t in type_stats},
            "by_priority": {str(p[0]): p[1] for p in priority_stats}
        }
