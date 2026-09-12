"""
Los documentos que habilitan un evento en un lugar.

------------------------------------------------------------------------
Qué pregunta responden, y por qué no la responde el RUT
------------------------------------------------------------------------
Hay dos validaciones en Eventus y son distintas:

  - El **RUT y los antecedentes** de la cuenta responden «¿esta persona o empresa
    existe legalmente?». Se preguntan una vez, al acreditar al organizador.
  - Estos documentos responden «¿puede hacer **este** evento en **ese** lugar?».
    Se preguntan por evento, y el RUT no dice nada al respecto.

Sin la segunda, un organizador acreditado puede anunciar un evento en cualquier
sitio que se le antoje. El daño no es abstracto: alguien va, no hay nada, y el
riesgo lo corrió quien confió en la plataforma. De ahí que haya plazos de
aprobación **por caso** y no solo por cuenta.

------------------------------------------------------------------------
Varios y con tipo, no uno solo
------------------------------------------------------------------------
Porque los casos reales llevan más de uno: un recinto arrendado suele necesitar el
contrato **y** el permiso municipal, y un evento gratuito en una plaza va con el
de la junta de vecinos. Con una sola columna habría que elegir cuál se guarda.

El tipo se declara y no se deduce del archivo: un PDF no dice si es un contrato de
arriendo o un certificado municipal, y quien revisa la cola necesita saberlo antes
de abrirlo.

------------------------------------------------------------------------
Se aceptan PDF, y eso cambia una regla
------------------------------------------------------------------------
Las imágenes de un evento son públicas —se ven en la tarjeta— y estos documentos
**no lo son**: llevan datos de un contrato. Hoy se sirven desde la misma carpeta
estática, o sea que quien tenga la URL los puede abrir. Los nombres son 16 bytes al
azar, así que no se adivinan, pero eso es «difícil de encontrar» y no «protegido».

Está anotado como lo que hay que cerrar antes de que esto vea datos reales: los
documentos tienen que salir por una ruta autenticada que compruebe que quien pide
es el dueño o un administrador, no por `StaticFiles`. Escrito aquí y no en un
cuaderno porque es donde se va a leer.
"""
from sqlalchemy import Column, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.core.database import Base

# Los tipos, como constantes y no como cadenas sueltas por el código.
#
# `otro` existe porque la realidad chilena no cabe en tres casillas —hay
# corporaciones culturales, comodatos, autorizaciones de Bienes Nacionales— y sin
# esa salida la gente elegiría el que menos se parece y quien revisa lo leería mal.
ARRIENDO = "arriendo"
MUNICIPAL = "municipal"
JUNTA_DE_VECINOS = "junta_de_vecinos"
OTRO = "otro"

TIPOS = (ARRIENDO, MUNICIPAL, JUNTA_DE_VECINOS, OTRO)


class EventDocument(Base):
    __tablename__ = "event_documents"

    id = Column(Integer, primary_key=True, index=True)
    event_id = Column(Integer, ForeignKey("events.id"), nullable=False, index=True)

    tipo = Column(String(30), nullable=False, default=OTRO)

    # El nombre con el que lo subió su dueño. **Solo para enseñarlo**, nunca para
    # abrir un archivo con él: ver `core/almacen.py`. Se guarda porque quien revisa
    # la cola necesita ver «contrato-plaza-ñuñoa.pdf» y no un hexadecimal.
    nombre_original = Column(String(255), nullable=False)

    url = Column(String(500), nullable=False)
    archivo = Column(String(255), nullable=False)

    # Cuándo dejó de valer, o `NULL` si sigue vigente.
    #
    # ------------------------------------------------------------------------
    # Un permiso es de un lugar y de un tramo horario, no de un evento
    # ------------------------------------------------------------------------
    # Si el evento se muda o se alarga, el papel adjunto **ya no cubre lo que se
    # va a hacer**, aunque siga siendo un documento válido en sí mismo. Hasta el
    # 11 de septiembre de 2026 nada actuaba sobre eso: el permiso viejo se quedaba
    # pegado y `enviar_a_revision` lo contaba como bueno, así que se podía mover
    # un evento de recinto y reentregarlo con el permiso del anterior. La única
    # defensa era que la persona que revisa se diera cuenta — y es exactamente el
    # caso que el generador de datos siembra como ejemplo de rechazo.
    #
    # Se marca en vez de borrarse por lo mismo que no se borra un evento
    # rechazado: la traza de qué se presentó y cuándo es lo que permite entender
    # después una decisión. Lo que cambia es que deja de contar para «hay
    # permiso».
    invalidado_at = Column(DateTime(timezone=True), nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now())

    evento = relationship("Event", back_populates="documentos")
