"""
Servicios CRUD para Eventos
Lógica de negocio compleja: búsquedas, filtros, geolocalización
"""
from datetime import timedelta

from sqlalchemy.orm import Session, joinedload
from sqlalchemy import and_, or_, desc, asc
from fastapi import HTTPException, status
from typing import List, Optional, Tuple

from app.core.time import utcnow
from app.core import planes
from app.core.planes import PLANES
from app.models.event import Event
from app.models.category import Category
from app.models.user import User
from app.schemas.event import EventCreate, EventUpdate, EventFilters

class EventService:
    """
    Servicios para operaciones CRUD de eventos
    """
    
    @staticmethod
    def create_event(db: Session, event_data: EventCreate, organizer_id: int) -> Event:
        """
        Crear nuevo evento
        """
        organizador = db.query(User).filter(User.id == organizer_id).first()
        EventService.comprobar_cupo(db, organizer_id, organizador)

        # La categoría es obligatoria, así que la comprobación ya no es condicional
        category = db.query(Category).filter(Category.id == event_data.category_id).first()
        if not category:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Categoría no encontrada"
            )
        
        # Crear el evento
        db_event = Event(
            name=event_data.name,
            description=event_data.description,
            date=event_data.date,
            location=event_data.location,
            latitude=event_data.latitude,
            longitude=event_data.longitude,
            max_attendees=event_data.max_attendees,
            category_id=event_data.category_id,
            image_url=event_data.image_url,
            # Los cuatro se enumeran uno a uno, como el resto: este constructor no
            # usa `**dict` a propósito —así un campo nuevo del esquema no entra
            # solo—, y la contrapartida es que añadir uno al esquema y no aquí lo
            # deja **descartado sin dar ningún error**. Fue justo lo que pasó al
            # añadirlos: el evento se creaba con 201 y los cuatro en nulo.
            ends_at=event_data.ends_at,
            is_free=event_data.is_free,
            price_min=event_data.price_min,
            price_max=event_data.price_max,
            organizer_id=organizer_id,
            # El plan Productora destaca todos sus eventos sin tener que pedirlo:
            # es parte de lo que paga. Un organizador del plan gratuito puede
            # destacar uno suelto, y eso lo hará la pasarela al confirmar el pago.
            destacado=PLANES[organizador.plan]["destaca_eventos"] if organizador else False,
        )
        
        db.add(db_event)
        db.commit()
        db.refresh(db_event)
        return db_event
    
    @staticmethod
    def contar_activos(db: Session, organizer_id: int) -> int:
        """
        Cuántos eventos activos tiene un organizador ahora mismo.

        Activo = vigente (no dado de baja) y **todavía no ocurrido**. Un evento
        que ya pasó deja de contar, y eso es lo que hace que el plan gratuito sea
        usable de verdad: un vecino que hace un evento al mes no paga nunca. Lo
        que dispara el pago es necesitar dos cosas a la vez.
        """
        return db.query(Event).filter(
            Event.organizer_id == organizer_id,
            Event.deleted_at.is_(None),
            Event.date > utcnow(),
        ).count()

    @staticmethod
    def comprobar_cupo(db: Session, organizer_id: int, organizador: User = None) -> None:
        """
        Deja publicar, o explica por qué no y qué hacer.

        El 402 (Payment Required) es deliberado y no un 403: no es que no tengas
        permiso, es que este cupo se compra. Un cliente que distingue los dos
        códigos puede llevar al usuario a la pantalla de planes en vez de a un
        mensaje de error genérico.
        """
        if organizador is None:
            organizador = db.query(User).filter(User.id == organizer_id).first()
        plan = organizador.plan if organizador else planes.GRATIS
        limite = planes.limite_de_eventos_activos(plan)
        if limite is None:
            return

        activos = EventService.contar_activos(db, organizer_id)
        if activos < limite:
            return

        detalle = PLANES[plan]
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=(
                f"El plan «{detalle['nombre']}» permite {limite} evento(s) activo(s) a la vez "
                f"y ya tienes {activos}. Puedes esperar a que termine, darlo de baja, "
                f"publicar este evento por {planes.en_pesos(planes.PRECIO_POR_EVENTO_CLP)} "
                f"o pasar al plan Productora por "
                f"{planes.en_pesos(planes.PRECIO_PRODUCTORA_MENSUAL_CLP)} al mes."
            ),
        )

    @staticmethod
    def _consulta_base(db: Session, incluir_borrados: bool = False):
        """
        Consulta base de eventos, y el único sitio donde se decide qué es visible.

        Existe para que el filtro de borrado suave no se pueda olvidar: cualquier
        consulta nueva que salga de aquí ya lo trae. Un `db.query(Event)` suelto
        en este archivo es un error — devolvería eventos dados de baja.
        """
        consulta = db.query(Event)
        if not incluir_borrados:
            consulta = consulta.filter(Event.deleted_at.is_(None))
        return consulta

    @staticmethod
    def get_event_by_id(
        db: Session,
        event_id: int,
        include_relations: bool = True,
        incluir_borrados: bool = False,
    ) -> Optional[Event]:
        """
        Obtener evento por ID con opción de incluir relaciones.

        `incluir_borrados` es para el análisis histórico y el pipeline de ML, que
        sí necesitan ver los eventos dados de baja. La API nunca lo activa.
        """
        query = EventService._consulta_base(db, incluir_borrados)
        if include_relations:
            query = query.options(
                joinedload(Event.category),
                joinedload(Event.organizer)
            )
        return query.filter(Event.id == event_id).first()
    
    @staticmethod
    def get_events_with_filters(
        db: Session, 
        filters: EventFilters,
        include_relations: bool = False
    ) -> Tuple[List[Event], int]:
        """
        Obtener eventos con filtros y búsqueda
        Retorna: (eventos, total_count)
        """
        query = EventService._consulta_base(db)
        
        # Incluir relaciones si se solicita
        if include_relations:
            query = query.options(
                joinedload(Event.category),
                joinedload(Event.organizer)
            )
        
        # Filtros de búsqueda
        conditions = []
        
        # Búsqueda por texto en nombre, descripción o ubicación
        if filters.search:
            search_term = f"%{filters.search}%"
            conditions.append(
                or_(
                    Event.name.ilike(search_term),
                    Event.description.ilike(search_term),
                    Event.location.ilike(search_term)
                )
            )
        
        # Filtro por categoría
        if filters.category_id:
            conditions.append(Event.category_id == filters.category_id)
        
        # Filtro por ubicación
        if filters.location:
            location_term = f"%{filters.location}%"
            conditions.append(Event.location.ilike(location_term))
        
        # Filtro por rango de fechas
        if filters.date_from:
            conditions.append(Event.date >= filters.date_from)

        if filters.date_to:
            conditions.append(Event.date <= filters.date_to)

        # La ventana del mapa, y son DOS ventanas, no una.
        #
        # Un evento normal entra al mapa 14 días antes; uno destacado, 60. Eso no
        # es un rango de fechas único: es una condición **por evento**, y de ahí
        # el OR. Escribirlo como un solo rango habría obligado a elegir entre
        # esconder los destacados o adelantar todos, que son las dos formas de
        # que el destacado no signifique nada.
        #
        # Un rango explícito (`date_from`/`date_to`) manda sobre la ventana: quien
        # pide fechas concretas sabe lo que quiere, y el pipeline de ML pide el
        # histórico completo.
        if filters.ventana_dias and not (filters.date_from or filters.date_to):
            ahora = utcnow()
            hasta_normal = ahora + timedelta(days=filters.ventana_dias)
            # Los destacados nunca ven menos que la ventana estándar: si alguien
            # pide 90 días, los destacados también llegan a 90.
            hasta_destacado = ahora + timedelta(
                days=max(filters.ventana_dias, planes.VENTANA_AMPLIADA_DIAS)
            )
            conditions.append(Event.date >= ahora)
            conditions.append(or_(
                and_(Event.destacado.is_(False), Event.date <= hasta_normal),
                and_(Event.destacado.is_(True), Event.date <= hasta_destacado),
            ))
        
        # Filtro por organizador
        if filters.organizer_id:
            conditions.append(Event.organizer_id == filters.organizer_id)
        
        # Aplicar condiciones
        if conditions:
            query = query.filter(and_(*conditions))
        
        # Contar total (antes de paginación)
        total_count = query.count()
        
        # Los destacados primero y, dentro de cada grupo, por fecha.
        #
        # Es lo que se compra al destacar un evento: subir en la lista. El
        # desempate sigue siendo la fecha, así que entre dos destacados manda el
        # calendario y no quién pagó antes.
        #
        # Ordena por `destacado` descendente, o sea que un evento gratuito nunca
        # desaparece de la lista: baja de posición. Ver `app/core/planes.py`.
        query = query.order_by(desc(Event.destacado), desc(Event.date))
        
        # Paginación
        events = query.offset(filters.skip).limit(filters.limit).all()
        
        return events, total_count
    
    @staticmethod
    def get_upcoming_events(db: Session, limit: int = 10) -> List[Event]:
        """
        Obtener próximos eventos (no pasados)
        """
        return EventService._consulta_base(db).filter(
            Event.date > utcnow()
        ).order_by(asc(Event.date)).limit(limit).all()
    
    @staticmethod
    def get_events_by_organizer(
        db: Session, 
        organizer_id: int, 
        skip: int = 0, 
        limit: int = 100
    ) -> List[Event]:
        """
        Obtener eventos de un organizador específico
        """
        return EventService._consulta_base(db).filter(
            Event.organizer_id == organizer_id
        ).order_by(desc(Event.created_at)).offset(skip).limit(limit).all()
    
    @staticmethod
    def update_event(
        db: Session, 
        event_id: int, 
        event_update: EventUpdate, 
        current_user_id: int
    ) -> Event:
        """
        Actualizar evento (solo el organizador puede actualizar)
        """
        event = EventService.get_event_by_id(db, event_id, include_relations=False)
        if not event:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Evento no encontrado"
            )
        
        # Verificar que el usuario es el organizador
        if event.organizer_id != current_user_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Solo el organizador puede actualizar este evento"
            )
        
        # Verificar categoría si se actualiza
        if event_update.category_id:
            category = db.query(Category).filter(Category.id == event_update.category_id).first()
            if not category:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Categoría no encontrada"
                )
        
        # Actualizar campos
        update_data = event_update.dict(exclude_unset=True)
        for field, value in update_data.items():
            setattr(event, field, value)

        # ------------------------------------------------------------------
        # Gratis y con precio a la vez no puede quedar guardado
        # ------------------------------------------------------------------
        # El esquema ya lo rechaza cuando las tres cosas llegan juntas, pero al
        # editar no siempre llegan: marcar «gratuito» sin mandar los precios pasa
        # la validación —no hay nada con qué contradecirse en esa petición— y deja
        # el precio anterior escrito debajo de un evento anunciado como gratis.
        #
        # Ese es exactamente el error que esta pantalla tiene que hacer imposible,
        # y solo se puede cerrar aquí: un validador de esquema no ve lo que ya
        # había en la base.
        #
        # Y al revés también: poner un precio a algo marcado gratis lo deja de
        # ser. Si no, alguien pone $8.000 y la ficha sigue diciendo «Gratis».
        if event.is_free:
            if "price_min" in update_data or "price_max" in update_data:
                if update_data.get("price_min") or update_data.get("price_max"):
                    event.is_free = False
            else:
                event.price_min = None
                event.price_max = None

        db.commit()
        db.refresh(event)
        return event
    
    @staticmethod
    def delete_event(db: Session, event_id: int, current_user_id: int) -> bool:
        """
        Eliminar evento (solo el organizador puede eliminar)
        """
        event = EventService.get_event_by_id(db, event_id, include_relations=False)
        if not event:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Evento no encontrado"
            )
        
        # Verificar que el usuario es el organizador
        if event.organizer_id != current_user_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Solo el organizador puede eliminar este evento"
            )
        
        # Baja lógica, no borrado. Antes esto hacía `db.delete(event)`, que
        # devolvía un 500 en cuanto el evento tenía un solo me gusta, comentario
        # o guardado: SQLAlchemy intentaba poner `event_id = NULL` en las filas
        # hijas y esa columna es obligatoria. Solo se podía borrar un evento que
        # nadie hubiera tocado nunca.
        event.deleted_at = utcnow()
        db.commit()
        return True
    
    @staticmethod
    def definir_destacado(db: Session, event_id: int, destacado: bool) -> Event:
        """
        Destaca un evento o le quita el destacado.

        Hoy lo llama un administrador. Cuando exista la pasarela simulada, la
        llamará ella **después** de confirmar la transacción: el derecho se
        entrega contra una confirmación exitosa, nunca contra una intención de
        pago. Que la operación viva en el servicio y no en la ruta es lo que hace
        que ese cambio no toque nada más.
        """
        event = EventService.get_event_by_id(db, event_id, include_relations=False)
        if not event:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Evento no encontrado"
            )
        event.destacado = destacado
        db.commit()
        db.refresh(event)
        return event

    @staticmethod
    def _evento_propio(db: Session, event_id: int, organizer_id: int) -> Event:
        """El evento, si existe, está vigente y es de quien pregunta."""
        event = EventService._consulta_base(db).filter(Event.id == event_id).first()
        if not event:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Evento no encontrado",
            )
        if event.organizer_id != organizer_id:
            # 404 y no 403: un 403 confirmaría que el evento existe y es de otro,
            # y por ahí se puede ir enumerando qué publicó cada organizador. El
            # listado público ya dice qué eventos hay; esto no tiene por qué
            # añadir de quién es cada uno que no se ve.
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Evento no encontrado",
            )
        return event

    @staticmethod
    def promocionar(db: Session, event_id: int, organizador: User) -> Event:
        """
        Promocionar un evento propio.

        ------------------------------------------------------------------
        Quién puede, y qué pasa con quien no
        ------------------------------------------------------------------
        El plan Productora lo incluye (`destaca_eventos`), así que ahí se enciende
        y ya. El plan gratuito **no**: promocionar un evento suelto es la compra
        `por_evento`, y esto devuelve **402 Payment Required** con el precio.

        402 y no 403, la misma distinción que en `comprobar_cupo`: no es que no
        tengas permiso, es que esto se compra. Un cliente que distingue los dos
        códigos puede llevar a la pantalla de pago en vez de a un error genérico.

        ------------------------------------------------------------------
        Aquí se enchufa la pasarela simulada
        ------------------------------------------------------------------
        Éste es el punto exacto. Hoy el 402 es el final del camino para un plan
        gratuito; con la pasarela, el 402 pasa a ser el **principio**: el cliente
        va a pagar, y la pasarela llama a esto mismo con la transacción
        confirmada. El derecho se entrega contra una confirmación exitosa, nunca
        contra una intención de pago.

        Por eso no se «regala» el destacado al plan gratuito ni siquiera para
        poder demostrarlo: un botón que cobra y no cobra según el día no se puede
        enseñar en una defensa.
        """
        event = EventService._evento_propio(db, event_id, organizador.id)

        plan = organizador.plan or planes.GRATIS
        if not PLANES.get(plan, PLANES[planes.GRATIS])["destaca_eventos"]:
            raise HTTPException(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                detail=(
                    f"Promocionar «{event.name}» cuesta "
                    f"{planes.en_pesos(planes.PRECIO_POR_EVENTO_CLP)}, o está incluido "
                    f"en el plan Productora por "
                    f"{planes.en_pesos(planes.PRECIO_PRODUCTORA_MENSUAL_CLP)} al mes. "
                    f"El evento sigue publicado y visible en el mapa dentro de los "
                    f"{planes.VENTANA_ESTANDAR_DIAS} días de siempre."
                ),
            )

        event.destacado = True
        db.commit()
        db.refresh(event)
        return event

    @staticmethod
    def quitar_promocion(db: Session, event_id: int, organizador: User) -> Event:
        """
        Quitar la promoción de un evento propio. **Siempre se puede.**

        Sin comprobar el plan, y sin condiciones: «se puede quitar en cualquier
        momento» es lo que dice la pantalla, y una pantalla que promete eso y un
        servicio que lo condiciona es peor que no prometerlo.

        El anuncio **no se borra**. Ver la nota del modelo: apagar y volver a
        encender no puede costarle a nadie el texto que escribió.
        """
        event = EventService._evento_propio(db, event_id, organizador.id)
        event.destacado = False
        db.commit()
        db.refresh(event)
        return event

    @staticmethod
    def guardar_anuncio(
        db: Session, event_id: int, organizador: User, gancho, imagen
    ) -> Event:
        """
        El gancho y la imagen del anuncio.

        **Se puede escribir sin tener el evento promocionado**, y eso es a
        propósito: es lo que permite preparar el anuncio antes de pagarlo, y es la
        otra mitad de que apagar la promoción no borre el texto.

        Un gancho en blanco se guarda como `None` y no como cadena vacía, porque
        `recomendar.js` distingue las dos cosas: sin gancho usa la descripción del
        evento, y una cadena vacía taparía la descripción con nada.
        """
        event = EventService._evento_propio(db, event_id, organizador.id)
        limpio = (gancho or "").strip()
        event.anuncio_gancho = limpio or None
        if imagen is not None:
            event.anuncio_imagen = (imagen or "").strip() or None
        db.commit()
        db.refresh(event)
        return event

    @staticmethod
    def get_event_stats(db: Session) -> dict:
        """
        Obtener estadísticas generales de eventos
        """
        total_events = EventService._consulta_base(db).count()
        upcoming_events = EventService._consulta_base(db).filter(Event.date > utcnow()).count()
        past_events = total_events - upcoming_events
        
        # Eventos por categoría
        events_by_category = {}
        categories = db.query(Category).all()
        for category in categories:
            count = EventService._consulta_base(db).filter(Event.category_id == category.id).count()
            if count > 0:
                events_by_category[category.name] = count
        
        return {
            "total_events": total_events,
            "upcoming_events": upcoming_events,
            "past_events": past_events,
            "events_by_category": events_by_category
        }