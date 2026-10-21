"""
Endpoints de la API para Eventos
Funcionalidad completa del sistema principal
"""
from datetime import datetime
from typing import List

from fastapi import (
    APIRouter, Depends, File, Form, HTTPException, Response, UploadFile, status, Query,
)
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core import planes
from app.services.event_service import EventService
from app.schemas.event import (
    AnuncioDelEvento, EventCreate, EventUpdate, EventResponse, EventResponseSimple,
    EventFilters, EventStats, ImagenDelEvento, ImagenesDelEvento,
    DocumentoDelEvento, ResolverRevision,
)
from app.models.user import User
from app.routes.users import get_current_user, require_admin, require_organizador_acreditado

# Crear router
router = APIRouter(prefix="/api/events", tags=["eventos"])

@router.get("/", response_model=List[EventResponseSimple])
async def get_events(
    response: Response,
    search: str = Query(None, description="Búsqueda en nombre, descripción o ubicación"),
    category_id: int = Query(None, description="Filtrar por categoría"),
    location: str = Query(None, description="Filtrar por ubicación"),
    gratis: bool = Query(None, description="Solo los eventos gratuitos"),
    precio_max: int = Query(None, ge=0, description="Precio mínimo hasta este valor; los gratuitos también entran"),
    terminos: str = Query(None, max_length=200, description="Palabras sueltas: basta con que una esté en el nombre o la descripción"),
    organizer_id: int = Query(None, description="Filtrar por organizador"),
    date_from: datetime = Query(None, description="Desde esta fecha (ISO 8601)"),
    date_to: datetime = Query(None, description="Hasta esta fecha (ISO 8601)"),
    ventana_dias: int = Query(
        planes.VENTANA_ESTANDAR_DIAS, ge=-365, le=365,
        description=(
            "Cuántos días mirar cuando no se dan fechas explícitas. "
            "Positivo: hacia adelante, lo que está en marcha y lo que viene "
            "(los destacados usan una ventana ampliada). "
            "Negativo: hacia atrás, solo lo que ya terminó. "
            "0 desactiva la ventana y devuelve todo el histórico."
        ),
    ),
    skip: int = Query(0, ge=0, description="Número de eventos a omitir"),
    limit: int = Query(100, ge=1, le=500, description="Número máximo de eventos"),
    db: Session = Depends(get_db)
):
    """
    Obtener lista de eventos con filtros. Público, no requiere autenticación.

    **Por defecto devuelve una ventana de dos semanas hacia adelante**, no todo el
    histórico. Es una decisión de producto de Daniel (23 ago 2026) y resuelve dos
    problemas a la vez.

    **La ventana tiene signo desde el 28 ago 2026.** Positiva mira hacia adelante y
    negativa hacia atrás, y nunca las dos cosas: son dos preguntas distintas y el
    mapa no puede contestar las dos a la vez sin volver a llenarse.

    Hacia adelante entra lo que **todavía no ha terminado**, no lo que aún no ha
    empezado. Antes el suelo era `date >= ahora`, así que un evento que empezó a
    las 18:00 desaparecía del mapa a las 18:01 — el que más falta hace ver, porque
    todavía se puede llegar. Un evento sin hora de término declarada dura lo que su
    día, igual que en `formato.js`.

    Hacia atrás salen **solo los que ya terminaron**, y por pocos días: es para
    poder encontrar lo que fuiste a ver y dejar la reseña. Lo pidió Daniel el 28 ago
    2026. Sin esto, lo que terminaba desaparecía y con ello la única forma de dar
    con ello sin recordar el nombre exacto.

    El primero es que el mapa no puede pintar todo: con 372 eventos sembrados y un
    tope de 100, el corte lo hacía el `limit` y por tanto era **arbitrario** —se
    veían los 100 más recientes por fecha, sin criterio para el usuario.

    El segundo es que un corte por cantidad no significa nada para quien mira. Uno
    por fecha sí: «lo que puedes ir a ver en las próximas dos semanas» es
    exactamente el horizonte con el que alguien planea una salida. El corte deja
    de ser una limitación técnica y pasa a ser el producto.

    Quien necesite otra cosa la pide: `date_from`/`date_to` para un rango
    concreto, o `ventana_dias=0` para el histórico completo (que es lo que usan
    las estadísticas y, más adelante, el pipeline de ML).

    **Son dos ventanas, no una.** Un evento normal entra al mapa dentro de la
    ventana estándar; uno destacado, dentro de la ampliada — eso es parte de lo
    que se compra al destacarlo. Lo que no cambia nunca es que el evento
    aparezca: el destacado adelanta su entrada y lo sube en la lista, no decide
    si existe. Ver `app/core/planes.py`.

    El total sin paginar va en la cabecera `X-Total-Count`. En la cabecera y no en
    el cuerpo a propósito: el frontend espera una lista en `response.data`
    (`App.jsx:61`), y envolverla en un objeto para meter el total rompería la
    pantalla principal por un dato de paginación.
    """
    filters = EventFilters(
        search=search,
        category_id=category_id,
        location=location,
        gratis=gratis,
        precio_max=precio_max,
        terminos=terminos,
        organizer_id=organizer_id,
        date_from=date_from,
        date_to=date_to,
        ventana_dias=ventana_dias,
        skip=skip,
        limit=limit
    )

    events, total_count = EventService.get_events_with_filters(
        db, filters, include_relations=False
    )

    response.headers["X-Total-Count"] = str(total_count)
    return events

@router.get("/upcoming", response_model=List[EventResponseSimple])
async def get_upcoming_events(
    limit: int = Query(10, ge=1, le=50, description="Número de eventos próximos"),
    db: Session = Depends(get_db)
):
    """
    Obtener próximos eventos (no pasados)
    """
    return EventService.get_upcoming_events(db, limit)

@router.post("/{event_id}/destacar", response_model=EventResponse)
async def destacar_evento(
    event_id: int,
    _admin = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """
    Destacar un evento: entra al mapa antes y sube en las listas.

    Solo administradores por ahora. Es el punto donde la pasarela de pago se va a
    enchufar, llamando a lo mismo tras confirmar la transacción.
    """
    return EventService.definir_destacado(db, event_id, True)


@router.post("/{event_id}/quitar-destacado", response_model=EventResponse)
async def quitar_destacado(
    event_id: int,
    _admin = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Quitar el destacado. Solo administradores."""
    return EventService.definir_destacado(db, event_id, False)


@router.post("/{event_id}/promocionar", response_model=EventResponse)
async def promocionar_evento(
    event_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Promocionar **un evento propio**. Distinto de `/destacar`, que es del admin.

    Las dos rutas existen y hacen falta las dos: `/destacar` es la palanca
    administrativa —para arreglar una compra que salió mal, o para una cortesía—
    y ésta es la del organizador, que comprueba de quién es el evento y qué plan
    tiene. Colapsarlas en una obligaría a que el admin y el dueño pasaran por la
    misma comprobación de plan, y el admin no tiene plan.

    Con plan gratuito devuelve **402 Payment Required** y el precio. Es el punto
    donde la pasarela simulada se enchufa: hoy el 402 es el final del camino, con
    la pasarela pasa a ser el principio.
    """
    return EventService.promocionar(db, event_id, current_user)


@router.delete("/{event_id}/promocionar", response_model=EventResponse)
async def quitar_promocion_evento(
    event_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Quitar la promoción de un evento propio. Siempre se puede, y el anuncio se queda."""
    return EventService.quitar_promocion(db, event_id, current_user)


# ------------------------------------------------------------------------------
# La revisión de un evento
#
# Un evento no se publica por estar creado. Hay dos validaciones distintas y
# responden preguntas distintas: el RUT de la cuenta dice si esta persona o empresa
# existe legalmente, y el permiso del recinto dice si puede hacer **este** evento
# en **ese** lugar. La segunda no la responde la primera.
#
# Sin ella, un organizador acreditado podría anunciar un evento en cualquier sitio:
# alguien iría, no habría nada, y el riesgo lo habría corrido quien confió en la
# plataforma.
# ------------------------------------------------------------------------------
@router.get("/pendientes", response_model=List[EventResponse])
async def eventos_pendientes(
    _admin = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """
    La cola de revisión. Solo administradores.

    Va **antes** de `/{event_id}` en el archivo, y eso no es estética: FastAPI
    resuelve las rutas en orden, así que declarada después, `/pendientes` la
    capturaría `/{event_id}` y llegaría como el id `"pendientes"` — un 422 en vez
    de la cola. Es el mismo motivo por el que `/upcoming` y `/stats` están arriba.
    """
    return EventService.pendientes_de_revision(db)


@router.post("/{event_id}/enviar-a-revision", response_model=EventResponse)
async def enviar_a_revision(
    event_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Entregar un evento propio para que lo revisen.

    Exige al menos un documento: el permiso del recinto es lo que se revisa, y una
    aprobación sin nada que comprobar es peor que no tenerla, porque promete una
    verificación que no ocurre.
    """
    return EventService.enviar_a_revision(db, event_id, current_user)


@router.post("/{event_id}/resolver", response_model=EventResponse)
async def resolver_revision(
    event_id: int,
    decision: ResolverRevision,
    _admin = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """
    Aprobar o rechazar un evento en revisión. Solo administradores.

    Rechazar **necesita un motivo**: es lo que dice qué corregir. Sin él, quien
    recibe el rechazo vuelve a entregar lo mismo.
    """
    return EventService.resolver_revision(
        db, event_id, decision.aprobado, decision.motivo
    )


@router.get("/{event_id}/documentos", response_model=List[DocumentoDelEvento])
async def documentos_del_evento(
    event_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Los permisos de un evento.

    **Los ve su dueño o un administrador, nadie más.** Son datos de un contrato y
    de un tercero: el arrendador del recinto no aceptó que su contrato fuera
    público al firmarlo con quien organiza.
    """
    if getattr(current_user, "is_admin", False):
        evento = (
            EventService._consulta_base(db, incluir_no_publicados=True)
            .filter(Event.id == event_id)
            .first()
        )
        if not evento:
            raise HTTPException(status_code=404, detail="Evento no encontrado")
    else:
        evento = EventService._evento_propio(db, event_id, current_user.id)
    return sorted(evento.documentos, key=lambda d: d.id)


@router.post(
    "/{event_id}/documentos",
    response_model=DocumentoDelEvento,
    status_code=status.HTTP_201_CREATED,
)
async def subir_documento(
    event_id: int,
    archivo: UploadFile = File(..., description="PDF o imagen del permiso."),
    tipo: str = Form(
        "otro",
        description="arriendo, municipal, junta_de_vecinos u otro.",
    ),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Adjuntar un permiso a un evento propio.

    **Sin cupo por plan**: los documentos no son un extra que se vende, son el
    requisito. Cobrar por poder entregar el permiso que la ley pide sería cobrar
    por cumplirla.
    """
    datos = await archivo.read()
    return EventService.subir_documento(
        db, event_id, current_user, datos, archivo.filename, tipo
    )


@router.delete("/{event_id}/documentos/{doc_id}", status_code=204)
async def borrar_documento(
    event_id: int,
    doc_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Quitar un permiso de un evento propio.

    No se puede mientras está en revisión: quien lo esté mirando en la cola se
    quedaría con un evento sin nada que revisar a mitad de su trabajo.
    """
    EventService.borrar_documento(db, event_id, doc_id, current_user)


@router.get("/{event_id}/imagenes", response_model=ImagenesDelEvento)
async def imagenes_del_evento(
    event_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Las imágenes de un evento propio, con su cupo.

    Pide sesión aunque las imágenes en sí sean públicas —se sirven como estáticos—
    porque lo que **no** es público es el cupo: cuántas imágenes admite un evento
    dice qué plan tiene su organizador, y eso es información de su cuenta.
    """
    evento = EventService._evento_propio(db, event_id, current_user.id)
    limite = EventService.limite_de_imagenes(evento, current_user)
    imagenes = sorted(evento.imagenes, key=lambda i: i.orden)
    return ImagenesDelEvento(
        imagenes=imagenes,
        limite=limite,
        puede_subir=len(imagenes) < limite,
    )


@router.post(
    "/{event_id}/imagenes",
    response_model=ImagenDelEvento,
    status_code=status.HTTP_201_CREATED,
)
async def subir_imagen(
    event_id: int,
    archivo: UploadFile = File(..., description="La imagen. JPG, PNG, WebP o AVIF."),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Subir una imagen a un evento propio.

    **1 imagen con el plan gratuito, 5 pagando** — y vale la vía por la que se
    pagó: un evento promocionado admite cinco aunque la cuenta sea gratuita, porque
    se pagó por ese evento. Pasado el cupo devuelve **402** con lo que hay que
    hacer para subirlo.

    El nombre del archivo que llega **no se usa**, solo su extensión, y el tipo se
    comprueba por los primeros bytes y no por el `Content-Type`. Las razones están
    en `core/almacen.py`, y las dos son de seguridad.
    """
    datos = await archivo.read()
    return EventService.subir_imagen(
        db, event_id, current_user, datos, archivo.filename
    )


@router.delete("/{event_id}/imagenes/{image_id}", status_code=204)
async def borrar_imagen(
    event_id: int,
    image_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Quitar una imagen de un evento propio, con su archivo.

    Si era la portada, la portada pasa a la siguiente que quede: dejar `image_url`
    apuntando a un archivo borrado deja la tarjeta con la imagen rota y el evento
    pierde su imagen sin que nadie lo pidiera.
    """
    EventService.borrar_imagen(db, event_id, image_id, current_user)


@router.put("/{event_id}/anuncio", response_model=EventResponse)
async def guardar_anuncio(
    event_id: int,
    datos: AnuncioDelEvento,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    El gancho y la imagen del anuncio, que son del organizador porque el anuncio
    es suyo.

    Se puede guardar **sin tener el evento promocionado**: así se prepara el
    anuncio antes de pagarlo, y así apagar la promoción no cuesta el texto.
    """
    return EventService.guardar_anuncio(
        db, event_id, current_user, datos.gancho, datos.imagen
    )


@router.get("/stats", response_model=EventStats)
async def get_event_stats(db: Session = Depends(get_db)):
    """
    Obtener estadísticas generales de eventos
    """
    return EventService.get_event_stats(db)

@router.get("/{event_id}", response_model=EventResponse)
async def get_event(
    event_id: int,
    db: Session = Depends(get_db)
):
    """
    Obtener evento específico con todas las relaciones
    """
    event = EventService.get_event_by_id(db, event_id, include_relations=True)
    if not event:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Evento no encontrado"
        )
    return event

@router.post("/", response_model=EventResponse, status_code=status.HTTP_201_CREATED)
async def create_event(
    event_data: EventCreate,
    db: Session = Depends(get_db),
    current_user = Depends(require_organizador_acreditado)
):
    """
    Crear nuevo evento.

    Solo un organizador con los documentos acreditados. Antes bastaba con estar
    autenticado, lo que dejaba el rol de organizador y su formulario como
    adorno: cualquier usuario corriente publicaba eventos igual.
    """
    return EventService.create_event(db, event_data, current_user.id)

@router.put("/{event_id}", response_model=EventResponse)
async def update_event(
    event_id: int,
    event_update: EventUpdate,
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Actualizar evento existente
    Solo el organizador del evento puede actualizarlo
    """
    return EventService.update_event(db, event_id, event_update, current_user.id)

@router.delete("/{event_id}")
async def delete_event(
    event_id: int,
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Eliminar evento
    Solo el organizador del evento puede eliminarlo
    """
    EventService.delete_event(db, event_id, current_user.id)
    return {"message": "Evento eliminado exitosamente"}

@router.get("/my/events", response_model=List[EventResponseSimple])
async def get_my_events(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user)
):
    """
    Obtener eventos del usuario actual (organizador)
    """
    return EventService.get_events_by_organizer(db, current_user.id, skip, limit)
