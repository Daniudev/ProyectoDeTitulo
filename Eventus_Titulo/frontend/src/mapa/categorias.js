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
 * Los iconos que vienen de la base de datos.
 *
 * Nuestras categorías traen su propio `icon` (`palette`, `trophy`,
 * `music-note`…), puesto por el generador y ya consumido por `MapComponent`. La
 * tabla de arriba es del prototipo y tiene «Cultura», «Teatro», «Fiesta» y
 * «Aire libre», que **no son nuestras ocho**: con ella, «Arte y Cultura»,
 * «Familiar» y «Negocios» caerían al icono genérico.
 *
 * La alternativa era duplicar los ocho iconos aquí, y entonces una categoría
 * nueva añadida por desarrollo aparecería sin icono hasta que alguien se
 * acordara de tocar este archivo. Con este registro, **el dato manda**: la app
 * llama a `registrarIconos` una vez con lo que devuelve
 * `GET /api/categories/` y la tabla queda al día sola.
 */
const DESDE_LA_BASE = new Map()

export function registrarIconos(categorias) {
  for (const c of categorias ?? []) {
    if (c?.name && c?.icon) DESDE_LA_BASE.set(c.name, c.icon)
  }
}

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
/*
 * Un nombre de icono de bootstrap-icons: minúsculas, dígitos y guiones. Un
 * nombre de categoría —«Arte y Cultura»— no lo cumple.
 *
 * Hace falta porque sin la comprobación, un nombre que no esté ni en la base ni
 * en la tabla se devolvía tal cual y acababa en `class="bi bi-Arte y Cultura"`:
 * un icono roto en vez de la reserva. Solo pasa antes de que
 * `registrarIconos` corra, o con una categoría que nadie ha registrado, y las
 * dos situaciones existen.
 */
const PARECE_ICONO = /^[a-z0-9-]+$/

export const iconoDeCategoria = (iconoOnombre) => {
  // Primero la base, que es la fuente de verdad; luego la tabla del prototipo,
  // que sigue sirviendo para sus nombres.
  const conocido = DESDE_LA_BASE.get(iconoOnombre) ?? ICONOS[iconoOnombre]
  if (conocido) return conocido
  // Si ya venía un icono, se usa. Si venía un nombre sin registrar, reserva.
  if (typeof iconoOnombre === 'string' && PARECE_ICONO.test(iconoOnombre)) {
    return iconoOnombre
  }
  return 'calendar-event'
}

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
