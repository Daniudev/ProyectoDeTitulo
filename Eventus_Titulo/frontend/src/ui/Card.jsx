import Carrusel from './Carrusel'

/**
 * Tarjeta.
 *
 * Los subcomponentes se exportan por separado para que EventCard, SavedEvents
 * y MyEventsPage —que hoy pintan tres tarjetas distintas para el mismo
 * evento— puedan componer la misma estructura.
 */
const Card = ({ children, interactive = false, as: Componente = 'div', className = '', ...props }) => {
  const esBoton = interactive && Componente === 'div'
  return (
    <Componente
      className={['ev-card', interactive ? 'ev-card--interactive' : '', className]
        .filter(Boolean)
        .join(' ')}
      // Una tarjeta clicable tiene que ser alcanzable con teclado; si no,
      // la lista entera queda inaccesible sin ratón.
      tabIndex={esBoton ? 0 : undefined}
      role={esBoton ? 'button' : undefined}
      onKeyDown={
        esBoton
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                props.onClick?.(e)
              }
            }
          : undefined
      }
      {...props}
    >
      {children}
    </Componente>
  )
}

/**
 * Zona de imagen de la tarjeta.
 *
 * Acepta `imagenes` (varias) o `src` (una). Ambas terminan en el mismo
 * carrusel, que con una sola imagen no dibuja controles, así que no hay dos
 * caminos distintos que mantener.
 */
export const CardMedia = ({
  src,
  imagenes,
  alt = '',
  badges,
  /*
   * La esquina de arriba a la derecha. Va aparte de `badges` —que se apilan
   * arriba a la izquierda— porque es el otro extremo de la imagen y no compite
   * con ellos por el sitio: con muchas etiquetas, la izquierda se llena y una
   * marca al final de la fila se pierde entre las demás.
   */
  esquina,
  fallback = '/placeholder-event.svg',
}) => {
  const lista = imagenes?.length ? imagenes : src ? [src] : []
  return (
    <div className="ev-card__media">
      <Carrusel imagenes={lista} alt={alt} fallback={fallback} />
      {badges && <div className="ev-card__media-badges">{badges}</div>}
      {esquina && <div className="ev-card__media-esquina">{esquina}</div>}
    </div>
  )
}

export const CardBody = ({ children, className = '' }) => (
  <div className={`ev-card__body ${className}`.trim()}>{children}</div>
)

/** `as` permite ajustar el nivel del encabezado según el contexto: dentro de
 *  una sección puede ser h3, pero en una página de detalle debe ser h1. */
export const CardTitle = ({ children, as = 'h3' }) => {
  const Componente = as
  return <Componente className="ev-card__title">{children}</Componente>
}

export const CardMeta = ({ icon, children }) => (
  <p className="ev-card__meta">
    {icon && <i className={`bi bi-${icon}`} aria-hidden="true" />}
    {children}
  </p>
)

export const CardText = ({ children }) => <p className="ev-card__text">{children}</p>

export const CardFooter = ({ children }) => <div className="ev-card__footer">{children}</div>

export default Card
