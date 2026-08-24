import { Cargando } from '../marca'

/**
 * Botón.
 *
 * `accent` (lima) está reservado para la acción principal de una pantalla.
 * Si aparece dos veces a la vez deja de señalar nada, así que la variante por
 * defecto es `primary`.
 *
 * Cargando enseña el símbolo de la marca animado y no un círculo girando: es
 * el mismo indicador en toda la aplicación, y hereda `currentColor`, así que
 * funciona igual sobre el azul, sobre el lima o en un botón de contorno.
 */
const Button = ({
  children,
  variant = 'primary',
  size,
  icon,
  iconRight,
  loading = false,
  block = false,
  as: Componente = 'button',
  className = '',
  disabled,
  ...props
}) => {
  const soloIcono = !children && icon
  const clases = [
    'ev-btn',
    `ev-btn--${variant}`,
    size ? `ev-btn--${size}` : '',
    soloIcono ? 'ev-btn--icon' : '',
    block ? 'ev-btn--block' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <Componente
      className={clases}
      disabled={Componente === 'button' ? disabled || loading : undefined}
      aria-disabled={Componente !== 'button' && (disabled || loading) ? true : undefined}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? (
        <Cargando size="1.15em" etiqueta="" />
      ) : (
        icon && <i className={`bi bi-${icon}`} aria-hidden="true" />
      )}
      {children}
      {iconRight && !loading && <i className={`bi bi-${iconRight}`} aria-hidden="true" />}
    </Componente>
  )
}

export default Button
