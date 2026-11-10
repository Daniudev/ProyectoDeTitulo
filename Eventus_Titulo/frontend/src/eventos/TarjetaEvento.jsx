import Badge from '../ui/Badge'
import Button from '../ui/Button'
import Card, { CardBody, CardFooter, CardMedia, CardTitle } from '../ui/Card'
import Carrusel from '../ui/Carrusel'
import { colorDeCategoria, iconoDeCategoria } from '../mapa/categorias'
import Compartir from './Compartir'
import ComoLlegar from './ComoLlegar'
import { aforo, cuando, desglose, entrada, haEmpezado, yaPaso } from './formato'

/**
 * La tarjeta de un evento y su ficha ampliada.
 *
 * El criterio es la transparencia: si el organizador declaró algo, se muestra;
 * si no lo declaró, se dice que no está en vez de dejar el hueco. Un evento sin
 * hora de término y un evento sin tope de público son estados legítimos y el
 * usuario tiene que poder distinguirlos de «no lo sabemos».
 */

/** Fila de dato con icono, etiqueta y valor. */
const Dato = ({ icon, etiqueta, children, tenue = false }) => (
  <div className={`ev-dato${tenue ? ' ev-dato--tenue' : ''}`}>
    <i className={`bi bi-${icon}`} aria-hidden="true" />
    <span className="ev-dato__cuerpo">
      <span className="ev-dato__etiqueta">{etiqueta}</span>
      <span className="ev-dato__valor">{children}</span>
    </span>
  </div>
)

/**
 * Quién organiza.
 *
 * **El nombre es la puerta a su perfil**, no un botón «Ver perfil» al lado:
 * ahorra espacio y quita un botón de una tarjeta que ya tiene varios. Es la
 * misma regla que en los comentarios.
 *
 * En la meta va cuánta gente lo sigue, que aquí sí es una cifra útil —a
 * diferencia del perfil de una persona—: quien mira está decidiendo si le
 * confía su sábado, y cuánta gente le sigue es parte de esa respuesta. Con
 * cero no se escribe: un «0 seguidores» debajo del nombre hunde a quien acaba
 * de llegar, y todo el mundo empieza ahí.
 */
export const Organizador = ({ organizador, onVerPerfil }) => {
  if (!organizador) return null

  const iniciales = organizador.name
    .split(' ')
    .filter((p) => p.length > 2)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase()

  const nombre = (
    <>
      {organizador.name}
      {organizador.verificado && (
        <i
          className="bi bi-patch-check-fill ev-organizador__verificado"
          title="Organizador verificado"
        />
      )}
    </>
  )

  return (
    <div className="ev-organizador">
      <span className="ev-organizador__avatar" aria-hidden="true">
        {iniciales}
      </span>
      <span className="ev-organizador__cuerpo">
        <span className="ev-organizador__etiqueta">Organiza</span>
        {onVerPerfil ? (
          <button
            type="button"
            className="ev-organizador__nombre ev-organizador__nombre--puerta"
            onClick={onVerPerfil}
          >
            {nombre}
          </button>
        ) : (
          <span className="ev-organizador__nombre">{nombre}</span>
        )}
        <span className="ev-organizador__meta">
          {organizador.tipo}
          {/*
            El recuento se omite si no llega, igual que los seguidores de la línea
            de abajo. `UsuarioPublico` no expone `events_count` —es del prototipo—,
            así que sin esta guarda la ficha de cualquier evento decía
            «Productora ·  eventos publicados», con el hueco donde iba la cifra.

            Y omitir es mejor que poner un cero: «0 eventos publicados» debajo del
            nombre de quien acaba de publicar su primero es falso además de feo. Es
            la misma razón que su docstring da para los seguidores.
          */}
          {organizador.events_count > 0 &&
            ` · ${organizador.events_count} eventos publicados`}
          {organizador.seguidores > 0 &&
            ` · ${organizador.seguidores.toLocaleString('es-CL')} siguen`}
        </span>
      </span>
    </div>
  )
}

/**
 * Tarjeta para listados y para el panel del mapa.
 *
 * `onProximos` es lo que abre el calendario del lugar. Va junto a la dirección
 * a propósito: pertenece al sitio, no al evento.
 */
export const TarjetaEvento = ({
  evento,
  cantidadProximos = 0,
  onAbrir,
  onProximos,
  onVer,
  // Solo lo necesita «cómo llegar»; compartir no pide cuenta. Se pasa explícito
  // en vez de darlo por hecho porque la tarjeta también vive en la galería.
  registrado = false,
  /*
   * El organizador pagó por este hueco. Se rotula, y el rótulo es la condición
   * para poder venderlo: **si una superficie no tiene sitio para escribir
   * «Promocionado», no puede llevar publicidad.** Eso es lo que descarta el
   * marcador del mapa, que a 28 px no tiene dónde ponerlo.
   */
  promocionado = false,
  /*
   * Reportar **este** evento. Va en la tarjeta y no solo en la ficha porque el
   * valor está en la referencia: un reporte que ya sabe de qué evento habla llega a
   * la bandeja del equipo localizable, y sin ella alguien tiene que adivinar cuál
   * era. Se pasa explícito para que los listados sin soporte detrás —la galería—
   * no lo enseñen.
   */
  onReportar,
  ...props
}) => {
  const capacidad = aforo(evento.max_attendees)
  const valor = entrada(evento)

  return (
    <Card
      interactive
      onClick={onAbrir}
      /*
       * La tarjeta pagada **se invierte**: azul de marca sobre superficies claras,
       * casi blanca sobre superficies oscuras. En una lista de tarjetas todas
       * iguales, un rótulo de 12 px no destaca nada; darle la vuelta al contraste
       * sí, y sin gastar el lima, que está reservado a «la acción principal».
       */
      className={promocionado ? 'ev-card--promocionado' : undefined}
      {...props}
    >
      <CardMedia
        imagenes={evento.images}
        alt={evento.name}
        /*
         * La medalla, arriba a la derecha de la imagen. Va **además** del rótulo y
         * no en su lugar: un símbolo dorado dice «esto es especial» de un vistazo,
         * pero solo la palabra dice *por qué*, y la regla es que lo pagado se
         * rotula con la palabra. La medalla es el gancho; el rótulo, la honestidad.
         */
        esquina={
          promocionado ? (
            <span className="ev-medalla" title="Evento promocionado" aria-hidden="true">
              <i className="bi bi-star-fill" />
            </span>
          ) : null
        }
        badges={
          <>
            {/* Va primero y en neutro. Nunca en lima: el acento es el token de
                «la acción principal» y «esto es lo que estás mirando», y gastarlo
                en publicidad sería vender la atención de la propia marca. Y
                nunca «Destacado», que afirma un mérito que nadie ha juzgado. */}
            {promocionado && (
              <Badge className="ev-badge--sobre-imagen" variant="neutral" icon="megaphone">
                Promocionado
              </Badge>
            )}
            <Badge className="ev-badge--sobre-imagen" icon={iconoDeCategoria(evento.category?.name)}>
              {evento.category?.name}
            </Badge>
            <Badge
              className="ev-badge--sobre-imagen"
              icon={capacidad.ilimitado ? 'infinity' : 'people-fill'}
            >
              {capacidad.ilimitado ? 'Sin límite' : evento.max_attendees.toLocaleString('es-CL')}
            </Badge>
            {/*
              Cuánto cuesta entrar, sobre la imagen y no en una cuarta fila de
              datos. Es lo que se mira antes de decidir si se abre la tarjeta
              —igual que la categoría y el aforo, que ya viven aquí—, y en la fila
              habría que bajar la vista para encontrarlo.

              Si no está declarado no se pone nada: `corto` es `null` y el
              distintivo desaparece. Un «Valor no declarado» de 18 px sobre la
              foto es ruido; en la ficha, que es donde se decide de verdad, sí se
              dice con todas sus letras.
            */}
            {valor.corto && (
              <Badge className="ev-badge--sobre-imagen" icon="ticket-perforated">
                {valor.corto}
              </Badge>
            )}
          </>
        }
      />
      <CardBody>
        <CardTitle>{evento.name}</CardTitle>

        <div className="ev-datos">
          <Dato icon="calendar-event" etiqueta="Cuándo">
            {cuando(evento)}
          </Dato>

          <Dato icon="geo-alt" etiqueta="Dónde">
            {evento.location}
            {cantidadProximos > 0 && (
              // Un pin del mapa es un lugar, no un evento: desde aquí se ve
              // todo lo demás que ocurre en la misma dirección.
              <button
                type="button"
                className="ev-proximos"
                onClick={(e) => {
                  e.stopPropagation()
                  onProximos?.(evento)
                }}
              >
                <i className="bi bi-calendar3" aria-hidden="true" />
                Próximos eventos
                <span className="ev-proximos__cuenta">{cantidadProximos}</span>
              </button>
            )}
            {/* En el mismo sitio que en la ficha: al lado de la dirección de la
                que habla, y no en el pie. Que se llame igual y esté en el mismo
                renglón en los dos sitios es una cosa sola que aprender, y de
                paso el pie recupera el hueco. */}
            <ComoLlegar evento={evento} registrado={registrado} texto="Cómo llegar" />
          </Dato>

          <Dato icon={capacidad.ilimitado ? 'infinity' : 'people'} etiqueta="Público">
            {capacidad.texto}
          </Dato>
        </div>

        <Organizador organizador={evento.organizer} />
      </CardBody>

      <CardFooter>
        <Button variant="ghost" size="sm" icon="heart" aria-label="Me gusta" />
        <Button variant="ghost" size="sm" icon="bookmark" aria-label="Guardar" />
        <Button variant="ghost" size="sm" icon="chat" aria-label="Comentarios" />
        <Compartir evento={evento} size="sm" />
        {/*
          Reportar. Cabe de sobra: medido, el pie usa 160 px de los 356 que tiene en
          celular. El apretón que hay documentado era del botón «Ver» **con
          etiqueta** (133 px), no de los iconos.

          Corta la propagación: la tarjeta entera abre la ficha, y reportar no es
          abrirla.
        */}
        {onReportar && (
          <Button
            variant="ghost"
            size="sm"
            icon="flag"
            aria-label={`Reportar ${evento.name}`}
            onClick={(e) => {
              e.stopPropagation()
              onReportar(evento)
            }}
          />
        )}
        <span style={{ marginLeft: 'auto' }}>
          {/* «Ver» no es lo mismo que pulsar la tarjeta. La tarjeta abre la
              ficha; esto lleva el mapa hasta el evento, que es la acción propia
              de una aplicación de mapa y la que no tenía dónde vivir. Cuando
              no se le pasa `onVer` cae al comportamiento de la tarjeta, así que
              los listados que no tienen mapa detrás siguen igual.

              Con mapa detrás va sin etiqueta, y no por gusto: con ella mide
              133 px de los 272 útiles que tiene el pie en el panel de tablet, y
              con compartir dentro ya no cabe. Como icono son 32. Sin mapa
              detrás conserva su texto, que es donde hace falta: en un listado
              suelto, «Ver» a secas no se adivina. */}
          <Button
            variant="outline"
            size="sm"
            icon={onVer ? 'geo-alt' : undefined}
            iconRight={onVer ? undefined : 'arrow-right'}
            onClick={
              onVer
                ? (e) => {
                    e.stopPropagation()
                    onVer(evento)
                  }
                : undefined
            }
            aria-label={onVer ? 'Ver en el mapa' : undefined}
            title={onVer ? 'Ver en el mapa' : undefined}
          >
            {onVer ? null : 'Ver'}
          </Button>
        </span>
      </CardFooter>
    </Card>
  )
}

/**
 * Ficha ampliada, para el modal de detalle.
 *
 * Aquí las fechas van desglosadas en filas etiquetadas en vez de resumidas en
 * una línea: es la pantalla donde el usuario decide si va, y conviene que
 * pueda leer inicio y término por separado sin interpretarlos.
 */
export const DetalleEvento = ({
  evento,
  cantidadProximos = 0,
  onProximos,
  onVerPerfil,
  registrado = false,
}) => {
  const capacidad = aforo(evento.max_attendees)
  const valor = entrada(evento)
  const { fechaInicio, horaInicio, fechaFin, horaFin, finEsElMismoDia } = desglose(evento)

  return (
    <div className="ev-detalle">
      <Carrusel imagenes={evento.images} alt={evento.name} />

      <div className="ev-detalle__badges">
        <Badge
          variant="brand"
          icon={iconoDeCategoria(evento.category?.name)}
          style={{ color: colorDeCategoria(evento.category_id) }}
        >
          {evento.category?.name}
        </Badge>
        {/* El momento del evento, mirado contra el reloj. Estaba escrito fijo
            como «Próximo», así que un evento del mes pasado —al que se llega
            desde «A los que fuiste» para reseñarlo— decía que todavía venía. */}
        {yaPaso(evento) ? (
          <Badge icon="calendar-x">Ya pasó</Badge>
        ) : haEmpezado(evento) ? (
          <Badge variant="accent" icon="broadcast">En curso</Badge>
        ) : (
          <Badge variant="success" icon="calendar-check">Próximo</Badge>
        )}
      </div>

      <div className="ev-datos ev-datos--detalle">
        <Dato icon="play-circle" etiqueta="Comienza">
          {fechaInicio}
          {horaInicio && <span className="ev-dato__hora">{horaInicio}</span>}
        </Dato>

        {fechaFin ? (
          <Dato icon="stop-circle" etiqueta="Termina">
            {finEsElMismoDia ? 'El mismo día' : fechaFin}
            {horaFin && <span className="ev-dato__hora">{horaFin}</span>}
          </Dato>
        ) : (
          // No inventar una hora de término que el organizador no puso.
          <Dato icon="stop-circle" etiqueta="Termina" tenue>
            Sin hora de término declarada
          </Dato>
        )}

        {/*
          Debajo de cuándo empieza y cuándo termina. Es el orden en el que se
          decide si se va: primero si puedes ese día, después si te alcanza.

          Y aquí no se calla cuando falta: **un precio ausente se lee como
          gratis**, así que si el organizador no lo declaró hay que decirlo,
          igual que se dice «Sin hora de término declarada» dos filas más
          arriba. Es la misma regla de la pantalla y la que impide que un evento
          sin dato parezca uno sin cobro.
        */}
        <Dato icon="ticket-perforated" etiqueta="Entrada" tenue={!valor.declarado}>
          {valor.texto}
        </Dato>

        <Dato icon={capacidad.ilimitado ? 'infinity' : 'people'} etiqueta="Público">
          {capacidad.texto}
        </Dato>

        <Dato icon="geo-alt" etiqueta="Dónde">
          {evento.location}
          {cantidadProximos > 0 && (
            <button type="button" className="ev-proximos" onClick={() => onProximos?.(evento)}>
              {/* «Más eventos aquí» y no «Próximos eventos». Lo cazó Daniel
                  recorriendo la app: el rótulo largo y en segundo renglón se leía
                  como un título más de la ficha, no como algo que se pulsa, y
                  «próximos» no decía **dónde** — que es todo el sentido de esto,
                  porque cuelga de la dirección y habla del recinto. Con «aquí»
                  cabe en el mismo renglón que «Cómo llegar», y las dos se leen
                  como lo que son: dos cosas que hacer con este lugar. */}
              <i className="bi bi-calendar3" aria-hidden="true" />
              Más eventos aquí
              <span className="ev-proximos__cuenta">{cantidadProximos}</span>
            </button>
          )}
          {/* Aquí y no en el pie de la ficha, que está lleno —4 px libres a
              360 px—. No es el hueco que quedaba: es el sitio que le toca.
              «Cómo llegar» habla del lugar, igual que «Próximos eventos», y las
              dos cuelgan de la dirección; el pie es para lo que haces con el
              evento. De paso puede ir con su nombre escrito, que es lo que a un
              icono suelto le faltaba. */}
          <ComoLlegar evento={evento} registrado={registrado} texto="Cómo llegar" />
        </Dato>
      </div>

      <Organizador organizador={evento.organizer} onVerPerfil={onVerPerfil} />

      <p className="ev-detalle__descripcion">{evento.description}</p>
    </div>
  )
}

export default TarjetaEvento
