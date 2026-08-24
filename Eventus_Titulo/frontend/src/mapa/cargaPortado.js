/**
 * Punto de entrada diferido del port.
 *
 * Junta el CSS del sistema de diseño con el componente, para que **todo** el
 * port entre en la página en el mismo momento: al pulsar el interruptor, y no
 * antes. Si estos `import` de CSS vivieran en `App.jsx`, se cargarían siempre y
 * el aislamiento del interruptor sería una ilusión.
 *
 * El orden importa: los tokens primero, porque `ui.css` y `mapa.css` los usan.
 */
import '../styles/tokens.css'
import '../ui/ui.css'
import '../marca/marca.css'

export { default } from './MapaEventos'
