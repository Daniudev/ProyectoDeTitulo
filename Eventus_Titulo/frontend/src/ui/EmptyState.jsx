import { Logo } from '../marca'

/**
 * Estado vacío.
 *
 * Aquí vivía la mascota. Al retirarla, el hueco no se deja en blanco: lo ocupa
 * el isotipo atenuado, que cumple la misma función —que la ausencia de datos
 * se lea como una pantalla terminada y no como un error de carga— sin pedirle
 * a un personaje que actúe una emoción.
 *
 * Se atenúa a propósito. Un logo a pleno color en el centro de la pantalla
 * compite con el título y con el botón, que es lo único que la persona tiene
 * que ver aquí.
 *
 * `icono` lo sustituye cuando hay algo más concreto que decir (un buzón vacío,
 * una búsqueda sin resultados); `marca={false}` deja el hueco limpio.
 */
const EmptyState = ({
  titulo,
  children,
  acciones,
  size = 96,
  marca = true,
  icono,
}) => (
  <div className="ev-empty">
    {icono ? (
      <i className={`bi bi-${icono} ev-empty__icono`} aria-hidden="true" />
    ) : (
      marca && <Logo size={size} className="ev-empty__marca" />
    )}

    {titulo && <h3 className="ev-empty__titulo">{titulo}</h3>}
    {children && <p className="ev-empty__texto">{children}</p>}
    {acciones && <div className="ev-empty__acciones">{acciones}</div>}
  </div>
)

export default EmptyState
