/**
 * La carcasa de la app: el menú lateral y los estilos del prototipo.
 *
 * `carcasa.css` es `prototipo/vista-app.css` verbatim (1.555 líneas, 84 clases
 * `va__`). Trae los tamaños y las posiciones del prototipo, que es lo que
 * distingue «tiene sus componentes» de «se ve como el prototipo».
 *
 * Se importa aquí una sola vez para que ningún componente tenga que acordarse.
 */
import './carcasa.css'

export { default as MenuLateral } from './MenuLateral'
export { default as BarraDeControles, VENTANAS } from './BarraDeControles'
export { default as Hoja, ASOMO } from './Hoja'
export { default as Ficha } from './Ficha'
