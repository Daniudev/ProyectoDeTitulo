"""
Servicios CRUD para Eventos
Lógica de negocio compleja: búsquedas, filtros, geolocalización
"""
from datetime import timedelta

from sqlalchemy.orm import Session, joinedload
from sqlalchemy import and_, or_, desc, asc, func
from fastapi import HTTPException, status
from typing import List, Optional, Tuple

from app.core.time import as_aware, inicio_de_hoy, utcnow
from app.core import almacen, planes
from app.core.planes import PLANES
from app.models.event import (
    Event, BORRADOR, EN_REVISION, PUBLICADO, RECHAZADO,
)
from app.models.event_document import EventDocument, TIPOS as TIPOS_DE_DOCUMENTO
from app.models.event_image import EventImage
from app.models.category import Category
from app.models.pago import APROBADO as PAGO_APROBADO, Pago
from app.models.user import User
from app.schemas.event import EventCreate, EventUpdate, EventFilters

def _ventana_autorizada(fecha, fin):
    """
    El tramo que un permiso cubre: de la hora de inicio a la de término.

    Sin hora de término, **dura lo que su día** — la misma regla que usa el mapa
    para decidir si un evento sigue en marcha, y tiene que ser la misma: con una
    regla en cada sitio, un evento podría estar «en marcha» para el mapa y fuera
    de su permiso para esta comprobación. Importa de verdad porque los 369
    eventos sembrados tienen `ends_at` en NULL.
    """
    inicio = as_aware(fecha)
    if fin is not None:
        return inicio, as_aware(fin)
    return inicio, inicio.replace(hour=23, minute=59, second=59, microsecond=0)


def _permiso_sigue_cubriendo(antes: dict, ahora: dict) -> bool:
    """
    Si el permiso presentado sigue amparando el evento después de una edición.

    ------------------------------------------------------------------------
    La regla es de dirección, no de campo
    ------------------------------------------------------------------------
    Lo primero que se piensa es «si cambia la fecha o la hora, a revisión». Pero
    eso castiga por igual mover el evento a otro día y corregir que termina a las
    22:30 en vez de a las 23:00, y esta pantalla ya tiene escrita la advertencia
    de por qué eso es malo: si cualquier retoque saca el evento del mapa,
    arreglar un detalle cuesta días de espera y la gente deja los errores puestos.

    Así que la pregunta no es qué cambió sino **hacia dónde**: la ventana nueva
    tiene que caber entera dentro de la que ya estaba autorizada.

        Otro lugar          → no cubre, siempre
        Otro día            → no cubre
        Empieza antes       → no cubre (se sale por la izquierda)
        Termina después     → no cubre (se sale por la derecha)
        Acortar o retrasar el inicio dentro del mismo tramo → sigue cubriendo

    Es de Daniel, del 11 de septiembre de 2026, y su argumento es el correcto:
    un permiso ampara un lugar y un tramo; pedir menos de lo autorizado no
    necesita autorizarse otra vez.
    """
    if (antes["location"] or "").strip() != (ahora["location"] or "").strip():
        return False
    i0, f0 = _ventana_autorizada(antes["date"], antes["ends_at"])
    i1, f1 = _ventana_autorizada(ahora["date"], ahora["ends_at"])
    return i1 >= i0 and f1 <= f0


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
        # Si el cupo está lleno pero hay un evento adicional pagado, se deja pasar
        # y el crédito se gasta en este evento más abajo.
        credito = EventService.comprobar_cupo(db, organizer_id, organizador)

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
            # Nace en borrador, no publicado. Sus imágenes y su permiso se suben
            # contra un `id`, así que el evento tiene que existir antes que ellos —
            # y hasta que el permiso esté aprobado no puede anunciarse.
            estado=BORRADOR,
            # El plan Productora destaca todos sus eventos sin tener que pedirlo:
            # es parte de lo que paga. Un organizador del plan gratuito puede
            # destacar uno suelto, y eso lo hará la pasarela al confirmar el pago.
            destacado=PLANES[organizador.plan]["destaca_eventos"] if organizador else False,
        )
        
        db.add(db_event)
        if credito is not None:
            # El evento adicional comprado: sale destacado, que es lo que se pagó,
            # y la orden queda apuntando a él.
            db.flush()
            db_event.destacado = True
            credito.event_id = db_event.id
            credito.usado_at = utcnow()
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

        **Un evento pagado no cuenta.** El catálogo lo dice así: el evento suelto
        «se publica además del gratuito». Si contara, quien paga su segundo
        evento se quedaría sin el gratuito el día que el primero termine.
        """
        pagados = db.query(Pago.event_id).filter(
            Pago.concepto == planes.POR_EVENTO,
            Pago.estado == PAGO_APROBADO,
            Pago.event_id.isnot(None),
        )
        return db.query(Event).filter(
            Event.organizer_id == organizer_id,
            Event.deleted_at.is_(None),
            Event.date > utcnow(),
            Event.id.notin_(pagados),
        ).count()

    @staticmethod
    def credito_disponible(db: Session, organizer_id: int) -> Optional[Pago]:
        """Un evento adicional pagado que todavía no se gastó, si lo hay."""
        return (
            db.query(Pago)
            .filter(
                Pago.user_id == organizer_id,
                Pago.concepto == planes.POR_EVENTO,
                Pago.estado == PAGO_APROBADO,
                Pago.event_id.is_(None),
                Pago.usado_at.is_(None),
            )
            .order_by(Pago.created_at)
            .first()
        )

    @staticmethod
    def promocion_pagada(db: Session, event_id: int) -> bool:
        """Si alguien ya pagó por destacar este evento."""
        return db.query(Pago.id).filter(
            Pago.event_id == event_id,
            Pago.concepto == planes.POR_EVENTO,
            Pago.estado == PAGO_APROBADO,
        ).first() is not None

    @staticmethod
    def comprobar_cupo(
        db: Session, organizer_id: int, organizador: User = None
    ) -> Optional[Pago]:
        """
        Deja publicar, o explica por qué no y qué hacer.

        El 402 (Payment Required) es deliberado y no un 403: no es que no tengas
        permiso, es que este cupo se compra. Un cliente que distingue los dos
        códigos puede llevar al usuario a la pantalla de planes en vez de a un
        mensaje de error genérico.

        Con el cupo lleno y un evento adicional ya pagado, deja pasar y devuelve
        esa orden, para que quien crea el evento la gaste. Si no hay ninguna,
        devuelve `None`.
        """
        if organizador is None:
            organizador = db.query(User).filter(User.id == organizer_id).first()
        plan = organizador.plan if organizador else planes.GRATIS
        limite = planes.limite_de_eventos_activos(plan)
        if limite is None:
            return None

        activos = EventService.contar_activos(db, organizer_id)
        if activos < limite:
            return None

        credito = EventService.credito_disponible(db, organizer_id)
        if credito is not None:
            return credito

        detalle = PLANES[plan]
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=(
                f"Tu plan {detalle['nombre'].lower()} permite {limite} "
                f"{'evento activo' if limite == 1 else 'eventos activos'} a la vez y ya "
                f"{'tienes uno' if activos == 1 else f'tienes {activos}'}. Para publicar "
                f"otro, paga {planes.en_pesos(planes.PRECIO_POR_EVENTO_CLP)} por un evento "
                f"adicional o pasa al plan Productora "
                f"({planes.en_pesos(planes.PRECIO_PRODUCTORA_MENSUAL_CLP)} al mes)."
            ),
        )

    @staticmethod
    def _consulta_base(
        db: Session,
        incluir_borrados: bool = False,
        incluir_no_publicados: bool = False,
        incluir_sinteticos: bool = False,
    ):
        """
        Consulta base de eventos, y el único sitio donde se decide qué es visible.

        Existe para que los filtros no se puedan olvidar: cualquier consulta nueva
        que salga de aquí ya los trae. Un `db.query(Event)` suelto en este archivo
        es un error — devolvería eventos dados de baja o sin aprobar.

        ------------------------------------------------------------------
        Dos filtros, y el segundo es nuevo
        ------------------------------------------------------------------
        `es_sintetico` es el tercero: los eventos que sembró el generador del
        recomendador no ocurrieron y no son de nadie, así que no salen en el mapa
        ni en «mis eventos». Solo los pide el pipeline de ML.

        `deleted_at` es el borrado suave. `estado` es la revisión: **solo
        `publicado` sale en el mapa y en la búsqueda**, porque un evento sin el
        permiso de su recinto aprobado no puede anunciarse — alguien iría, no
        habría nada, y el riesgo lo habría corrido quien confió en la plataforma.

        `incluir_no_publicados` lo activan **exactamente tres sitios**, y ninguno
        es público:

          - `get_events_by_organizer`, porque tus propios borradores y lo que
            tienes en revisión tienes que verlo.
          - `pendientes_de_revision`, que es la cola del administrador.
          - `_evento_propio`, para poder subirle archivos a un borrador.

        Cualquier otro sitio que lo active está publicando algo sin aprobar. Es
        deliberadamente incómodo de escribir por eso.
        """
        consulta = db.query(Event)
        if not incluir_borrados:
            consulta = consulta.filter(Event.deleted_at.is_(None))
        if not incluir_no_publicados:
            consulta = consulta.filter(Event.estado == PUBLICADO)
        if not incluir_sinteticos:
            # Los eventos del generador no son de nadie y no ocurrieron. Se
            # excluyen aquí y no en cada endpoint por el mismo motivo que los
            # otros dos filtros: para que no se puedan olvidar. El único que los
            # quiere es el pipeline del recomendador, que los pide a propósito.
            consulta = consulta.filter(Event.es_sintetico.is_(False))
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
        
        # Palabras sueltas: cualquiera de ellas. Las de menos de tres letras no
        # filtran, porque calzan con casi todo.
        if filters.terminos:
            palabras = [p for p in filters.terminos.split() if len(p) >= 3]
            if palabras:
                conditions.append(
                    or_(
                        *[
                            or_(Event.name.ilike(f"%{p}%"), Event.description.ilike(f"%{p}%"))
                            for p in palabras
                        ]
                    )
                )

        # Filtro por categoría
        if filters.category_id:
            conditions.append(Event.category_id == filters.category_id)
        
        # Filtro por ubicación
        if filters.location:
            location_term = f"%{filters.location}%"
            conditions.append(Event.location.ilike(location_term))
        
        if filters.gratis:
            conditions.append(Event.is_free.is_(True))

        # «Barato»: lo gratis y lo que parte en ese precio o menos.
        if filters.precio_max is not None:
            conditions.append(
                or_(Event.is_free.is_(True), Event.price_min <= filters.precio_max)
            )

        # Filtro por rango de fechas
        if filters.date_from:
            conditions.append(Event.date >= filters.date_from)

        if filters.date_to:
            conditions.append(Event.date <= filters.date_to)

        # La ventana del mapa. Mira hacia adelante o hacia atrás según el signo, y
        # nunca las dos cosas: son dos preguntas distintas.
        #
        # Un rango explícito (`date_from`/`date_to`) manda sobre ella: quien pide
        # fechas concretas sabe lo que quiere. Y `ventana_dias=0` la desactiva —es
        # lo que usan el calendario del recinto, las estadísticas y el pipeline de
        # ML para pedir el histórico entero.
        if filters.ventana_dias and not (filters.date_from or filters.date_to):
            ahora = utcnow()
            #
            # Qué se está viendo, dicho una vez
            # ---------------------------------
            # Un evento **no ha terminado** mientras quede antes de su hora de
            # término; y si nadie declaró una, **dura lo que su día**. Es la misma
            # regla que `rango()` en `frontend/src/eventos/formato.js`, y tiene que
            # serlo: con una regla en cada sitio, el calendario diría «ya pasó» de
            # algo que el mapa sigue pintando.
            #
            # `date >= inicio_de_hoy()` dice «su día todavía no ha acabado» sin
            # calcular el final del día de cada fila.
            #
            # Las dos mitades se escriben enteras en vez de negar una con `not_()`,
            # y **no es duplicación**: en SQL, `NOT` de una comparación con NULL da
            # NULL, y una condición NULL descarta la fila. Con `not_()`, los
            # eventos sin `ends_at` —hoy son los 369 de la base— se habrían caído
            # de la ventana hacia atrás en silencio, que es justo la mitad que se
            # está añadiendo. `IS NULL` sí es un booleano de verdad.
            comienza_hoy_o_despues = Event.date >= inicio_de_hoy()
            sin_termino = Event.ends_at.is_(None)
            con_termino = Event.ends_at.isnot(None)

            en_marcha_o_por_venir = or_(
                and_(con_termino, Event.ends_at >= ahora),
                and_(sin_termino, comienza_hoy_o_despues),
            )
            ya_termino = or_(
                and_(con_termino, Event.ends_at < ahora),
                and_(sin_termino, Event.date < inicio_de_hoy()),
            )

            if filters.ventana_dias > 0:
                # ---------------------------------------------------------------
                # Hacia adelante: lo que está en marcha y lo que viene
                # ---------------------------------------------------------------
                # El suelo es «no ha terminado» y no `date >= ahora`, que es lo que
                # había. La diferencia es un evento que empezó a las 18:00 cuando
                # son las 20:00: sigue ocurriendo y el mapa lo estaba escondiendo.
                # Es justo el que más falta hace ver, porque todavía se puede ir.
                #
                # Y son DOS techos, no uno. Un evento normal entra 14 días antes;
                # uno destacado, 60. No es un rango único: es una condición **por
                # evento**, y de ahí el OR. Con un solo rango habría que elegir
                # entre esconder los destacados o adelantar todos, que son las dos
                # formas de que destacar no signifique nada. Los destacados nunca
                # ven menos que la ventana pedida: si se piden 90 días, 90 para
                # todos.
                hasta_normal = ahora + timedelta(days=filters.ventana_dias)
                hasta_destacado = ahora + timedelta(
                    days=max(filters.ventana_dias, planes.VENTANA_AMPLIADA_DIAS)
                )
                conditions.append(en_marcha_o_por_venir)
                conditions.append(or_(
                    and_(Event.destacado.is_(False), Event.date <= hasta_normal),
                    and_(Event.destacado.is_(True), Event.date <= hasta_destacado),
                ))
            else:
                # ---------------------------------------------------------------
                # Hacia atrás: solo lo que ya terminó, y por poco tiempo
                # ---------------------------------------------------------------
                # Existe para una cosa concreta: **poder reseñar lo que fuiste a
                # ver**. Hasta ahora, lo que terminaba desaparecía del mapa y con
                # ello la forma de encontrarlo; la reseña quedaba a merced de que la
                # persona recordara el nombre y lo buscara.
                #
                # Por poco tiempo a propósito. Una reseña se escribe con el recuerdo
                # fresco, y un mapa con meses de eventos terminados encima es
                # exactamente lo que se quiso quitar de en medio.
                #
                # Aquí no hay ventana ampliada para los destacados: haber pagado por
                # aparecer antes no es haber pagado por seguir apareciendo después.
                desde = ahora - timedelta(days=abs(filters.ventana_dias))
                conditions.append(ya_termino)
                conditions.append(Event.date >= desde)
        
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
        # `incluir_no_publicados`: tus borradores, lo que tienes en revisión y lo
        # rechazado tienes que verlo — es tu lista de trabajo. Es el único listado
        # de eventos que los enseña, y solo los tuyos.
        return EventService._consulta_base(
            db, incluir_no_publicados=True
        ).filter(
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
        Actualizar un evento propio, sea cual sea su estado.

        Mismo arreglo y mismo motivo que en `delete_event`: con `get_event_by_id`
        un borrador recién creado no se podía **editar**, que es literalmente lo
        único que se puede hacer con un borrador. Ver la nota de allí.
        """
        # `_evento_propio` ya lanza 404 si no existe y 403 si no es tuyo, así que
        # las dos comprobaciones que había aquí sobraban. Se quitan y no se dejan
        # «por si acaso»: una comprobación duplicada es un sitio más donde los dos
        # mensajes pueden dejar de coincidir.
        event = EventService._evento_propio(db, event_id, current_user_id)

        # Verificar categoría si se actualiza
        if event_update.category_id:
            category = db.query(Category).filter(Category.id == event_update.category_id).first()
            if not category:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Categoría no encontrada"
                )
        
        # ------------------------------------------------------------------
        # Cambiar la fecha o el lugar devuelve el evento a revisión
        # ------------------------------------------------------------------
        # Y esto se deriva directamente de qué certifica el permiso: **este evento,
        # en ese lugar, esa fecha**. Un contrato de arriendo de la Plaza Ñuñoa para
        # el 20 de diciembre no dice nada sobre el 27 en el Parque Bustamante.
        #
        # Así que si cambia una de las dos, lo aprobado ya no cubre lo que se va a
        # anunciar, y dejarlo publicado sería exactamente el agujero que la
        # revisión existe para cerrar: alguien va, no hay nada, y el riesgo lo
        # corrió quien confió en la plataforma.
        #
        # **Y solo esas dos.** Corregir una errata en la descripción, ajustar el
        # precio o el aforo, cambiar la imagen: nada de eso saca el evento del
        # mapa. Si lo hiciera, arreglar una tilde costaría dos días de espera y la
        # gente dejaría los errores puestos — que es peor para quien lee la ficha
        # que la errata.
        antes = {"date": event.date, "location": event.location, "ends_at": event.ends_at}

        update_data = event_update.dict(exclude_unset=True)
        for field, value in update_data.items():
            setattr(event, field, value)

        ahora = {"date": event.date, "location": event.location, "ends_at": event.ends_at}
        se_salio_del_permiso = (
            event.estado == PUBLICADO and not _permiso_sigue_cubriendo(antes, ahora)
        )
        if se_salio_del_permiso:
            """
            El evento se movió fuera de lo que su permiso ampara.

            ------------------------------------------------------------------
            Va a `rechazado` y no a `en_revision`, y el cambio importa
            ------------------------------------------------------------------
            Antes iba a la cola del equipo. Pero al invalidar el papel viejo **no
            queda nada que revisar**: mandarlo allí le daría trabajo a alguien
            para que abriera un documento que ya sabemos que no sirve, y de paso
            ocuparía un sitio en una cola que se mide por lo que tarda.

            Quien tiene algo que hacer es el organizador, y `rechazado` es
            exactamente el estado que se lo dice: invisible en el mapa, la fila
            intacta con todas sus métricas, y el motivo a la vista en su pantalla.
            No hizo falta un estado nuevo — decisión de Daniel del 11 de
            septiembre de 2026.

            `revisado_at` arranca el plazo de 15 días de `plazo_para_corregir`.
            Al vencer no pasa nada en los datos: se queda rechazado.
            """
            # Los permisos vigentes dejan de contar. No se borran: ver la nota de
            # `invalidado_at`.
            ahora_utc = utcnow()
            db.query(EventDocument).filter(
                EventDocument.event_id == event.id,
                EventDocument.invalidado_at.is_(None),
            ).update({"invalidado_at": ahora_utc}, synchronize_session=False)

            cambio_el_lugar = (antes["location"] or "").strip() != (event.location or "").strip()
            event.estado = RECHAZADO
            event.revisado_at = ahora_utc
            event.enviado_a_revision_at = None
            # Lo escribe el sistema y no una persona, así que dice exactamente qué
            # pasó y qué hay que hacer. Un motivo genérico obligaría a adivinar
            # cuál de los dos cambios fue.
            event.motivo_rechazo = (
                (
                    "Cambiaste el lugar del evento, y el permiso que habías "
                    "presentado era para el anterior."
                    if cambio_el_lugar
                    else
                    "Cambiaste el evento a un horario que el permiso presentado no "
                    "cubría."
                )
                + " Adjunta el permiso del lugar y la fecha nuevos y vuelve a "
                "enviarlo a revisión. Mientras tanto no aparece en el mapa."
            )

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
        Dar de baja un evento propio, sea cual sea su estado.

        **Por `_evento_propio` y no por `get_event_by_id`**, y el cambio arregla un
        fallo que estuvo latente hasta que existieron los estados de revisión
        (25 ago 2026): `get_event_by_id` sale de `_consulta_base` **sin**
        `incluir_no_publicados`, así que solo ve lo publicado. Consecuencia medida:
        alguien creaba un evento —que nace en `borrador`— y recibía un 404 al
        intentar darlo de baja. Un 404 sobre algo suyo que existe y que está viendo
        en «Mis eventos».

        Lo mismo valía para un rechazado, que es justo el que más ganas dan de
        borrar. `_evento_propio` ya hace las dos comprobaciones —existe y es tuyo—
        y ve los no publicados a propósito.
        """
        event = EventService._evento_propio(db, event_id, current_user_id)

        # Un evento adicional pagado que se da de baja **sin haberse publicado
        # nunca** devuelve su crédito: se pagó por publicar un evento, y este no
        # llegó a verse. Pasa, por ejemplo, cuando el envío a revisión falla a
        # mitad y la app deshace el evento recién creado. Uno que sí se publicó
        # gastó lo que compró, aunque después se dé de baja.
        if event.estado != PUBLICADO:
            for credito in db.query(Pago).filter(
                Pago.event_id == event.id,
                Pago.estado == PAGO_APROBADO,
                Pago.usado_at.isnot(None),
            ):
                credito.event_id = None
                credito.usado_at = None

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
        """
        El evento, si existe, está vigente y es de quien pregunta.

        Ve los no publicados a propósito: subirle una imagen o un permiso a un
        borrador es justo lo que hay que poder hacer antes de entregarlo. Sin esto,
        un evento recién creado sería invisible para su propio dueño.
        """
        event = (
            EventService._consulta_base(db, incluir_no_publicados=True)
            .filter(Event.id == event_id)
            .first()
        )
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

        ------------------------------------------------------------------
        Lo que ya se pagó no se vuelve a cobrar
        ------------------------------------------------------------------
        «Se puede quitar en cualquier momento», dice la pantalla. Si quien pagó
        la quita y después la quiere de vuelta, la promoción **ya es suya**: se
        enciende sin pasar otra vez por Webpay.
        """
        event = EventService._evento_propio(db, event_id, organizador.id)
        EventService.comprobar_promocionable(event)

        plan = organizador.plan or planes.GRATIS
        incluida = PLANES.get(plan, PLANES[planes.GRATIS])["destaca_eventos"]
        if not incluida and not EventService.promocion_pagada(db, event.id):
            raise HTTPException(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                detail=(
                    f"Promocionar «{event.name}» cuesta "
                    f"{planes.en_pesos(planes.PRECIO_POR_EVENTO_CLP)}. Con el plan "
                    f"Productora ({planes.en_pesos(planes.PRECIO_PRODUCTORA_MENSUAL_CLP)} "
                    f"al mes) va incluido."
                ),
            )

        event.destacado = True
        db.commit()
        db.refresh(event)
        return event

    @staticmethod
    def comprobar_promocionable(event: Event) -> None:
        """
        **Solo se promociona lo que ya está publicado y todavía no ocurrió.**

        Decisión de Daniel (9 de noviembre de 2026): la pantalla ofrecía
        promocionar un evento rechazado y otro en revisión. Pagar por destacar
        algo que nadie puede ver —o que quizá no se apruebe nunca— es cobrar por
        nada. Y lo que ya pasó no gana nada con salir más arriba.

        409 y no 402: no es que falte pagar, es que el evento no está en un estado
        en el que la compra tenga sentido.
        """
        if event.estado != PUBLICADO:
            como = {
                EN_REVISION: "todavía está en revisión",
                RECHAZADO: "no tiene el permiso aprobado",
            }.get(event.estado, "todavía no se ha enviado a revisión")
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"Solo se pueden promocionar eventos publicados, y «{event.name}» "
                    f"{como}. Cuando quede publicado podrás promocionarlo."
                ),
            )
        if as_aware(event.date) <= utcnow():
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"«{event.name}» ya ocurrió: promocionarlo no serviría de nada.",
            )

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

    # ------------------------------------------------------------------
    # Las imágenes del evento
    # ------------------------------------------------------------------

    @staticmethod
    def limite_de_imagenes(event: Event, organizador: User) -> int:
        """
        Cuántas imágenes admite **este** evento.

        Vale la vía por la que se pagó y no solo el plan de la cuenta: un
        organizador gratuito que compró la promoción de un evento suelto tiene sus
        cinco en ese evento. Ver la nota de `planes.limite_de_imagenes`.
        """
        plan = (organizador.plan if organizador else None) or planes.GRATIS
        return planes.limite_de_imagenes(plan, bool(event.destacado))

    @staticmethod
    def subir_imagen(
        db: Session, event_id: int, organizador: User, datos: bytes, nombre: str
    ) -> EventImage:
        """
        Guardar una imagen de un evento propio.

        Cuatro comprobaciones y las cuatro hacen falta:

          1. **El evento es tuyo.** `_evento_propio` responde 404 y no 403 a un
             evento de otro, para no confirmar de quién es lo que no se ve.
          2. **La extensión está permitida**, y solo se conserva ella del nombre
             original. Ver `core/almacen.py`: un nombre de archivo que llega de
             fuera puede escribir donde no debe.
          3. **Los primeros bytes corresponden.** El `Content-Type` lo escribe el
             cliente, así que decir «esto es un JPEG» es gratis.
          4. **Cabe en el cupo del plan.** 402 y no 400, la misma distinción que en
             el resto: no es que la petición esté mal, es que ese hueco se compra.

        El archivo se escribe **antes** de la fila y, si el `commit` falla, se
        borra. Al revés dejaría filas apuntando a archivos que no existen, que es
        la clase de inconsistencia que no se nota hasta que alguien mira la tarjeta.
        """
        event = EventService._evento_propio(db, event_id, organizador.id)

        extension = almacen.extension_de(nombre)
        if not extension:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    "Formato no admitido. Se aceptan "
                    + ", ".join(e.lstrip(".").upper() for e in almacen.EXTENSIONES)
                    + "."
                ),
            )

        if len(datos) > almacen.TOPE_BYTES:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail=(
                    f"La imagen pesa {len(datos) // 1024 // 1024} MB y el máximo es "
                    f"{almacen.TOPE_BYTES // 1024 // 1024} MB."
                ),
            )

        if not almacen._parece_imagen(datos, extension):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    "El archivo no parece una imagen. La extensión dice que sí, pero "
                    "su contenido no empieza como una."
                ),
            )

        limite = EventService.limite_de_imagenes(event, organizador)
        cuantas = db.query(EventImage).filter(EventImage.event_id == event_id).count()
        if cuantas >= limite:
            raise HTTPException(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                detail=(
                    f"Este evento admite {limite} "
                    f"{'imagen' if limite == 1 else 'imágenes'} y ya "
                    f"{'la tiene' if limite == 1 else 'las tiene'}. "
                    f"Promocionarlo por {planes.en_pesos(planes.PRECIO_POR_EVENTO_CLP)} "
                    f"sube el límite a {planes.PLANES[planes.POR_EVENTO]['imagenes']}, "
                    f"y el plan Productora lo deja en "
                    f"{planes.PLANES[planes.PRODUCTORA]['imagenes']} para todos tus "
                    f"eventos."
                ),
            )

        archivo, url = almacen.guardar(datos, extension)
        imagen = EventImage(
            event_id=event_id,
            url=url,
            archivo=archivo,
            # Al final de la fila. `cuantas` sirve como orden porque las imágenes
            # solo se añaden y se quitan, no se insertan por el medio.
            orden=cuantas,
        )
        db.add(imagen)
        try:
            db.commit()
        except Exception:
            db.rollback()
            # El archivo ya está en disco: si la fila no entra, se retira. Si no,
            # queda un archivo que nada referencia y nadie va a borrar.
            almacen.borrar(archivo)
            raise
        db.refresh(imagen)

        # La portada del evento sigue siendo `image_url`, porque es lo que leen los
        # 373 eventos sembrados y todo lo portado. La primera imagen que se sube la
        # rellena si estaba vacía: así subir una imagen hace lo que quien la sube
        # espera —que se vea— sin tener que tocar otro campo.
        if not event.image_url:
            event.image_url = url
            db.commit()

        return imagen

    @staticmethod
    def borrar_imagen(db: Session, event_id: int, image_id: int, organizador: User) -> None:
        """
        Quitar una imagen de un evento propio, con su archivo.

        El archivo se borra **después** del `commit`, no antes: si el `commit`
        fallara con el archivo ya fuera, la fila seguiría apuntando a nada. Al
        revés, lo peor que puede pasar es un archivo huérfano en disco, que no
        rompe ninguna pantalla.
        """
        EventService._evento_propio(db, event_id, organizador.id)
        imagen = (
            db.query(EventImage)
            .filter(EventImage.id == image_id, EventImage.event_id == event_id)
            .first()
        )
        if not imagen:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Imagen no encontrada",
            )

        archivo = imagen.archivo
        era_la_portada = imagen.url

        db.delete(imagen)
        db.commit()
        almacen.borrar(archivo)

        # Si era la portada, la portada pasa a ser la siguiente que quede — o nada.
        # Dejar `image_url` apuntando a un archivo borrado deja la tarjeta con la
        # imagen rota, y el respaldo del `onError` la sustituye por el marcador de
        # posición: o sea que el evento pierde su imagen sin que nadie lo pidiera.
        event = EventService._consulta_base(db).filter(Event.id == event_id).first()
        if event and event.image_url == era_la_portada:
            siguiente = (
                db.query(EventImage)
                .filter(EventImage.event_id == event_id)
                .order_by(EventImage.orden)
                .first()
            )
            event.image_url = siguiente.url if siguiente else None
            db.commit()

    # ------------------------------------------------------------------
    # La revisión: entregar, aprobar, rechazar
    # ------------------------------------------------------------------

    @staticmethod
    def enviar_a_revision(db: Session, event_id: int, organizador: User) -> Event:
        """
        Entregar un evento para que lo revisen.

        **Exige al menos un documento**, y ahí está el punto entero de esta
        pantalla: el permiso del recinto es lo que separa un evento de un anuncio.
        Sin él, quien revisa la cola no tiene qué revisar y la aprobación sería un
        sello sin comprobar nada — o sea, peor que no tenerla, porque promete una
        verificación que no ocurre.

        Se puede entregar desde `borrador` y desde `rechazado`: corregir lo que
        faltaba y volver a entregar es el camino normal, no una excepción.

        Desde `publicado` no, y devuelve 409: ya está aprobado. Y desde
        `en_revision` tampoco, para que pulsar dos veces no reinicie el plazo.
        """
        event = EventService._evento_propio(db, event_id, organizador.id)

        if event.estado == PUBLICADO:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Este evento ya está publicado.",
            )
        if event.estado == EN_REVISION:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Este evento ya está en revisión. Te avisamos en cuanto se resuelva.",
            )

        # Solo los vigentes. Un permiso invalidado por una edición sigue en la
        # tabla como traza, y contarlo dejaría reentregar el evento con el papel
        # del recinto anterior — que es justo el agujero que `invalidado_at`
        # viene a tapar.
        cuantos = (
            db.query(EventDocument)
            .filter(
                EventDocument.event_id == event_id,
                EventDocument.invalidado_at.is_(None),
            )
            .count()
        )
        if cuantos == 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    "Falta el documento que habilita el evento en ese lugar: el "
                    "contrato de arriendo del recinto, el certificado de la "
                    "municipalidad, o el permiso de la junta de vecinos si es "
                    "gratuito. Es lo que se revisa."
                ),
            )

        event.estado = EN_REVISION
        # El reloj del plazo empieza **aquí**, no cuando se creó el borrador. Es lo
        # que permite al panel del equipo decir cuánto lleva esperando de verdad.
        event.enviado_a_revision_at = utcnow()
        # Se limpia el motivo del rechazo anterior: seguir enseñándolo mientras se
        # revisa la corrección dice que el problema sigue ahí.
        event.motivo_rechazo = None
        event.revisado_at = None
        db.commit()
        db.refresh(event)
        return event

    @staticmethod
    def pendientes_de_revision(db: Session):
        """
        La cola del administrador: lo que está esperando revisión.

        Lo más antiguo primero, y no lo más reciente: una cola que atiende primero
        lo último deja el fondo sin tocar para siempre, y ahí están justamente los
        eventos cuya fecha se acerca.
        """
        return (
            EventService._consulta_base(db, incluir_no_publicados=True)
            .filter(Event.estado == EN_REVISION)
            .options(joinedload(Event.organizer), joinedload(Event.category))
            # Por cuándo se **entregó**, no por cuándo se creó. Con `created_at` un
            # borrador de hace un mes entregado hoy se colaba delante de uno
            # entregado la semana pasada, o sea que la cola atendía al revés justo
            # a quien más lleva esperando. `coalesce` por si quedara alguna fila
            # anterior a esta columna: cae a la creación, que es lo que había.
            .order_by(asc(func.coalesce(Event.enviado_a_revision_at, Event.created_at)))
            .all()
        )

    @staticmethod
    def resolver_revision(
        db: Session, event_id: int, aprobado: bool, motivo: str = None
    ) -> Event:
        """
        Aprobar o rechazar. Solo un administrador llega aquí.

        **Rechazar sin motivo no se puede**, y se comprueba aquí y no solo en la
        pantalla: un rechazo sin motivo obliga a adivinar qué corregir, y lo que se
        corrige a ciegas se vuelve a entregar igual. Es trabajo doble para las dos
        partes y acaba en un ticket de soporte.

        Solo se resuelve lo que está `en_revision`. Aprobar un borrador saltaría la
        entrega —o sea, la comprobación de que hay documento— y rechazar algo ya
        publicado dejaría un evento fuera del mapa por una pulsación en la cola
        equivocada.
        """
        event = (
            EventService._consulta_base(db, incluir_no_publicados=True)
            .filter(Event.id == event_id)
            .first()
        )
        if not event:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Evento no encontrado"
            )
        if event.estado != EN_REVISION:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Este evento está «{event.estado}», no en revisión.",
            )

        limpio = (motivo or "").strip()
        if not aprobado and len(limpio) < 10:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    "Un rechazo necesita un motivo de al menos 10 caracteres: es lo "
                    "que dice qué corregir."
                ),
            )

        event.estado = PUBLICADO if aprobado else RECHAZADO
        event.motivo_rechazo = None if aprobado else limpio
        event.revisado_at = utcnow()
        db.commit()
        db.refresh(event)
        return event

    # ------------------------------------------------------------------
    # Los documentos que habilitan el evento
    # ------------------------------------------------------------------

    @staticmethod
    def subir_documento(
        db: Session, event_id: int, organizador: User, datos: bytes,
        nombre: str, tipo: str,
    ) -> EventDocument:
        """
        Adjuntar un permiso a un evento propio.

        **Sin cupo por plan**, y eso es a propósito: los documentos no son un
        extra que se vende, son el requisito. Cobrar por poder entregar el permiso
        que la ley pide sería cobrar por cumplirla.
        """
        EventService._evento_propio(db, event_id, organizador.id)

        if tipo not in TIPOS_DE_DOCUMENTO:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Tipo no válido. Los tipos son: {', '.join(TIPOS_DE_DOCUMENTO)}.",
            )

        extension = almacen.extension_de(nombre, documentos=True)
        if not extension:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Formato no admitido. Se acepta PDF, JPG, PNG, WebP o AVIF.",
            )
        if len(datos) > almacen.TOPE_BYTES:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail=(
                    f"El archivo pesa {len(datos) // 1024 // 1024} MB y el máximo es "
                    f"{almacen.TOPE_BYTES // 1024 // 1024} MB."
                ),
            )
        if not almacen.parece_del_tipo(datos, extension):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    "El archivo no parece lo que dice su extensión: su contenido no "
                    "empieza como un PDF ni como una imagen."
                ),
            )

        archivo, url = almacen.guardar(datos, extension, carpeta=almacen.DOCUMENTOS)
        documento = EventDocument(
            event_id=event_id,
            tipo=tipo,
            # Solo para enseñarlo. **Nunca para abrir un archivo con él**: ver la
            # nota de `core/almacen.py`.
            nombre_original=nombre[:255],
            url=url,
            archivo=archivo,
        )
        db.add(documento)
        try:
            db.commit()
        except Exception:
            db.rollback()
            almacen.borrar(archivo, carpeta=almacen.DOCUMENTOS)
            raise
        db.refresh(documento)
        return documento

    @staticmethod
    def borrar_documento(
        db: Session, event_id: int, doc_id: int, organizador: User
    ) -> None:
        """
        Quitar un permiso de un evento propio.

        **No se puede mientras está en revisión**, y devuelve 409. Quien esté
        mirándolo en la cola se quedaría con un evento sin nada que revisar a mitad
        de su trabajo, y eso no se distingue de una entrega hecha sin documento.
        """
        event = EventService._evento_propio(db, event_id, organizador.id)
        if event.estado == EN_REVISION:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    "Este evento está en revisión. Espera a que se resuelva para "
                    "cambiar sus documentos."
                ),
            )
        documento = (
            db.query(EventDocument)
            .filter(EventDocument.id == doc_id, EventDocument.event_id == event_id)
            .first()
        )
        if not documento:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Documento no encontrado"
            )
        archivo = documento.archivo
        db.delete(documento)
        db.commit()
        almacen.borrar(archivo, carpeta=almacen.DOCUMENTOS)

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