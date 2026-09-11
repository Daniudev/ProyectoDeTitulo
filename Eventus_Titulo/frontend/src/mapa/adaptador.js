import { API_BASE } from '../config'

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
 *     que para ellas **nuestro `date` funciona tal cual**. Pero no todo el código
 *     portado es tan amable: `recomendar.js` y `Resenas.jsx` leen `starts_at` a
 *     secas, así que el alias se pone abajo. Ver su nota.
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
/**
 * Una marca de tiempo del backend, leída como lo que es: UTC.
 *
 * ------------------------------------------------------------------------
 * El fallo que arregla, que estaba a la vista y no se veía
 * ------------------------------------------------------------------------
 * Las columnas son `DateTime(timezone=True)`, pero SQLite no guarda zona: lo
 * que sale por la API es `"2026-08-24T06:06:21"`, un valor UTC **sin sufijo**.
 *
 * Y ahí está el problema, porque JavaScript no trata igual las dos formas. Un
 * `date-time` de ISO 8601 sin desplazamiento se interpreta como **hora local**
 * —así lo manda la especificación—, mientras que uno con `Z` es UTC. En Chile,
 * UTC−4, eso corre todas las fechas cuatro horas:
 *
 *   - un evento sembrado en la franja de las 20:00 locales se guarda como 00:00
 *     UTC del día siguiente, y la tarjeta lo anunciaba a las 00:00
 *   - un comentario escrito hace un rato salía como «en 3 horas», en futuro
 *   - `yaPaso()` y `haEmpezado()` movían su frontera cuatro horas, así que había
 *     una franja en la que un evento terminado seguía ofreciendo «Voy a ir»
 *
 * Nada de esto lanza un error: es una app que dice horas equivocadas con toda
 * confianza, que es la clase de fallo que sobrevive a una demo.
 *
 * ------------------------------------------------------------------------
 * Por qué se arregla aquí
 * ------------------------------------------------------------------------
 * Podría arreglarse en `formato.js`, que es quien llama a `new Date()`. Pero ese
 * archivo está portado verbatim del prototipo y su `aFecha` es correcto: el
 * defecto no es suyo, es del dato que le llega. Este módulo es la capa de
 * traducción entre nuestra API y los componentes portados, y una marca de tiempo
 * sin zona es exactamente el tipo de cosa que le toca traducir.
 *
 * La otra opción es que el backend emita el sufijo. Es la mejor de las dos y hay
 * que hacerla —el arreglo de verdad está en el origen—, pero mientras tanto esto
 * es idempotente: un valor que ya venga con `Z` o con `+00:00` sale igual.
 */
/*
 * De dónde salen los archivos que sirve la API.
 *
 * `API_BASE` es `http://127.0.0.1:8000/api`, así que el origen es eso sin `/api`.
 */
const ORIGEN_API = API_BASE.replace(/\/api\/?$/, '')

/**
 * Una imagen del backend, con su origen puesto.
 *
 * ------------------------------------------------------------------------
 * El fallo que evita, que no habría dado ningún error tampoco
 * ------------------------------------------------------------------------
 * Las imágenes que sube la gente se guardan con una ruta **relativa**:
 * `/uploads/eventos/xxx.png`. Y es lo correcto guardarlas así — el host cambia
 * entre desarrollo, Docker y producción, y una URL absoluta en la base se queda
 * apuntando al host de cuando se subió.
 *
 * Pero el frontend vive en el 5173 y la API en el 8000. Un `<img
 * src="/uploads/…">` pide esa ruta **al 5173**, donde no existe: 404, y `<img>`
 * dispara su `onError`, que en `TarjetaEvento` sustituye la imagen por el marcador
 * de posición. O sea que la imagen que alguien acaba de subir aparecería como si
 * no la hubiera subido, sin un solo mensaje en ninguna parte.
 *
 * Se les pone el origen aquí porque este módulo es la capa de traducción entre
 * nuestra API y los componentes portados, igual que con las fechas sin zona.
 *
 * Solo a las rutas que empiezan por `/`: una `image_url` que ya sea absoluta
 * —como las de los eventos que se sembraran con una URL externa— sale igual.
 */
export const conOrigen = (url) =>
  typeof url === 'string' && url.startsWith('/') ? `${ORIGEN_API}${url}` : url

export const enUtc = (valor) => {
  if (typeof valor !== 'string' || !valor) return valor
  // ¿Ya trae zona? `Z` al final, o un ±hh:mm después de la hora.
  if (/(?:Z|[+-]\d{2}:?\d{2})$/.test(valor)) return valor
  // Sin `T` no es un date-time, y una fecha suelta ya se lee como UTC.
  if (!valor.includes('T') && !valor.includes(' ')) return valor
  return `${valor.replace(' ', 'T')}Z`
}

function conFormaDelPrototipo(evento, categoria) {
  const organizador = evento.organizer
  return {
    ...evento,
    // Las fechas, con su zona puesta. Ver la nota de `enUtc`: sin esto la
    // tarjeta anuncia la hora equivocada sin dar ni un error.
    date: enUtc(evento.date),
    /*
     * `starts_at`, que es como se llama en el prototipo. Nuestro modelo tiene
     * `date` y nada más.
     *
     * Aquí decía que no hacía falta traducirlo «porque `cuando()` y `desglose()`
     * ya leen `starts_at ?? date`». Y era verdad de esas dos funciones, pero
     * **no de todo el código portado**, y eso lo comprobé mal:
     *
     *   - `recomendar.js` ordena las sugerencias con `new Date(a.evento.starts_at)`
     *     directamente. Sin el campo, la comparación es `NaN` y el orden no se
     *     aplica: la regla de «lo que ocurre antes va primero» —que existe para
     *     que el primer sitio lo decida el calendario y no quién pagó más—
     *     simplemente no ocurría.
     *   - `Resenas.jsx` escribe «Podrás reseñarlo cuando empiece, {haceCuanto(
     *     evento.starts_at)}», y sin el campo la frase se queda cortada.
     *
     * Ninguno de los dos da un error. Es la misma clase de fallo que las fechas
     * sin zona: código portado escrito a la defensiva que no rompe, solo hace
     * algo distinto de lo que dice hacer.
     *
     * Así que se pone el alias, que arregla los dos y cualquier otro sitio que lo
     * lea. `ends_at` sigue sin existir y eso está bien: `formato.js` trata su
     * ausencia como «no se ha declarado hora de término» y enseña solo la de
     * inicio, que es la verdad.
     */
    starts_at: enUtc(evento.starts_at ?? evento.date),
    created_at: enUtc(evento.created_at),
    updated_at: enUtc(evento.updated_at),
    // El prototipo espera una lista porque su tarjeta usa un carrusel. Nuestro
    // modelo tiene una sola imagen, y `Carrusel` con una no dibuja controles,
    // así que el mismo camino sirve para las dos formas.
    /*
     * Las imágenes que espera el carrusel.
     *
     * `imagenes` es la tabla nueva —hasta cinco, ordenadas— e `image_url` es la
     * portada, que se queda porque es lo que leen los eventos sembrados. Se
     * prefiere la lista cuando existe y se cae a la portada cuando no: así los
     * eventos de antes siguen funcionando y los nuevos usan las cinco.
     */
    images: evento.imagenes?.length
      ? evento.imagenes.map((i) => conOrigen(i.url))
      : evento.image_url
        ? [conOrigen(evento.image_url)]
        : [],
    image_url: conOrigen(evento.image_url),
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
      hace: haceCuanto ? haceCuanto(enUtc(c.created_at)) : '',
      /*
       * A qué evento pertenece, y solo cuando el origen lo trae.
       *
       * Los comentarios de una ficha vienen de `/comments/event/{id}` y no lo
       * llevan: el evento es la pantalla entera, repetir su nombre bajo cada
       * línea sería ruido. Los del perfil vienen de `/comments/my/comments`, que
       * sí manda `event_name`, y ahí es al revés — una pregunta suelta sin saber
       * de qué evento es no se entiende.
       *
       * Queda `undefined` en el primer caso, y quien lo pinta lo omite. Un mismo
       * adaptador para las dos procedencias, porque son el mismo dato.
       */
      evento: c.event_name,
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

/**
 * Las reseñas, de la forma del backend a la del prototipo.
 *
 * ------------------------------------------------------------------------
 * Las dos cifras se conservan como dos, y eso es todo el punto
 * ------------------------------------------------------------------------
 * Nuestro `ResumenDeNotas` trae `nota`/`total` y `nota_asistentes`/
 * `total_asistentes`. El prototipo las llama `nota.todas` y `nota.verificadas`.
 * Son los mismos dos números con otro nombre, y llegaron ahí por separado: el
 * modelo lo razonó desde «un 4,5 hecho de gente que fue dice algo muy distinto a
 * un 4,5 de gente que solo miró la ficha», y el prototipo desde «lo único que
 * separa la opinión de alguien que estuvo de la de alguien que pasaba por ahí».
 *
 * Aplanarlas a una media aquí sería tirar por el desagüe la decisión que las dos
 * mitades del proyecto tomaron por su cuenta, así que la traducción es nombre
 * por nombre y nada más.
 *
 * Mientras no exista control de acceso en puerta, `total_asistentes` es 0 y
 * `nota_asistentes` nula. La pantalla lo dice como «ninguna verificada todavía»,
 * que es la respuesta honesta — y no como un cero, que se leería como que a
 * quienes fueron les pareció malísimo.
 */
export function resenasParaElPrototipo(datos) {
  const r = datos?.resumen ?? {}
  return {
    nota: {
      todas: { nota: r.nota ?? null, cuantas: r.total ?? 0 },
      verificadas: { nota: r.nota_asistentes ?? null, cuantas: r.total_asistentes ?? 0 },
    },
    resenas: (datos?.resenas ?? []).map((x) => {
      const u = x.user ?? {}
      return {
        id: x.id,
        user_id: x.user_id,
        nota: x.rating,
        texto: x.texto ?? '',
        // `fecha` y no `hace`: el componente llama a `haceCuanto` él mismo, a
        // diferencia de `Comentarios`, que la recibe ya escrita.
        fecha: enUtc(x.created_at),
        // Se deriva de la asistencia y no lo declara quien escribe: es lo único
        // que separa a quien estuvo de quien pasaba por ahí, así que no puede
        // ser una casilla del formulario.
        asistio: Boolean(x.attended),
        autor:
          u.full_name ||
          `${u.first_name ?? ''} ${u.last_name ?? ''}`.trim() ||
          u.username ||
          'Usuario',
      }
    }),
  }
}
