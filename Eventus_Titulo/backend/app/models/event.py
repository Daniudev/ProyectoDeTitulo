"""
Modelo de Evento - Corazón del sistema Eventus-NG
Basado en el modelo Event del sistema legacy
"""
from sqlalchemy import Column, Integer, String, Text, DateTime, Float, Boolean, ForeignKey
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.core.database import Base

class Event(Base):
    """
    Modelo principal de Evento
    """
    __tablename__ = "events"

    # Campos básicos
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(200), nullable=False, index=True)
    description = Column(Text, nullable=False)
    date = Column(DateTime(timezone=True), nullable=False, index=True)
    location = Column(String(200), nullable=False)
    
    # Geolocalización
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    
    # Imagen del evento
    image_url = Column(String(500), nullable=True)  # URL de la imagen
    
    # Capacidad
    max_attendees = Column(Integer, nullable=True)  # NULL = capacidad ilimitada
    
    # Relaciones
    category_id = Column(Integer, ForeignKey("categories.id"), nullable=True)
    organizer_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    
    # Timestamps
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())
    
    # Relaciones con otros modelos
    category = relationship("Category", backref="events")
    organizer = relationship("User", foreign_keys=[organizer_id], backref="organized_events")
    
    # Relaciones many-to-many (las crearemos después)
    # likes = relationship("User", secondary="event_likes", backref="liked_events")
    # saved_by = relationship("User", secondary="event_saves", backref="saved_events")
    # comments = relationship("Comment", backref="event")

    def __repr__(self):
        return f"<Event(id={self.id}, name='{self.name}', date='{self.date}')>"
    
    @property
    def is_past(self):
        """Verificar si el evento ya pasó"""
        from datetime import datetime
        return self.date < datetime.utcnow()