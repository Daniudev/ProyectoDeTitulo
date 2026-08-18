"""
Modelo de Evento Guardado
Sistema de favoritos - usuarios pueden guardar eventos para después
"""
from sqlalchemy import Column, Integer, ForeignKey, DateTime, UniqueConstraint
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.core.database import Base

class SavedEvent(Base):
    """
    Modelo para eventos guardados/favoritos
    Relación many-to-many entre usuarios y eventos
    """
    __tablename__ = "saved_events"

    id = Column(Integer, primary_key=True, index=True)
    
    # Relaciones
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    event_id = Column(Integer, ForeignKey("events.id"), nullable=False)
    
    # Timestamp
    saved_at = Column(DateTime(timezone=True), server_default=func.now())
    
    # Relaciones
    user = relationship("User", backref="saved_events_rel")
    event = relationship("Event", backref="saved_by_users")
    
    # Constraint: un usuario solo puede guardar un evento una vez
    __table_args__ = (
        UniqueConstraint('user_id', 'event_id', name='unique_user_saved_event'),
    )

    def __repr__(self):
        return f"<SavedEvent(user_id={self.user_id}, event_id={self.event_id})>"