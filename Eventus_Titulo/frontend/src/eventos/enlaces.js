/**
 * Los enlaces de un evento: el suyo dentro de Eventus y los de salida.
 *
 * Módulo propio y no líneas sueltas dentro de los componentes, por dos razones.
 * La primera es de hoy: exportar una función desde un archivo de componente
 * rompe el refresco en caliente de Vite, igual que `formato.js` y `ventanas.js`
 * viven aparte. La segunda es de mañana: reestructurar en páginas completas con
 * react-router está acordado y sin hacer, y este es el archivo que hay que tocar
 * cuando entre —conviene que siga habiendo un solo sitio donde se arma una URL.
 */

/**
 * La dirección del evento dentro de Eventus, la que se comparte.
 *
 * Ojo: **todavía no resuelve**, porque el router no existe. Se escribe con su
 * forma definitiva a propósito, para no tener que salir a buscar enlaces
 * improvisados después.
 */
export const enlaceDelEvento = (evento) => `${window.location.origin}/evento/${evento.id}`

/**
 * Si se puede llevar a alguien hasta allí.
 *
 * Mismo criterio que usa el mapa para decidir si un evento se puede pintar
 * (`MapaEventos.jsx`): unas coordenadas ausentes o corruptas no son un cero, son
 * un «no lo sabemos», y mandar a alguien a la isla nula del golfo de Guinea es
 * peor que no ofrecer el botón.
 */
export const tieneCoordenadas = (evento) =>
  Number.isFinite(Number(evento?.latitude)) && Number.isFinite(Number(evento?.longitude))

const coords = (evento) => `${Number(evento.latitude)},${Number(evento.longitude)}`

/**
 * Navegación hasta el evento.
 *
 * Las dos son URLs universales: en un celular con la app instalada las abre
 * ella, y en un escritorio abren su web. No hace falta detectar el sistema ni
 * mantener esquemas propios (`comgooglemaps://`, `waze://`), que además fallan
 * en silencio cuando la app no está.
 *
 * Se manda coordenada y no el nombre del sitio a propósito: «Estadio Nacional»
 * lo resuelve cualquier buscador, pero «Parque O'Higgins, Santiago» tiene varias
 * entradas y el punto exacto del evento es el que tenemos.
 */
export const enlaceDeGoogleMaps = (evento) =>
  `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(coords(evento))}`

export const enlaceDeWaze = (evento) =>
  `https://waze.com/ul?ll=${encodeURIComponent(coords(evento))}&navigate=yes`
