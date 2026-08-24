/**
 * Traduce los eventos de nuestra API a lo que espera `MapaEventos`.
 *
 * Existe para que `MapaEventos.jsx` quede **idéntico al del prototipo**. El port
 * son 924 líneas; si se tocaran para acomodar nuestros nombres de campo, el diff
 * contra el original dejaría de ser legible y cada mejora futura del prototipo
 * habría que reaplicarla a mano. Con un adaptador, la diferencia vive en un
 * archivo de treinta líneas que se lee de una vez.
 *
 * ------------------------------------------------------------------------
 * Lo que hay que traducir es menos de lo que parecía
 * ------------------------------------------------------------------------
 * Revisados los 924 renglones, `MapaEventos` consume exactamente: `id`, `name`,
 * `date`, `location`, `latitude`, `longitude`, `category_id` y `category.name`.
 * Nuestra API ya devuelve **todos menos el último**.
 *
 * `GET /api/events/` usa `EventResponseSimple` sin relaciones, así que trae
 * `category_id` pero no el objeto `category`. Y `category.name` sí se usa: es lo
 * que alimenta `iconoDeCategoria`.
 *
 * La solución no es pedirle al backend que incruste la categoría en cada evento
 * —serían 372 objetos repetidos ocho veces— sino unir por id en el cliente, que
 * ya tiene la lista de categorías cargada (`App.jsx` la pide en paralelo con los
 * eventos). Cero peticiones nuevas.
 *
 * ------------------------------------------------------------------------
 * El icono sale de la base, no de una tabla en el frontend
 * ------------------------------------------------------------------------
 * `mapa/categorias.js` trae del prototipo una tabla que indexa el icono por
 * nombre de categoría, con entradas «Cultura», «Teatro», «Fiesta» y «Aire libre»
 * que **no son nuestras categorías**. Con ella, «Arte y Cultura», «Familiar» y
 * «Negocios» caerían al icono genérico.
 *
 * Pero nuestras categorías ya traen su propio `icon` desde la base de datos
 * (`palette`, `trophy`, `music-note`…), puesto por el generador y consumido ya
 * por `MapComponent.jsx`. El dato manda sobre la tabla: se pasa el `icon` real
 * en el campo que el componente lee, y así una categoría nueva creada por
 * desarrollo aparece bien sin tocar el frontend.
 */

/**
 * Devuelve los eventos con su objeto `category`, uniendo por `category_id`.
 *
 * @param {Array} eventos     lo que devuelve `GET /api/events/`
 * @param {Array} categorias  lo que devuelve `GET /api/categories/`
 */
export function paraElMapa(eventos, categorias) {
  if (!Array.isArray(eventos)) return []

  const porId = new Map((categorias ?? []).map((c) => [c.id, c]))

  return eventos.map((e) => {
    const categoria = porId.get(e.category_id)
    return {
      ...e,
      category: categoria
        ? {
            id: categoria.id,
            // `MapaEventos` lee `category.name` y lo pasa a `iconoDeCategoria`.
            // Se le da el `icon` de la base, y `categorias.js` está ajustado para
            // aceptarlo: ver la nota de `iconoDeCategoria`.
            name: categoria.icon ?? categoria.name,
            // El nombre de verdad, para cuando haga falta enseñarlo.
            nombre: categoria.name,
          }
        : null,
    }
  })
}
