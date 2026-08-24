import { ENCAJE, ISOTIPO } from './trazos'
import './marca.css'

/**
 * La marca de Eventus.
 *
 * El isotipo son **cinco círculos en rueda —las personas— y un marcador —el
 * lugar—**: la aplicación en un dibujo, gente reunida en un sitio. Ocupa el
 * lugar donde el prototipo probó una mascota, que se descartó.
 *
 * Se dibuja en línea con `fill="currentColor"`, no con `<img>`, y de ahí sale
 * todo lo demás: hereda el color del contexto, así que el mismo componente
 * sirve en tema claro, oscuro y sobre un fondo de marca sin cambiar de
 * archivo, y no hay una petición por cada logo en pantalla.
 *
 * **La palabra es texto real, no un trazo.** El kit fija Outfit Medium (500)
 * en mayúsculas, y escribirla como texto la deja seleccionable, buscable y
 * legible para un lector de pantalla; dibujarla solo pesaría más. La fuente se
 * autoaloja en `marca.css`. Si no llegara a cargar, cae en la pila del sistema
 * y el encaje se descuadra un poco, pero la marca se sigue leyendo.
 *
 * Variantes:
 *   isotipo   — solo el símbolo. Es lo que se usa por defecto: cuadra en
 *               espacios estrechos y el nombre suele estar al lado en texto.
 *   completo  — símbolo y palabra en una línea. Para cabeceras con ancho.
 *   apilado   — símbolo sobre palabra. Para portadas y pantallas de carga.
 *   texto     — solo la palabra.
 *
 * `size` es **siempre el alto del isotipo en píxeles**. La palabra se mide en
 * relación a él y no por su cuenta, para que las dos piezas no se descuadren
 * al escalar. Los mínimos que fija el kit: 16 px el isotipo solo, 24 px
 * cuando lleva palabra.
 */

const Isotipo = ({ className, style, etiquetas }) => (
  <svg
    className={className}
    viewBox={ISOTIPO.viewBox}
    style={style}
    xmlns="http://www.w3.org/2000/svg"
    fill="currentColor"
    {...etiquetas}
  >
    {ISOTIPO.circulos.map((c) => (
      <circle key={`${c.cx}-${c.cy}`} cx={c.cx} cy={c.cy} r={ISOTIPO.radio} />
    ))}
    <path d={ISOTIPO.pin} />
  </svg>
)

/**
 * La palabra. Hereda el tamaño del contenedor, que es quien lo fija: así el
 * `gap` en `em` del encaje y la letra miden contra lo mismo.
 */
const Palabra = ({ encaje }) => (
  <span className="ev-logo__palabra" style={{ letterSpacing: encaje.tracking }}>
    EVENTUS
  </span>
)

const Logo = ({ variante = 'isotipo', size = 32, titulo, className = '', ...props }) => {
  // Con título es una imagen con significado; sin él, decoración que el lector
  // de pantalla debe ignorar, porque al lado casi siempre está el nombre en
  // texto real y repetirlo solo estorba.
  const etiquetas = titulo
    ? { role: 'img', 'aria-label': titulo }
    : { 'aria-hidden': 'true', focusable: 'false' }

  const clases = `ev-logo ev-logo--${variante} ${className}`.trim()

  if (variante === 'isotipo') {
    return (
      <Isotipo className={clases} style={{ height: size }} etiquetas={etiquetas} {...props} />
    )
  }

  const encaje = ENCAJE[variante === 'apilado' ? 'apilado' : 'horizontal']

  // El contenedor fija el tamaño de la palabra, y el hueco entre las dos
  // piezas se declara aquí en `em` de esa palabra: es la única forma de que el
  // encaje aguante igual a 24 px que a 64.
  return (
    <span
      className={clases}
      style={{ fontSize: size * encaje.palabra, gap: encaje.hueco }}
      {...etiquetas}
      {...props}
    >
      {variante !== 'texto' && (
        <Isotipo className="ev-logo__simbolo" style={{ height: size }} etiquetas={{}} />
      )}
      <Palabra encaje={encaje} />
    </span>
  )
}

export default Logo
