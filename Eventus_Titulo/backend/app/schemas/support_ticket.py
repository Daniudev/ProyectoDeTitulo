from pydantic import BaseModel, EmailStr, Field
from typing import Optional
from datetime import datetime
from enum import Enum
from app.schemas.fechas import FechaUTC, FechaUTCOpcional

class TicketTypeEnum(str, Enum):
    FRAUD = "fraude"
    INAPPROPRIATE = "inapropiado"
    TECHNICAL = "tecnico"
    OTHER = "otro"
    # Quinto tipo, añadido al portar la pantalla de entrar.
    #
    # `Entrar.jsx` abre un ticket cuando alguien dice «no puedo entrar», y ese
    # caso no cabía en ninguno de los cuatro: no es fraude, no es contenido
    # inapropiado, y llamarlo «técnico» lo mete en el mismo cajón que «el mapa no
    # carga» — que es un problema de la app, mientras esto es un problema de una
    # cuenta concreta y se resuelve de otra forma.
    #
    # Sin esto el ticket salía con 422: el formulario existía y el enum no lo
    # aceptaba.
    #
    # Prioridad media y no alta, con la razón del prototipo: bloquea del todo a
    # quien le pasa, pero arriba están fraude y contenido inapropiado, que
    # protegen a un tercero de perder dinero o de que le publiquen algo encima y
    # empeoran cada hora que pasan sin tocar. Un problema de acceso afecta a una
    # persona y no empeora. Con todo alto no hay nada alto.
    ACCESS = "acceso"

class TicketPriorityEnum(str, Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"

class SupportTicketBase(BaseModel):
    ticket_type: TicketTypeEnum = Field(..., description="Tipo de ticket")
    priority: TicketPriorityEnum = Field(TicketPriorityEnum.MEDIUM, description="Prioridad del ticket")
    subject: str = Field(..., min_length=5, max_length=200, description="Asunto del ticket")
    description: str = Field(..., min_length=10, description="Descripción detallada del ticket")
    screenshot: Optional[str] = Field(None, max_length=500, description="URL opcional de captura de pantalla")
    # De qué evento habla, si habla de uno. Ver la nota del modelo: es lo que hace
    # el reporte localizable en vez de dejar a alguien adivinando cuál.
    event_id: Optional[int] = None

class SupportTicketCreate(SupportTicketBase):
    """Schema para crear un ticket de soporte"""
    pass


class TicketDeAcceso(BaseModel):
    """
    «No puedo entrar»: el único ticket que **no pide cuenta**.

    Y no es una excepción cómoda, es la única forma de que sirva. Quien no puede
    entrar en su cuenta no puede abrir un ticket con su cuenta; exigirle sesión es
    pedirle justo lo que ha venido a decir que no tiene.

    Los demás tipos siguen exigiéndola, y la razón es la contraria: un reporte
    anónimo de un evento se puede usar para molestar a quien organiza. Un ticket
    de acceso **no acusa a nadie**, así que aquí el anonimato no cuesta nada.

    No lleva `ticket_type` ni `priority`: los pone el servidor. Si viajaran en el
    cuerpo, esta ruta sin autenticar sería la puerta para crear un ticket de
    cualquier tipo y con prioridad alta sin tener cuenta.
    """
    # El correo donde contestar. Es lo que hace que el ticket sirva para algo.
    contacto: EmailStr
    descripcion: str = Field(..., min_length=20, max_length=2000)

class SupportTicketUpdate(BaseModel):
    """Schema para actualizar un ticket de soporte"""
    subject: Optional[str] = Field(None, min_length=5, max_length=200)
    description: Optional[str] = Field(None, min_length=10)
    screenshot: Optional[str] = Field(None, max_length=500)
    priority: Optional[TicketPriorityEnum] = None

class SupportTicketResponse(SupportTicketBase):
    """Schema de respuesta para tickets de soporte"""
    id: int
    # Opcional: un ticket de acceso no tiene cuenta detrás. Ver `TicketDeAcceso`.
    user_id: Optional[int] = None
    contacto: Optional[str] = None
    resolved: bool
    # Cómo se resolvió, en palabras de quien lo cerró. Ver la nota del modelo:
    # es la traza interna, no la respuesta a quien lo escribió.
    resolucion: Optional[str] = None
    created_at: FechaUTC
    resolved_at: FechaUTCOpcional
    
    # Información básica del usuario (para administradores)
    user_username: Optional[str] = None
    user_email: Optional[str] = None

    class Config:
        from_attributes = True

class ResolucionDelTicket(BaseModel):
    """
    Lo que se escribe al cerrar un ticket.

    Opcional en el esquema para no invalidar la ruta tal como existía, y **la
    pantalla la pide igual**. «Resuelto» a secas dice que alguien lo miró, no qué
    hizo, y seis meses después la diferencia es todo lo que queda.
    """
    resolucion: Optional[str] = Field(
        None, max_length=2000, description="Qué se hizo para resolverlo"
    )


class SupportTicketListResponse(BaseModel):
    """Schema para listar tickets con paginación"""
    tickets: list[SupportTicketResponse]
    total: int
    page: int
    per_page: int
    total_pages: int

class TicketStatsResponse(BaseModel):
    """Schema para estadísticas de tickets"""
    total_tickets: int
    open_tickets: int
    resolved_tickets: int
    by_type: dict[str, int]
    by_priority: dict[str, int]
