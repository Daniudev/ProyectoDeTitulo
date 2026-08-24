/**
 * Qué ofrecerle a alguien, y por qué.
 *
 * Es la superficie que Daniel pidió como «un pop-up al abrir la aplicación
 * mostrando los eventos publicitados… que sean recomendados a posibles usuarios,
 * eso sería un match por gustos». La idea de negocio se mantiene entera; lo que
 * cambia es la forma, y por dos razones concretas:
 *
 *  1. **`mapa-primero.md` dice que la ficha «no es un modal: es una tarjeta
 *     flotante que no bloquea».** Un intersticial que tapa el mapa al abrir es
 *     exactamente lo contrario del producto, y además es el patrón más odiado de
 *     la web.
 *  2. **Sin cuenta no hay gustos.** Un invitado —que en Eventus solo ve el mapa,
 *     ni siquiera el buscador— recibiría una tarjeta de puros anuncios como
 *     primera y única pantalla. Eso no es un recomendador: es un cartel.
 *
 * Así que aquí lo pagado **se mezcla con coincidencias orgánicas y va rotulado**.
 * Con contenido real dentro, la superficie es el recomendador —una de las cuatro
 * piezas de IA que se esperan— con inventario publicitario; sin él, sería
 * publicidad disfrazada de recomendación. La diferencia se nota en una sola cosa
 * medible: si se quitaran todos los eventos pagados, ¿seguiría habiendo algo útil
 * que enseñar? Aquí sí.
 *
 * ------------------------------------------------------------------------
 * La regla que hace honesto el inventario pagado
 * ------------------------------------------------------------------------
 * **El dinero ordena entre los que coinciden; no mete a los que no.** Un evento
 * promocionado que no cumple el interés ni la cercanía no entra: pierde el hueco
 * y el hueco se queda orgánico. Sin esa regla, «reservado» significaría «pagando
 * sales aunque no tenga nada que ver contigo», y ahí la recomendación deja de
 * valer para quien la lee — que es quien la sostiene.
 */

import { distanciaKm } from './geo'
import { yaPaso } from './formato'

/** Por qué se te ofrece algo. Se escribe en la tarjeta, no se deja adivinar. */
const PORQUES = {
  interes: (nombre) => `${nombre} está entre tus intereses`,
  cerca: (comuna) => `Cerca de ${comuna}`,
  sigues: (quien) => `Sigues a ${quien}`,
  interesYCerca: (nombre, comuna) => `${nombre}, cerca de ${comuna}`,
}

/**
 * ¿Este evento le pega a esta persona? Devuelve el porqué o `null`.
 *
 * Se exige **al menos una** de las dos condiciones, y se dice cuál. Exigir las
 * dos dejaría la tarjeta vacía la mayoría de las veces; no exigir ninguna la
 * convertiría en «lo que hay», que no es una recomendación.
 */
export function coincide(evento, usuario) {
  if (!evento || !usuario) return null
  const porInteres = usuario.intereses?.includes(evento.category_id)
  const centro = usuario.zona?.centro
  const radio = usuario.zona?.radioKm ?? Infinity
  const porCerca = centro ? distanciaKm(evento, centro) <= radio : false
  const porSeguir = usuario.sigo?.organizadores?.includes(evento.organizer_id)

  if (porInteres && porCerca) {
    return PORQUES.interesYCerca(evento.category?.name ?? 'Esto', usuario.zona.comuna)
  }
  if (porInteres) return PORQUES.interes(evento.category?.name ?? 'Esto')
  if (porSeguir && evento.organizer?.name) return PORQUES.sigues(evento.organizer.name)
  if (porCerca) return PORQUES.cerca(usuario.zona.comuna)
  return null
}

/**
 * Lo que se le ofrece a alguien al abrir: `[{ evento, porQue, pagado }]`.
 *
 * ------------------------------------------------------------------------
 * **Solo eventos pagados.** Decisión de Daniel, y conviene entenderla entera
 * ------------------------------------------------------------------------
 * Esta superficie es el inventario publicitario de la apertura: aquí solo entran
 * eventos por los que su organizador pagó. Se probó mezclándolos con
 * coincidencias orgánicas —para que la tarjeta siguiera siendo un recomendador
 * con anuncios dentro y no un anuncio— y él lo descartó: la tarjeta del principio
 * es la publicidad, y punto.
 *
 * Lo que eso cuesta, dicho sin rodeos: **la tarjeta es un anuncio.** Ya no pasa
 * la prueba de «si se quitara todo lo pagado, ¿quedaría algo útil?». Así que lo
 * que la mantiene aceptable es todo lo demás, y por eso ninguna de estas tres
 * cosas se puede tocar sin volver a hablarlo:
 *
 *  1. **No bloquea y se descarta.** Es una tarjeta flotante sobre el mapa, sin
 *     velo, con su ✕, y aparece una vez por sesión.
 *  2. **Exige coincidir.** Un evento pagado que no encaja con los intereses ni la
 *     zona de quien mira **no entra**, aunque no haya nada más. El dinero ordena
 *     entre los que coinciden; no mete a los que no.
 *  3. **Si nada pagado coincide, no hay tarjeta.** No se rellena con orgánicos
 *     para que salga algo: una superficie de anuncios vacía es no tener anuncios,
 *     no una excusa para inventar contenido.
 *
 * Y sin cuenta no aparece nunca: un invitado no tiene gustos con los que
 * coincidir, así que lo único que se le podría enseñar es publicidad a ciegas —y
 * ésa no puede ser la primera pantalla de Eventus—.
 */
export function paraTi({
  eventos = [],
  usuario,
  promocionados = [],
  /*
   * Lo que el organizador escribió y eligió para su anuncio, por id de evento:
   * `{ [id]: { gancho, imagen } }`.
   *
   * El gancho es suyo porque el anuncio es suyo: la descripción del evento está
   * escrita para que alguien decida si va, y un anuncio está escrito para que
   * alguien se detenga. Son dos textos distintos y obligar a que sean el mismo
   * hacía que el anuncio sonara a ficha técnica.
   *
   * Lo que **no** elige es el rótulo «Promocionado», que va siempre y en el mismo
   * sitio. Ahí acaba lo que se compra.
   */
  anuncios = {},
  cuantos = 3,
  ahora = new Date(),
}) {
  return (
    eventos
      // Solo pagados, y se filtra antes que nada: es la definición de esta
      // superficie, no un orden de preferencia.
      .filter((e) => promocionados.includes(e.id) && !yaPaso(e, ahora))
      .map((e) => {
        const anuncio = anuncios[e.id]
        return {
          evento: e,
          porQue: coincide(e, usuario),
          pagado: true,
          // Solo si lo escribió: un gancho vacío no debe tapar la descripción.
          gancho: anuncio?.gancho?.trim() ? anuncio.gancho.trim() : null,
          imagen: anuncio?.imagen ?? null,
        }
      })
      // Sin coincidencia no entra. Es el punto 2 de la cabecera y es lo que
      // separa «publicidad dirigida» de «publicidad a ciegas».
      .filter((x) => x.porQue)
      /*
       * Lo que ocurre antes va primero. Es la señal más útil que hay sin modelo
       * —algo de mañana vale más que algo del mes que viene— y además evita la
       * pregunta incómoda de a quién se le da el primer sitio: lo decide el
       * calendario, no quién pagó más.
       */
      .sort((a, b) => new Date(a.evento.starts_at) - new Date(b.evento.starts_at))
      .slice(0, cuantos)
  )
}

/**
 * Cómo se reparten los eventos pagados por la lista.
 *
 * Dos colocaciones a la vez, que es lo que pidió Daniel:
 *
 *  1. **Los primeros huecos**, reservados arriba.
 *  2. **Salpicados**, uno cada `cada` orgánicos, al estilo de las aplicaciones
 *     que intercalan publicidad en un hilo infinito.
 *
 * ------------------------------------------------------------------------
 * Cada evento pagado aparece **una sola vez**, y esto importa
 * ------------------------------------------------------------------------
 * La referencia era «1 cada 10» sin más, y ahí hay una diferencia grande entre
 * Eventus y una aplicación de vídeos: aquélla tiene miles de anunciantes, así
 * que uno cada diez son siempre anuncios distintos. Eventus tiene tantos eventos
 * pagados como organizadores que hayan pagado — hoy, uno o dos.
 *
 * Repitiendo, una lista de cincuenta eventos enseñaría **la misma tarjeta cinco
 * veces**, y eso no se lee como publicidad: se lee como que la lista está rota.
 * Peor aún, con la tarjeta invertida y su medalla, cinco veces la misma llamada
 * de atención cansa a la primera pasada.
 *
 * Así que el reparto reparte lo que hay y se detiene cuando se acaba. Con un
 * evento pagado se ve arriba y ya; con ocho, tres arriba y cinco salpicados. El
 * mecanismo es el mismo y el resultado es honesto en los dos extremos.
 *
 * ------------------------------------------------------------------------
 * Y siguen exigiendo coincidir
 * ------------------------------------------------------------------------
 * `visibles` llega ya filtrado por la categoría y la ventana del mapa, así que un
 * evento pagado que no cumple lo que se está pidiendo no está aquí y no ocupa
 * nada. El dinero ordena entre los que coinciden; no mete a los que no.
 */
export function repartirPromocionados({
  visibles = [],
  promocionados = [],
  /* Cuántos se reservan arriba. Tres y no cinco: en celular caben unas cuatro
     tarjetas por pantalla, así que con cinco la primera pantalla entera sería
     publicidad y habría que desplazarse para ver el primer evento orgánico. */
  huecos = 3,
  /* Cada cuántos orgánicos se cuela uno más. */
  cada = 10,
}) {
  const pagados = visibles.filter((e) => promocionados.includes(e.id))
  if (pagados.length === 0) {
    return visibles.map((e) => ({ evento: e, pagado: false }))
  }

  const organicos = visibles.filter((e) => !promocionados.includes(e.id))
  const arriba = pagados.slice(0, huecos)
  // Los que no cupieron arriba son los que se salpican. Si no sobra ninguno, no
  // se salpica nada: no hay con qué, y repetir sería el fallo de arriba.
  const porColocar = pagados.slice(huecos)

  /*
   * Cuántos caben salpicados: uno por cada `cada` orgánicos, y **ni uno más**.
   *
   * Medido: con nueve pagados y veinticinco orgánicos solo hay dos puntos de
   * inserción, así que los cuatro sobrantes acababan amontonados al final de la
   * lista. Cuatro tarjetas invertidas seguidas, cada una con su medalla, no son
   * publicidad repartida: son un bloque de anuncios al pie.
   *
   * El sobrante **no se pierde ni se apila: aparece sin destacar**, en su sitio
   * de la lista como cualquier otro evento. Nadie deja de ver su evento, la
   * lista no pasa de un pagado cada diez, y lo único que ese organizador no
   * consigue es un hueco destacado **en esta vista filtrada** — en otra
   * categoría o otro día lo tendrá.
   */
  const puedenSalpicarse = Math.floor(organicos.length / cada)
  const salpicados = porColocar.slice(0, puedenSalpicarse)
  const sinDestacar = new Set(porColocar.slice(puedenSalpicarse).map((e) => e.id))

  const salida = arriba.map((e) => ({ evento: e, pagado: true }))
  organicos.forEach((e, i) => {
    salida.push({ evento: e, pagado: false })
    // Después de cada `cada` orgánicos, uno pagado, mientras queden.
    if ((i + 1) % cada === 0 && salpicados.length > 0) {
      salida.push({ evento: salpicados.shift(), pagado: true })
    }
  })
  // Los que no consiguieron hueco destacado entran como orgánicos, detrás. Es lo
  // que hace que la cuenta de la cabecera —«N eventos cerca»— siga cuadrando.
  sinDestacar.forEach((id) => {
    const e = pagados.find((x) => x.id === id)
    if (e) salida.push({ evento: e, pagado: false })
  })
  return salida
}

/**
 * El hueco de «no hay nada cerca».
 *
 * **Es el mejor inventario publicitario que tiene Eventus, y también el más
 * sano.** Cuando un filtro deja la lista vacía, decir «no hay Música cerca esta
 * semana; sí hay esto a 6 km» es útil justo en el momento en que la persona
 * quiere exactamente eso. Vender atención que el usuario ya está buscando es la
 * única forma de publicidad que no le quita nada a nadie: no desplaza contenido,
 * porque no había contenido que desplazar.
 *
 * Se busca **fuera** de lo que se estaba mirando y se dice a cuántos kilómetros
 * está, porque la distancia es justamente lo que hace que la oferta sea honesta:
 * quien la lee tiene que poder decidir si le vale la pena moverse.
 */
export function siNoHayNadaCerca({
  eventos = [],
  usuario,
  categoria = null,
  promocionados = [],
  ahora = new Date(),
}) {
  const centro = usuario?.zona?.centro
  if (!centro) return null
  const fuera = eventos
    .filter((e) => !yaPaso(e, ahora))
    .filter((e) => !categoria || e.category?.name === categoria)
    .map((e) => ({ evento: e, km: distanciaKm(e, centro), pagado: promocionados.includes(e.id) }))
    .filter((x) => Number.isFinite(x.km))
    .sort((a, b) => (b.pagado ? 1 : 0) - (a.pagado ? 1 : 0) || a.km - b.km)
  const elegido = fuera[0]
  if (!elegido) return null
  return {
    ...elegido,
    // Redondeado a un decimal y con su unidad: «6,2 km» se puede evaluar, «6200»
    // hay que traducirlo mentalmente.
    distancia: `${elegido.km.toLocaleString('es-CL', { maximumFractionDigits: 1 })} km`,
  }
}
