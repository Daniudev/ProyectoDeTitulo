"""
Modelo de Comentario para eventos
Basado en el modelo Comment del sistema legacy
"""
from sqlalchemy import Column, Integer, String, Text, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.core.database import Base

class Comment(Base):
    """
    Modelo de Comentario en eventos
    """
    __tablename__ = "comments"

    id = Column(Integer, primary_key=True, index=True)
    content = Column(Text, nullable=False)
    
    # Relaciones
    event_id = Column(Integer, ForeignKey("events.id"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    
    # Timestamps
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())
    
    # Relaciones
    event = relationship("Event", backref="comments")
    user = relationship("User", backref="comments")

    def __repr__(self):
        return f"<Comment(id={self.id}, event_id={self.event_id}, user_id={self.user_id})>"