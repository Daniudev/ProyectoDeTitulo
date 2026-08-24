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
 * Un evento de nuestra API con la forma que esperan los componentes portados.
 *
 * ------------------------------------------------------------------------
 * Lo que hay que traducir, y lo que resultó no hacer falta
 * ------------------------------------------------------------------------
 * Al leer `TarjetaEvento.jsx` y `formato.js` salió que encajan mejor de lo
 * esperado, y conviene dejarlo escrito para no volver a investigarlo:
 *
 *   - `cuando()` y `desglose()` ya leen `evento?.starts_at ?? evento?.date`, así
 *     que **nuestro `date` funciona tal cual**.
 *   - `ends_at` no existe en nuestro modelo, y `formato.js` lo trata bien: sin
 *     hora de término enseña solo la de inicio. No hace falta inventarla.
 *   - `entrada()` sin precios devuelve «Valor no declarado» en vez de romperse.
 *     Es el criterio de transparencia de su propio docstring, así que la falta
 *     de precios en nuestro modelo **no bloquea nada**.
 *   - Los seguidores del organizador se omiten solos cuando no hay dato («con
 *     cero no se escribe», dice su docstring), así que la falta de ese backend
 *     tampoco rompe la tarjeta.
 *
 * Lo que sí hay que traducir son dos cosas: `images` y el objeto `organizer`.
 */
function conFormaDelPrototipo(evento, categoria) {
  const organizador = evento.organizer
  return {
    ...evento,
    // El prototipo espera una lista porque su tarjeta usa un carrusel. Nuestro
    // modelo tiene una sola imagen, y `Carrusel` con una no dibuja controles,
    // así que el mismo camino sirve para las dos formas.
    images: evento.image_url ? [evento.image_url] : [],
    category: categoria
      ? {
          id: categoria.id,
          /*
           * `name` es el NOMBRE, no el icono.
           *
           * Estuve a punto de meter aquí el `icon` para que `iconoDeCategoria`
           * lo resolviera, y habría sido un error visible: `TarjetaEvento` usa
           * `category.name` como **texto** del distintivo, así que en la tarjeta
           * habría aparecido «music-note» en vez de «Música».
           *
           * El icono se resuelve por otro camino: `registrarIconos` alimenta la
           * tabla de `mapa/categorias.js` con lo que devuelve la API, así que
           * `iconoDeCategoria('Música')` encuentra `music-note` sin que el
           * nombre deje de ser el nombre.
           */
          name: categoria.name,
          icon: categoria.icon ?? null,
        }
      : null,
    organizer: organizador
      ? {
          id: organizador.id,
          // `name` es el de la organización si la hay, y el de la persona si no:
          // un colectivo publica como colectivo, y alguien que organiza una vez
          // publica con su nombre.
          name:
            organizador.organization_name ||
            organizador.full_name ||
            `${organizador.first_name ?? ''} ${organizador.last_name ?? ''}`.trim() ||
            organizador.username,
          // Nuestra acreditación **es** su verificación. El mapeo es directo y
          // vale la pena nombrarlo: el sello que el prototipo enseña al lado del
          // nombre es exactamente el `documents_verified` que un administrador
          // concede en `POST /api/users/{id}/acreditar`.
          verificado: Boolean(organizador.verificado),
          tipo: organizador.organization_type ?? null,
          descripcion: organizador.organization_description ?? null,
          sitio: organizador.organization_website ?? null,
          // `seguidores` se deja fuera a propósito: no hay backend de
          // seguidores, y la tarjeta omite la cifra cuando no llega. Poner un 0
          // haría que todo organizador nuevo apareciera con «0 seguidores»
          // debajo del nombre, que es lo que su docstring dice que hunde a quien
          // acaba de llegar.
        }
      : null,
  }
}

/**
 * Devuelve los eventos con la forma que esperan los componentes portados.
 *
 * @param {Array} eventos     lo que devuelve `GET /api/events/`
 * @param {Array} categorias  lo que devuelve `GET /api/categories/`
 */
export function paraElMapa(eventos, categorias) {
  if (!Array.isArray(eventos)) return []

  const porId = new Map((categorias ?? []).map((c) => [c.id, c]))

  return eventos.map((e) => conFormaDelPrototipo(e, porId.get(e.category_id)))
}

/** Un solo evento, para la ficha ampliada. */
export function unoParaElPrototipo(evento, categorias) {
  if (!evento) return null
  const porId = new Map((categorias ?? []).map((c) => [c.id, c]))
  return conFormaDelPrototipo(evento, evento.category ?? porId.get(evento.category_id))
}


/**
 * Los comentarios de nuestra API con la forma que espera `Comentarios`.
 *
 * El prototipo espera `{ id, autor: { nombre, iniciales }, hace, texto }` y
 * nuestra API devuelve `{ id, content, created_at, user }`. Son los mismos datos
 * con otros nombres, salvo dos que se calculan aquí:
 *
 * - `iniciales` para el avatar. No es un campo del backend porque no tiene por
 *   qué serlo: se derivan del nombre y guardarlas sería duplicar un dato que
 *   quedaría viejo si alguien se cambia el nombre.
 * - `hace` es el «hace 2 horas», que sale de `haceCuanto` en `eventos/formato.js`.
 *   Se pasa la función por parámetro para no importar `eventos/` desde aquí, que
 *   dejaría este archivo dependiendo del árbol de pantallas.
 *
 * `respuestaDelOrganizador` no se rellena: no hay sistema de respuestas en el
 * backend, así que el aviso de «el organizador respondió» no se pinta nunca. El
 * componente lo trata como ausente y no como falso, que es lo correcto — no es
 * que no haya respondido, es que todavía no se puede responder.
 */
export function comentariosParaElPrototipo(comentarios, haceCuanto) {
  return (comentarios ?? []).map((c) => {
    const u = c.user ?? {}
    const nombre =
      u.full_name ||
      `${u.first_name ?? ''} ${u.last_name ?? ''}`.trim() ||
      u.username ||
      'Usuario'
    return {
      id: c.id,
      texto: c.content,
      hace: haceCuanto ? haceCuanto(c.created_at) : '',
      // Se guarda el id para poder saber si es el comentario de quien mira.
      user_id: c.user_id,
      autor: {
        id: u.id,
        nombre,
        // Las dos primeras palabras de más de dos letras, igual que hace
        // `TarjetaEvento` con el organizador. Si no sale nada —un usuario de una
        // sola letra— se usa la primera del nombre, para no dejar el avatar en
        // blanco.
        iniciales:
          nombre
            .split(' ')
            .filter((w) => w.length > 2)
            .slice(0, 2)
            .map((w) => w[0])
            .join('')
            .toUpperCase() || nombre.slice(0, 1).toUpperCase(),
      },
    }
  })
}
