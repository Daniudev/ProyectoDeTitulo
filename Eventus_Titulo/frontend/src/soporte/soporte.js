/**
 * Soporte: los tipos, las prioridades y los estados de un ticket.
 *
 * **La forma sale del backend, que ya existe.** `app/models/support_ticket.py`
 * tiene `TicketType` (fraude, inapropiado, tecnico, otro), `TicketPriority` (low,
 * medium, high), `resolved`, `screenshot` y `resolved_at`, y sus rutas incluyen ya
 * un `/admin/` y un `/stats/overview`. Lo que faltaba era la pantalla: el menú
 * tenía «Soporte» y no llevaba a ninguna parte.
 *
 * Se copian las claves **exactas** del backend y no unas parecidas en español. Es
 * lo único que hace que conectar sea cambiar de dónde vienen los datos y no
 * reescribir una traducción a mano en cada sitio.
 */

/**
 * Los tipos, con su nombre en pantalla y su ayuda.
 *
 * La ayuda no es decorativa: **es lo que decide bien la categoría**. Sin ella todo
 * cae en «otro», y una bandeja donde el 80 % es «otro» no se puede priorizar.
 */
export const TIPOS = [
  {
    clave: 'fraude',
    titulo: 'Fraude o estafa',
    ayuda: 'Un evento que no existe, cobros raros, alguien haciéndose pasar por otro.',
    icono: 'shield-exclamation',
    // Lo que llega marcado así entra alto por defecto: si es cierto, hay dinero o
    // una identidad de por medio, y esperar cuesta.
    prioridad: 'high',
  },
  {
    clave: 'inapropiado',
    titulo: 'Contenido inapropiado',
    ayuda: 'Texto, imágenes o comentarios que no deberían estar publicados.',
    icono: 'flag',
    prioridad: 'high',
  },
  {
    clave: 'tecnico',
    titulo: 'Algo no funciona',
    ayuda: 'Un botón que no responde, algo que no carga, el mapa en blanco.',
    icono: 'bug',
    prioridad: 'medium',
  },
  {
    clave: 'otro',
    titulo: 'Otra cosa',
    ayuda: 'Dudas, sugerencias, cualquier cosa que no encaje arriba.',
    icono: 'chat-dots',
    prioridad: 'low',
  },
]

/**
 * El quinto tipo: no poder entrar. **Y está fuera de `TIPOS` a propósito.**
 *
 * No se elige en el selector, porque para elegirlo habría que estar dentro — y si
 * estás dentro, no es tu problema. Se llega a él desde la pantalla de recuperar la
 * cuenta, que es donde ya está la persona que lo tiene.
 *
 * ------------------------------------------------------------------------
 * Es el único que no pide cuenta, y eso no reabre el problema del abuso
 * ------------------------------------------------------------------------
 * Reportar pide cuenta porque un reporte anónimo de «fraude» o «contenido
 * inapropiado» sirve para acosar a un organizador. **«No puedo entrar» no acusa a
 * nadie**: es un reporte sobre uno mismo, así que no carga ese riesgo. Por eso
 * cierra el hueco que dejó abierto pedir cuenta sin volver a abrirlo.
 *
 * ------------------------------------------------------------------------
 * Prioridad media, no alta, y con razón
 * ------------------------------------------------------------------------
 * Bloquea del todo a quien le pasa, así que la tentación es ponerlo alto. Pero
 * arriba están fraude y contenido inapropiado, y esos protegen **a un tercero** de
 * perder dinero o de que le publiquen algo encima, y empeoran cada hora que pasan
 * sin tocar. Un problema de acceso afecta a una persona y no empeora. Con todo
 * alto no hay nada alto.
 */
export const ACCESO = {
  clave: 'acceso',
  titulo: 'No puedo entrar',
  ayuda: 'No reconoces el correo de tu cuenta, o no te llega el mensaje para volver a entrar.',
  icono: 'key',
  prioridad: 'medium',
}

/** Los cinco, para pintar cualquier ticket que llegue a la bandeja del equipo. */
export const TODOS_LOS_TIPOS = [...TIPOS, ACCESO]

export const tipoDe = (clave) =>
  TODOS_LOS_TIPOS.find((t) => t.clave === clave) ?? TIPOS[3]

/**
 * Las prioridades. Las claves son las del backend (`low`/`medium`/`high`) y el
 * nombre en pantalla va en español, que es donde toca traducir.
 */
export const PRIORIDADES = {
  high: { titulo: 'Alta', variante: 'danger', orden: 0 },
  medium: { titulo: 'Media', variante: 'warning', orden: 1 },
  low: { titulo: 'Baja', variante: 'neutral', orden: 2 },
}

/**
 * El estado de un ticket, derivado de `resolved` y no guardado aparte.
 *
 * El backend tiene un booleano, así que aquí hay dos estados y no cinco. Inventar
 * «en curso» o «esperando respuesta» en la pantalla sería prometer un seguimiento
 * que la base de datos no puede sostener.
 */
export const estadoDe = (ticket) =>
  ticket?.resolved
    ? { clave: 'resuelto', titulo: 'Resuelto', variante: 'success', icono: 'check-circle-fill' }
    : { clave: 'abierto', titulo: 'Abierto', variante: 'warning', icono: 'clock-history' }

/**
 * Ordenar una bandeja: primero lo abierto, y dentro de eso por prioridad y por
 * antigüedad.
 *
 * **Lo más viejo primero dentro de la misma prioridad**, no lo más nuevo. Una
 * bandeja ordenada por novedad deja el fondo sin tocar para siempre, y quien lleva
 * cinco días esperando es justo el que peor lo está pasando.
 */
export function ordenarBandeja(tickets = []) {
  return [...tickets].sort((a, b) => {
    if (a.resolved !== b.resolved) return a.resolved ? 1 : -1
    const pa = PRIORIDADES[a.priority]?.orden ?? 9
    const pb = PRIORIDADES[b.priority]?.orden ?? 9
    if (pa !== pb) return pa - pb
    return new Date(a.created_at) - new Date(b.created_at)
  })
}

/** Cuánto lleva esperando algo sin resolver, en días. */
export function diasEsperando(ticket, ahora = new Date()) {
  if (!ticket?.created_at) return 0
  const desde = ticket.resolved ? new Date(ticket.resolved_at ?? ticket.created_at) : ahora
  return Math.floor((desde - new Date(ticket.created_at)) / 86400000)
}
