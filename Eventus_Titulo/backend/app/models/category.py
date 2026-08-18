"""
Modelo de Categoría para eventos
Basado en el modelo Category del sistema legacy
"""
from sqlalchemy import Column, Integer, String, Text
from sqlalchemy.orm import relationship
from app.core.database import Base

class Category(Base):
    """
    Modelo de Categoría de eventos
    """
    __tablename__ = "categories"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False, unique=True)
    description = Column(Text, nullable=True)
    icon = Column(String(50), default="calendar-event")  # Ícono Bootstrap
    
    # Relación con eventos (la crearemos después)
    # events = relationship("Event", back_populates="category")

    def __repr__(self):
        return f"<Category(id={self.id}, name='{self.name}')>"