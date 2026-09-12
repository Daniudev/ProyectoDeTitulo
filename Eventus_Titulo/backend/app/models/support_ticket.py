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

class TicketPriority(str, enum.Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"

class SupportTicket(Base):
    __tablename__ = "support_tickets"
    
    id = Column(Integer, primary_key=True, index=True)
    # `nullable=True`, y por una razón concreta.
    #
    # El ticket de tipo `acceso` lo abre quien **no puede entrar en su cuenta**.
    # Exigirle sesión es pedirle justo lo que ha venido a decir que no tiene: era
    # un callejón cerrado por diseño.
    #
    # Todos los demás tipos siguen exigiendo cuenta, y eso se comprueba en la
    # ruta. Reportar un evento anónimamente no puede permitirse: un reporte sin
    # nadie detrás se puede usar para molestar a quien organiza. Pero un ticket de
    # acceso **no acusa a nadie**, así que ahí el anonimato no cuesta nada.
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)

    # Dónde contestar cuando no hay cuenta de la que sacar el correo. Sin esto, el
    # ticket sin sesión llega a la bandeja y no hay forma de responderlo, o sea que
    # no sirve para nada.
    contacto = Column(String(254), nullable=True)
    ticket_type = Column(Enum(TicketType), nullable=False)
    priority = Column(Enum(TicketPriority), default=TicketPriority.MEDIUM)
    subject = Column(String(200), nullable=False)
    description = Column(Text, nullable=False)
    screenshot = Column(String(500), nullable=True)  # URL o path del archivo

    # De qué evento habla el reporte, cuando habla de uno.
    #
    # Es lo que hace un reporte localizable. Sin esto la bandeja recibe «hay un
    # evento raro» y alguien tiene que adivinar cuál — que es exactamente lo que
    # convierte un reporte en trabajo inútil.
    #
    # Nullable porque no todos hablan de un evento: un problema técnico o uno de
    # acceso no tienen ninguno detrás.
    #
    # Y **sin borrado en cascada a propósito**: si el evento se retira, el ticket
    # sigue. El motivo del reporte no desaparece porque desaparezca lo reportado
    # —de hecho, retirar el evento suele ser la resolución del ticket—, y perder
    # el historial de por qué se retiró es perder lo único que justifica haberlo
    # hecho. Los eventos se dan de baja con `deleted_at`, no se borran, así que la
    # referencia sigue apuntando a algo.
    event_id = Column(Integer, ForeignKey("events.id"), nullable=True, index=True)
    resolved = Column(Boolean, default=False)

    # Cómo se resolvió, en palabras de quien lo cerró.
    #
    # «Resuelto» a secas es media respuesta: dice que alguien lo miró y no qué
    # hizo. Con esto la bandeja deja de ser una lista de casillas y pasa a ser
    # una traza de lo que ha ido pasando en la aplicación — que es para lo que un
    # equipo abre el panel seis meses después, cuando el mismo problema vuelve.
    #
    # No es lo mismo que responderle a quien lo escribió. Eso sigue sin existir y
    # sigue anotado: esto es la nota interna, no el mensaje de vuelta. Se
    # distinguen porque el día que haya respuesta al usuario habrá que decidir
    # qué se le enseña, y una nota escrita para el equipo no siempre lo es.
    resolucion = Column(Text, nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now())
    resolved_at = Column(DateTime(timezone=True), nullable=True)
    
    # Relaciones
    user = relationship("User", back_populates="support_tickets")
