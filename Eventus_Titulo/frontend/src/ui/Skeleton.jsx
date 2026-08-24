/**
 * Bloque de carga.
 *
 * Se prefiere al spinner porque conserva la forma de lo que va a llegar, así
 * la interfaz no salta cuando llegan los datos.
 */
const Skeleton = ({ width, height, variant = 'block', className = '', style, ...props }) => (
  <span
    className={['ev-skeleton', `ev-skeleton--${variant}`, className].filter(Boolean).join(' ')}
    style={{ display: 'block', width, height, ...style }}
    aria-hidden="true"
    {...props}
  />
)

/** Varias líneas de texto; la última sale más corta, como un párrafo real. */
export const SkeletonTexto = ({ lineas = 3 }) => (
  <span style={{ display: 'block' }} aria-hidden="true">
    {Array.from({ length: lineas }, (_, i) => (
      <Skeleton
        key={i}
        variant="text"
        width={i === lineas - 1 ? '60%' : '100%'}
      />
    ))}
  </span>
)

export default Skeleton
