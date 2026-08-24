/**
 * Etiqueta corta: categoría, rol, estado de un incidente.
 *
 * `color` acepta un color literal para las categorías de evento, que vienen
 * de la base de datos y no se pueden enumerar como variantes.
 */
const Badge = ({
  children,
  variant = 'neutral',
  icon,
  punto = false,
  color,
  className = '',
  ...props
}) => {
  const clases = [
    'ev-badge',
    variant !== 'neutral' ? `ev-badge--${variant}` : '',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <span className={clases} style={color ? { color } : undefined} {...props}>
      {punto && <span className="ev-badge__punto" aria-hidden="true" />}
      {icon && <i className={`bi bi-${icon}`} aria-hidden="true" />}
      {children}
    </span>
  )
}

export default Badge
