/**
 * Cómo se dicen las fechas, las horas y el aforo de un evento.
 *
 * Vive fuera de `src/prototipo/` a propósito: la galería se borrará, pero la
 * app real necesita exactamente estas mismas reglas y no conviene reescribirlas
 * al llevar el diseño a las páginas.
 *
 * La regla de fondo es que un evento puede tener menos información de la que
 * nos gustaría, y la interfaz tiene que decirlo en vez de inventarla o dejar un
 * hueco. Un evento sin hora de término no es un error; un aforo vacío significa
 * «sin límite», no «cero».
 */

const LOCALE = 'es-CL'

const dl = (opciones) => new Intl.DateTimeFormat(LOCALE, opciones)

const soloFecha = dl({ weekday: 'short', day: 'numeric', month: 'long' })
const fechaCorta = dl({ day: 'numeric', month: 'short' })
const soloHora = dl({ hour: '2-digit', minute: '2-digit' })
const fechaLarga = dl({ weekday: 'long', day: 'numeric', month: 'long' })

/*
 * Las mismas, con año. Se usan **solo cuando el año no es el corriente**.
 *
 * Hacía falta desde que existe el histórico de doce meses: la edición del año
 * pasado de un festival salía como «12 ago» y se leía exactamente igual que algo
 * de la semana que viene. Poner el año siempre habría sido peor —el noventa y
 * cinco por ciento de lo que se enseña en el mapa es de este año y el año sobra
 * en todas—, así que se pone solo cuando distingue algo.
 */
const soloFechaConAnio = dl({ weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })
const fechaCortaConAnio = dl({ day: 'numeric', month: 'short', year: 'numeric' })
const fechaLargaConAnio = dl({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

const aFecha = (valor) => (valor ? new Date(valor) : null)

const esDeOtroAnio = (d, ahora = new Date()) => d.getFullYear() !== ahora.getFullYear()

/* El formateador que toca según si hace falta el año. */
const conAnioSiHaceFalta = (d, normal, conAnio) => (esDeOtroAnio(d) ? conAnio : normal).format(d)

/** ¿Caen inicio y fin el mismo día? */
export function mismoDia(a, b) {
  const x = aFecha(a)
  const y = aFecha(b)
  if (!x || !y) return false
  return x.toDateString() === y.toDateString()
}

/**
 * La línea de cuándo ocurre, resuelta en los cuatro casos posibles.
 *
 *   mismo día, con fin   →  «vie 1 de agosto, 19:30 a 22:00»
 *   varios días          →  «1 ago, 12:00 → 3 ago, 23:00»
 *   sin hora de término  →  «vie 1 de agosto, 19:30»
 *   sin fecha            →  «Fecha por confirmar»
 */
export function cuando(evento) {
  const inicio = aFecha(evento?.starts_at ?? evento?.date)
  const fin = aFecha(evento?.ends_at)

  if (!inicio) return 'Fecha por confirmar'
  const dia = conAnioSiHaceFalta(inicio, soloFecha, soloFechaConAnio)
  if (!fin) return `${dia}, ${soloHora.format(inicio)}`
  if (mismoDia(inicio, fin)) {
    return `${dia}, ${soloHora.format(inicio)} a ${soloHora.format(fin)}`
  }
  const corta = (d) => conAnioSiHaceFalta(d, fechaCorta, fechaCortaConAnio)
  return `${corta(inicio)}, ${soloHora.format(inicio)} → ${corta(fin)}, ${soloHora.format(fin)}`
}

/** Solo el día, para encabezados y para el calendario. */
export function diaLargo(valor) {
  const d = aFecha(valor)
  return d ? conAnioSiHaceFalta(d, fechaLarga, fechaLargaConAnio) : 'Fecha por confirmar'
}

/** Solo la hora. */
export function hora(valor) {
  const d = aFecha(valor)
  return d ? soloHora.format(d) : null
}

/**
 * De una fecha a los dos campos de un formulario: `{ dia: 'AAAA-MM-DD', hora: 'HH:MM' }`.
 *
 * Es lo contrario del resto de este archivo —aquí no se formatea para leer, sino
 * para rellenar un `<input>`— y existe por una trampa que ya estuvo a punto de
 * colarse al escribir el editor de eventos.
 *
 * **Las fechas del catálogo son UTC y los campos de un formulario son locales.**
 * Los eventos sembrados salen de `toISOString()`, que devuelve algo como
 * `2026-08-13T16:00:00.000Z`; partir esa cadena a trozos —`.slice(0, 10)` y
 * `.slice(11, 16)`— parece funcionar y es incorrecto: en Chile, un evento de las
 * 20:00 se editaría mostrando las 00:00 **del día siguiente**, porque eso es lo que
 * dice el UTC. Y al guardar quedaría con la hora equivocada sin que nada avise.
 *
 * Así que se pasa por `Date` y se leen los componentes locales, que es lo que el
 * navegador va a volver a interpretar como locales cuando el campo se envíe.
 */
export function aCamposDeFormulario(valor) {
  const d = aFecha(valor)
  if (!d || Number.isNaN(d.getTime())) return { dia: '', hora: '' }
  const dosCifras = (n) => String(n).padStart(2, '0')
  return {
    dia: `${d.getFullYear()}-${dosCifras(d.getMonth() + 1)}-${dosCifras(d.getDate())}`,
    hora: `${dosCifras(d.getHours())}:${dosCifras(d.getMinutes())}`,
  }
}

/**
 * Las cuatro piezas por separado, para la ficha de detalle, donde conviene
 * verlas etiquetadas una a una en vez de resumidas en una línea.
 * Devuelve `null` en lo que el evento no declare, para poder omitir la fila.
 */
export function desglose(evento) {
  const inicio = aFecha(evento?.starts_at ?? evento?.date)
  const fin = aFecha(evento?.ends_at)
  return {
    fechaInicio: inicio ? conAnioSiHaceFalta(inicio, fechaLarga, fechaLargaConAnio) : null,
    horaInicio: inicio ? soloHora.format(inicio) : null,
    fechaFin: fin ? conAnioSiHaceFalta(fin, fechaLarga, fechaLargaConAnio) : null,
    horaFin: fin ? soloHora.format(fin) : null,
    // Un evento de un solo día no necesita repetir la fecha en la fila de fin.
    finEsElMismoDia: mismoDia(inicio, fin),
  }
}

/**
 * Aforo. `null` y `0` significan lo mismo de cara al usuario y no es «cero
 * personas»: es que el organizador no puso tope.
 */
export function aforo(maxAsistentes) {
  if (maxAsistentes === null || maxAsistentes === undefined || maxAsistentes === 0) {
    return { texto: 'Sin límite de público', ilimitado: true }
  }
  return {
    texto: `${maxAsistentes.toLocaleString(LOCALE)} personas`,
    ilimitado: false,
  }
}

/*
 * El peso chileno, sin decimales. `CLP` no los usa, así que dejarlos pondría
 * «$12.000,00» en toda la aplicación.
 */
const moneda = new Intl.NumberFormat(LOCALE, {
  style: 'currency',
  currency: 'CLP',
  maximumFractionDigits: 0,
})

/**
 * Cuánto cuesta entrar. Es la única definición del proyecto, igual que `aforo`.
 *
 * **`null` no significa gratis.** Es la misma trampa que el aforo, pero al revés
 * y más cara: un aforo vacío quiere decir «sin tope» y no engaña a nadie, pero un
 * precio vacío se lee como «no cuesta nada» y manda a alguien a la puerta de un
 * evento sin dinero. Por eso la gratuidad es **un dato declarado** (`is_free`) y
 * no la ausencia de otro, y por eso hay un tercer estado que se dice con
 * palabras: no declarado.
 *
 * Dos formas del mismo dato porque tienen dos sitios distintos:
 *  - `texto`, para la ficha, donde hay una fila entera: «$8.000 a $25.000».
 *  - `corto`, para el distintivo sobre la imagen de la tarjeta, que comparte
 *    renglón con la categoría y el aforo: «Desde $8.000».
 *
 * Un rango se acorta a su mínimo a propósito: es lo que decide si sigues
 * mirando, y el techo se lee entero al abrir la ficha.
 */
export function entrada(evento) {
  if (evento?.is_free) {
    return { texto: 'Entrada gratuita', corto: 'Gratis', gratuito: true, declarado: true }
  }
  const desde = evento?.price_min ?? null
  const hasta = evento?.price_max ?? null
  if (desde == null) {
    return { texto: 'Valor no declarado', corto: null, gratuito: false, declarado: false }
  }
  if (hasta == null || hasta <= desde) {
    const valor = moneda.format(desde)
    return { texto: valor, corto: valor, gratuito: false, declarado: true }
  }
  return {
    texto: `${moneda.format(desde)} a ${moneda.format(hasta)}`,
    corto: `Desde ${moneda.format(desde)}`,
    gratuito: false,
    declarado: true,
  }
}

/**
 * Cuándo empieza y cuándo acaba un evento, en fechas y no en texto: `[inicio,
 * fin]`, o `null` si no tiene fecha.
 *
 * Es la única definición de «cuándo ocurre» del proyecto, y la comparten quien
 * decide si algo ya pasó y quien decide si entra en la ventana del mapa (ver
 * `ventanas.js`). Tenerla dos veces salía cara: un evento sin hora de término
 * puede darse por acabado a su hora de empezar o al final de su día, y con una
 * regla en cada sitio el calendario diría «ya pasó» de algo que el mapa sigue
 * ofreciendo.
 *
 * Sin hora de término dura lo que su día. Es el caso de «Noche de museos»: a
 * las 18:00 empieza y nadie ha dicho cuándo acaba, así que hasta la medianoche
 * se cuenta como que está ocurriendo.
 */
export function rango(evento) {
  const inicio = aFecha(evento?.starts_at ?? evento?.date)
  if (!inicio || Number.isNaN(inicio.getTime())) return null
  const finDelDia = new Date(inicio)
  finDelDia.setHours(23, 59, 59, 999)
  const fin = aFecha(evento?.ends_at)
  return [inicio, fin && !Number.isNaN(fin.getTime()) ? fin : finDelDia]
}

/**
 * Una nota de 1 a 5, con un decimal: «3,6».
 *
 * Se escribía con `toLocaleString('es-CL')` a secas, que deja hasta tres
 * decimales: un promedio de 3,641 salía «3,641», y en Chile eso se lee como tres
 * mil seiscientos cuarenta y uno. En otras pantallas salían dos decimales. Una
 * nota es una cifra para comparar de un vistazo, y con un decimal basta.
 */
export function nota(valor) {
  if (valor == null || Number.isNaN(Number(valor))) return null
  return Number(valor).toLocaleString(LOCALE, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
}

/** ¿Ya pasó? Sirve para no ofrecer «Voy a ir» en algo terminado. */
export function yaPaso(evento, ahora = new Date()) {
  const r = rango(evento)
  return r ? r[1] < ahora : false
}

/**
 * ¿Ya empezó? **No es lo mismo que `yaPaso`, y la diferencia importa.**
 *
 * Es la regla de las reseñas: se pueden dejar **durante o después** del evento,
 * nunca antes. `yaPaso` mira el final —sirve para no ofrecer «Voy a ir» en algo
 * terminado— y esto mira el principio. Un festival de tres días que arrancó ayer
 * se puede reseñar hoy, y con `yaPaso` no se habría podido hasta pasado mañana.
 */
export function haEmpezado(evento, ahora = new Date()) {
  const r = rango(evento)
  return r ? r[0] <= ahora : false
}

const relativo = new Intl.RelativeTimeFormat(LOCALE, { numeric: 'auto' })

/* Del más grande al más pequeño: se usa la primera unidad que llega a uno, así
   que algo de cuarenta días se dice «hace 1 mes» y no «hace 40 días». */
const UNIDADES = [
  ['year', 365 * 24 * 60 * 60 * 1000],
  ['month', 30 * 24 * 60 * 60 * 1000],
  ['week', 7 * 24 * 60 * 60 * 1000],
  ['day', 24 * 60 * 60 * 1000],
  ['hour', 60 * 60 * 1000],
  ['minute', 60 * 1000],
]

/**
 * Cuánto hace de una fecha: «hace 3 meses», «ayer», «hace un rato».
 *
 * Existe porque las reseñas y los comentarios llevaban la antigüedad **escrita
 * a mano** («hace 1 año»), y un texto ya formateado no se puede ordenar, ni
 * comparar, ni contrastar con la fecha del evento al que cuelga. Eso dejó
 * pasar reseñas de un año atrás en eventos que todavía no habían ocurrido.
 *
 * Devuelve `null` sin fecha, para poder omitir la línea en vez de escribir
 * «Invalid Date».
 */
export function haceCuanto(valor, ahora = new Date()) {
  const d = aFecha(valor)
  if (!d || Number.isNaN(d.getTime())) return null
  const diferencia = d.getTime() - ahora.getTime()
  const magnitud = Math.abs(diferencia)
  for (const [unidad, ms] of UNIDADES) {
    if (magnitud >= ms) return relativo.format(Math.round(diferencia / ms), unidad)
  }
  return 'hace un rato'
}
