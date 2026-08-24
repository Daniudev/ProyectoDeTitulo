/**
 * Punto de entrada diferido del mapa portado.
 *
 * Mantiene el componente fuera del bundle principal: `MapaEventos` y sus 741
 * líneas de `mapa.css` entran en la página al pulsar el interruptor, no antes.
 *
 * El CSS del sistema de diseño **ya no viaja aquí**. Vivía en este archivo
 * mientras el port estaba en evaluación, para que no pudiera afectar a las
 * pantallas existentes; desde que el punto de control salió en positivo (24 ago)
 * los tokens son globales y se cargan en `App.jsx`.
 */
export { default } from './MapaEventos'
