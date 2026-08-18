"""
Modelo de Like para eventos
Sistema de likes entre usuarios y eventos
"""
from sqlalchemy import Column, Integer, ForeignKey, DateTime, UniqueConstraint
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.core.database import Base

class EventLike(Base):
    """
    Modelo para likes de eventos (relación many-to-many)
    Un usuario puede dar like a muchos eventos
    Un evento puede tener likes de muchos usuarios
    """
    __tablename__ = "event_likes"

    id = Column(Integer, primary_key=True, index=True)
    
    # Relaciones
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    event_id = Column(Integer, ForeignKey("events.id"), nullable=False)
    
    # Timestamp
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    
    # Relaciones
    user = relationship("User", backref="likes_given")
    event = relationship("Event", backref="likes_received")
    
    # Constraint: un usuario solo puede dar like una vez por evento
    __table_args__ = (
        UniqueConstraint('user_id', 'event_id', name='unique_user_event_like'),
    )

    def __repr__(self):
        return f"<EventLike(user_id={self.user_id}, event_id={self.event_id})>"