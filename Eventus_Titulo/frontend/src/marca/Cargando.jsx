import { ISOTIPO, RECORRIDO } from './trazos'
import './marca.css'

/**
 * El indicador de carga de la marca.
 *
 * Es el propio isotipo animado: la rueda de puntos se enciende en recorrido y
 * la gota flota. Dice «estamos mirando el mapa por ti», que es más de lo que
 * dice un círculo girando —y ese círculo era el mismo que el de cualquier otra
 * web—. Sustituye a `.ev-btn__spinner` en todas partes.
 *
 * El orden de los círculos **es** la animación: se encienden en cascada con
 * `:nth-of-type`, así que van en orden de recorrido (`RECORRIDO`, no
 * `ISOTIPO.circulos`). Ver la nota de `trazos.js`.
 *
 * `size` es el alto: un número son píxeles, como en `Logo`, y una cadena pasa
 * tal cual, que es lo que necesita el botón para seguir a su tipografía
 * (`1.15em`) en vez de quedarse clavado.
 *
 * Por debajo de 20 px la gota se queda quieta —lo pide el kit—: a ese tamaño
 * su vaivén no se distingue y solo emborrona la silueta. Con una medida en
 * `em` no se puede saber cuánto mide, así que se asume que es pequeña; es el
 * caso de los botones y de los campos, que es donde se usa.
 *
 * Con `prefers-reduced-motion` el símbolo se queda fijo y opaco: sigue estando
 * ahí, sigue diciendo que algo pasa, pero no se mueve.
 */
const Cargando = ({ size = 20, etiqueta = 'Cargando', pequeno, className = '', ...props }) => {
  const esPequeno = pequeno ?? (typeof size === 'number' ? size <= 20 : true)

  // Con etiqueta se anuncia; sin ella es decoración. Dentro de un botón sobra:
  // el propio botón ya lleva `aria-busy`, y dos avisos del mismo estado se
  // leen dos veces.
  const etiquetas = etiqueta
    ? { role: 'status', 'aria-label': etiqueta }
    : { 'aria-hidden': 'true', focusable: 'false' }

  return (
    <svg
      className={`ev-cargando${esPequeno ? ' ev-cargando--sm' : ''} ${className}`.trim()}
      viewBox={ISOTIPO.viewBox}
      style={{ height: size }}
      xmlns="http://www.w3.org/2000/svg"
      fill="currentColor"
      {...etiquetas}
      {...props}
    >
      {RECORRIDO.map((c) => (
        <circle key={`${c.cx}-${c.cy}`} cx={c.cx} cy={c.cy} r={ISOTIPO.radio} />
      ))}
      <path d={ISOTIPO.pin} />
    </svg>
  )
}

export default Cargando
