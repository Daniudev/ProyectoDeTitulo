from sqlalchemy import Column, Integer, String, Text, Boolean, DateTime, ForeignKey, Enum
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.core.database import Base
import enum

class TicketType(str, enum.Enum):
    FRAUD = "fraude"
    INAPPROPRIATE = "inapropiado"
    TECHNICAL = "tecnico"
    OTHER = "otro"

class TicketPriority(str, enum.Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"

class SupportTicket(Base):
    __tablename__ = "support_tickets"
    
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    ticket_type = Column(Enum(TicketType), nullable=False)
    priority = Column(Enum(TicketPriority), default=TicketPriority.MEDIUM)
    subject = Column(String(200), nullable=False)
    description = Column(Text, nullable=False)
    screenshot = Column(String(500), nullable=True)  # URL o path del archivo
    resolved = Column(Boolean, default=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    resolved_at = Column(DateTime(timezone=True), nullable=True)
    
    # Relaciones
    user = relationship("User", back_populates="support_tickets")
