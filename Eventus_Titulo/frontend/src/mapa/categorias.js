/**
 * Presentación de las categorías de evento: icono y color.
 *
 * Vive en su propio módulo porque lo consumen el mapa, las tarjetas y los
 * badges. Manteniéndolo fuera del archivo del componente, Fast Refresh sigue
 * funcionando en MapaEventos.jsx.
 */

/** Icono de Bootstrap por nombre de categoría. */
const ICONOS = {
  'Música': 'music-note-beamed',
  'Deporte': 'trophy',
  'Deportes': 'trophy',
  'Cultura': 'palette',
  'Gastronomía': 'egg-fried',
  'Tecnología': 'cpu',
  'Educación': 'mortarboard',
  'Fiesta': 'balloon',
  'Teatro': 'mask',
  'Aire libre': 'tree',
}

/**
 * Las categorías salen de la base de datos, así que siempre puede aparecer una
 * que no esté en la tabla: la reserva evita un marcador sin icono.
 */
/*
 * Cambio del port (24 ago 2026), y el único de este archivo.
 *
 * En el prototipo esta función recibía el nombre de la categoría y lo buscaba en
 * la tabla de arriba. Aquí recibe el `icon` que la categoría **ya trae de la base
 * de datos** (`palette`, `trophy`, `music-note`…), puesto por el generador y
 * consumido ya por `MapComponent.jsx`.
 *
 * El motivo es concreto: la tabla del prototipo tiene «Cultura», «Teatro»,
 * «Fiesta» y «Aire libre», que no son nuestras ocho categorías. Con ella, «Arte y
 * Cultura», «Familiar» y «Negocios» caerían al icono genérico. Y duplicar el
 * icono en una tabla del frontend cuando el dato está en la base significa que
 * una categoría nueva añadida por desarrollo aparecería sin icono hasta que
 * alguien se acordara de tocar este archivo.
 *
 * Los dos caminos siguen funcionando: si llega un nombre que está en la tabla, se
 * traduce; si llega un icono, se usa tal cual; y si no llega nada, la reserva
 * evita un marcador sin icono.
 */
export const iconoDeCategoria = (iconoOnombre) =>
  ICONOS[iconoOnombre] ?? iconoOnombre ?? 'calendar-event'

/**
 * Color de la serie cualitativa de tokens (--ev-cat-1 … --ev-cat-8).
 *
 * Se indexa por id en vez de por nombre para que una categoría conserve su
 * color aunque la renombren. Con más de ocho categorías los colores se
 * repiten, que es preferible a generarlos al azar y perder el contraste
 * verificado de la serie.
 */
export const colorDeCategoria = (id) =>
  id ? `var(--ev-cat-${(Number(id) % 8) + 1})` : 'var(--ev-brand)'
