/**
 * El cableado del panel del equipo contra la API.
 *
 * Todo lo que el panel pide al servidor está aquí y en ningún otro sitio. La razón
 * es la misma que en `mapa/adaptador.js`: las pantallas portadas del prototipo
 * esperan una forma de dato concreta, nuestra API devuelve otra, y si esa traducción
 * se reparte por los componentes hay que ir a buscarla a cinco archivos el día que
 * un campo cambie de nombre.
 *
 * ------------------------------------------------------------------------
 * Lo que el prototipo tenía sembrado y aquí es real
 * ------------------------------------------------------------------------
 * `admin/datos-admin.js` eran tres arrays inventados en el navegador: `EN_REVISION`,
 * `SOLICITUDES` y `TICKETS`. Los tres tienen backend de verdad desde el 23 y el 24 de
 * agosto, y son estas rutas:
 *
 *     EN_REVISION  →  GET  /api/events/pendientes          (require_admin)
 *                     POST /api/events/{id}/resolver       {aprobado, motivo}
 *     SOLICITUDES  →  GET  /api/users/organizadores/pendientes
 *                     POST /api/users/{id}/acreditar · /rechazar-acreditacion
 *                     POST /api/users/{id}/revocar-acreditacion
 *     TICKETS      →  GET  /api/support/admin/
 *                     POST /api/support/{id}/resolve · /reabrir
 *
 * ------------------------------------------------------------------------
 * Por qué no hay `PULSO` sembrado
 * ------------------------------------------------------------------------
 * El prototipo calculaba las cifras del pulso sobre sus propios arrays. Aquí salen de
 * dos endpoints de estadísticas que ya existen, y **dos de sus cuatro cajas no se
 * pueden calcular**: no hay listado de usuarios (así que no sabemos cuántos
 * organizadores hay en total) ni forma de contar eventos sin coordenada sin traerlos
 * todos.
 *
 * Se declaran como no contadas en vez de rellenarlas. Es la regla que el propio
 * `Pulso` del prototipo dejó escrita, y en un panel que existe para saber qué pasa
 * pesa más que en cualquier otra pantalla: una cifra inventada aquí es una decisión
 * tomada sobre un dato falso.
 */
import { API_BASE } from '../config'

/**
 * Lanza si la respuesta no vino bien, con el `detail` del servidor.
 *
 * Los mensajes de nuestra API están escritos para leerse (el 402 de promoción
 * explica las dos salidas, el 409 de aforo dice cuántos cupos quedan), así que
 * enseñarlos tal cual es mejor que sustituirlos por un «algo salió mal».
 */
async function json(peticion, queHacia) {
  const respuesta = await peticion
  if (respuesta.ok) return respuesta.json()

  let detalle = ''
  try {
    const cuerpo = await respuesta.json()
    detalle = cuerpo?.detail ?? ''
  } catch {
    /* una respuesta sin cuerpo JSON: nos quedamos con el código */
  }
  throw new Error(detalle || `${queHacia}: el servidor respondió ${respuesta.status}`)
}

/* ------------------------------------------------------------------ eventos */

/**
 * La cola de revisión, con sus documentos.
 *
 * `EventResponse` ya trae `documentos`, así que no hace falta una petición por
 * evento: es la misma decisión que se tomó al portar el mapa, donde el adaptador une
 * por `category_id` con lo que la pantalla ya tenía cargado en vez de pedir de nuevo.
 */
export const cargarEnRevision = (af) =>
  json(af(`${API_BASE}/events/pendientes`), 'cargar la cola de revisión')

/**
 * Aprobar o rechazar. **Rechazar exige motivo**, y no es una validación de pantalla:
 * el servicio lo comprueba también, así que un rechazo sin motivo no entra ni
 * llamando a la API a mano.
 */
export const resolverEvento = (af, id, aprobado, motivo = null) =>
  json(
    af(`${API_BASE}/events/${id}/resolver`, {
      method: 'POST',
      body: JSON.stringify({ aprobado, motivo }),
    }),
    aprobado ? 'publicar el evento' : 'rechazar el evento',
  )

/* ------------------------------------------------------- solicitudes de organizador */

/**
 * Las cuentas que pidieron ser organizador y todavía no están acreditadas.
 *
 * Esta cola es **la segunda de las dos validaciones legales**, y conviene no
 * confundirla con la de arriba: aquí se responde «¿esta persona o empresa existe?»
 * mirando su RUT y sus antecedentes, y se responde **una vez por cuenta**. La cola de
 * eventos responde «¿puede hacer *este* evento en *ese* lugar?», que la contesta el
 * permiso del recinto y se pregunta **por cada evento**.
 */
export const cargarSolicitudes = (af) =>
  json(af(`${API_BASE}/users/organizadores/pendientes`), 'cargar las solicitudes')

export const acreditar = (af, id) =>
  json(af(`${API_BASE}/users/${id}/acreditar`, { method: 'POST' }), 'acreditar al organizador')

/**
 * Rechazar una solicitud de organizador, con el motivo escrito.
 *
 * El motivo no es un extra: es lo único que le llega a esa persona, en la
 * tarjeta que su menú ya le enseña. El servidor exige 15 caracteres por lo
 * mismo.
 */
export const rechazarAcreditacion = (af, id, motivo) =>
  json(
    af(`${API_BASE}/users/${id}/rechazar-acreditacion`, {
      method: 'POST',
      body: JSON.stringify({ motivo }),
    }),
    'rechazar la solicitud',
  )

export const revocar = (af, id) =>
  json(
    af(`${API_BASE}/users/${id}/revocar-acreditacion`, { method: 'POST' }),
    'revocar la acreditación',
  )

/* ------------------------------------------------------------------ soporte */

/**
 * La bandeja completa.
 *
 * `per_page` va al máximo que admite la ruta (100) porque el panel ordena y agrupa en
 * el cliente —por prioridad y, dentro de ella, por antigüedad—, y paginar en el
 * servidor rompería ese orden: la página 2 empezaría otra vez por lo más prioritario.
 * Si algún día hay más de 100 tickets abiertos, el arreglo es paginar **y** ordenar
 * en el servidor, no subir el número.
 */
export async function cargarTickets(af) {
  const datos = await json(
    af(`${API_BASE}/support/admin/?per_page=100`),
    'cargar la bandeja de soporte',
  )
  return { tickets: datos.tickets ?? [], total: datos.total ?? 0 }
}

/**
 * «No puedo entrar»: el único ticket que se abre **sin sesión**.
 *
 * Por eso es la única función de este archivo que usa `fetch` a pelo y no recibe el
 * `authenticatedFetch`: quien la usa es precisamente alguien que no tiene sesión, y
 * pedírsela sería exigirle justo lo que ha venido a decir que no tiene.
 *
 * El servidor pone el tipo y la prioridad, no el cuerpo de la petición — si viajaran
 * de fuera, esta ruta pública sería la puerta para crear un ticket de cualquier tipo
 * con prioridad alta sin tener cuenta.
 */
export const abrirTicketDeAcceso = (contacto, descripcion) =>
  json(
    fetch(`${API_BASE}/support/acceso`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contacto, descripcion }),
    }),
    'abrir el ticket de acceso',
  )

/**
 * Cerrar un ticket diciendo **cómo** se resolvió.
 *
 * «Resuelto» a secas dice que alguien lo miró, no qué hizo. La nota es la traza
 * que queda de lo que ha ido pasando en la aplicación, que es para lo que se
 * abre esta bandeja meses después. No es la respuesta a quien lo escribió: eso
 * sigue sin existir.
 */
export const resolverTicket = (af, id, resolucion = null) =>
  json(
    af(`${API_BASE}/support/${id}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ resolucion }),
    }),
    'resolver el ticket',
  )

export const reabrirTicket = (af, id) =>
  json(af(`${API_BASE}/support/${id}/reabrir`, { method: 'POST' }), 'reabrir el ticket')

/**
 * Los eventos de los que hablan los tickets, para poder enseñarlos por su nombre.
 *
 * El ticket guarda `event_id` y la respuesta no trae el evento entero, así que hay que
 * pedirlos. Se piden **los distintos y una sola vez** —una bandeja de veinte reportes
 * sobre el mismo evento es una petición, no veinte— y se devuelven en un mapa que la
 * fila consulta por id.
 *
 * Un fallo aquí **no rompe la bandeja**: se devuelve lo que se haya podido resolver y
 * la fila cae a enseñar solo el id. Perder el nombre de un evento no puede dejar sin
 * atender un reporte de fraude.
 */
export async function cargarEventosDeTickets(af, tickets) {
  const ids = [...new Set(tickets.map((t) => t.event_id).filter(Boolean))]
  if (ids.length === 0) return {}

  const pares = await Promise.all(
    ids.map(async (id) => {
      try {
        const evento = await json(af(`${API_BASE}/events/${id}`), 'cargar el evento del ticket')
        return [id, evento]
      } catch {
        return [id, null]
      }
    }),
  )
  return Object.fromEntries(pares.filter(([, evento]) => evento))
}

/* ------------------------------------------------------------------- pulso */

/**
 * Las cifras del pulso, cada una con su procedencia.
 *
 * La forma —`{clave, titulo, valor, de, aviso}`— es la misma que el prototipo esperaba
 * en `PULSO`, para que el componente se porte sin tocar. Lo que cambia es que `valor`
 * sale del servidor y `de` dice de qué endpoint, que es lo que permite auditar el
 * número el día que algo no cuadre.
 *
 * `valor: null` significa **no lo contamos**, y la caja lo enseña así. Es distinto de
 * cero, y la diferencia importa: cero organizadores sin verificar es una buena noticia,
 * y no saber cuántos hay es una carencia del panel.
 */
/**
 * El pulso: las cifras de la portada del panel, cada una con su procedencia.
 *
 * ------------------------------------------------------------------------
 * `de` es para quien mira, `fuente` para quien programa
 * ------------------------------------------------------------------------
 * Las dos dicen de dónde sale el número, y la pantalla enseña **solo la
 * primera**. Antes solo existía `fuente` y se pintaba tal cual, así que un
 * administrador leía «GET /api/events/pendientes · el largo de la cola» debajo
 * de una cifra. Lo cazó Daniel recorriendo el panel el 11 de septiembre de 2026.
 *
 * La intención era buena y se conserva: una cifra sin procedencia no se puede
 * auditar el día que alguien la discuta. Lo que estaba mal era el idioma — quien
 * entra aquí administra eventos, no consume una API. `fuente` sigue existiendo y
 * viaja en el `title` de la caja, que es donde la busca quien la necesita.
 */
export async function cargarPulso(af, { enRevision, solicitudes }) {
  // Las dos peticiones a la vez: son independientes y ninguna depende de la otra.
  const [eventos, soporte] = await Promise.all([
    json(af(`${API_BASE}/events/stats`), 'cargar las estadísticas de eventos').catch(() => null),
    json(af(`${API_BASE}/support/stats/overview`), 'cargar las estadísticas de soporte').catch(
      () => null,
    ),
  ])

  return [
    {
      clave: 'eventos',
      titulo: 'Eventos publicados',
      valor: eventos?.total_events ?? null,
      de: 'Todos los eventos vivos del catálogo',
      fuente: 'GET /api/events/stats · total_events',
    },
    {
      clave: 'proximos',
      titulo: 'Próximos',
      valor: eventos?.upcoming_events ?? null,
      de: 'Los que todavía no han ocurrido',
      fuente: 'GET /api/events/stats · upcoming_events',
    },
    {
      clave: 'enRevision',
      titulo: 'Esperando revisión',
      valor: enRevision,
      de: 'El largo de la cola de la pestaña Eventos',
      fuente: 'GET /api/events/pendientes · el largo de la cola',
      aviso: true,
    },
    {
      clave: 'solicitudes',
      titulo: 'Organizadores sin acreditar',
      valor: solicitudes,
      de: 'Las solicitudes de la pestaña Solicitudes',
      fuente: 'GET /api/users/organizadores/pendientes',
      aviso: true,
    },
    {
      clave: 'ticketsAbiertos',
      titulo: 'Tickets abiertos',
      valor: soporte?.open_tickets ?? null,
      de: 'Los tickets de la bandeja que siguen sin resolver',
      fuente: 'GET /api/support/stats/overview · open_tickets',
      aviso: true,
    },
    {
      clave: 'ticketsTotal',
      titulo: 'Tickets en total',
      valor: soporte?.total_tickets ?? null,
      de: 'Todos los tickets, resueltos incluidos',
      fuente: 'GET /api/support/stats/overview · total_tickets',
    },
    /*
     * Las dos que el prototipo tenía y **nosotros no podemos contar**. Van con
     * `valor: null` y se quedan en la pantalla a propósito, en vez de borrarlas: una
     * caja que dice «no lo contamos» es una tarea pendiente a la vista, y una caja
     * borrada es una carencia que nadie recuerda.
     */
    {
      clave: 'organizadores',
      titulo: 'Organizadores',
      valor: null,
      de: 'No se cuenta: no hay listado de cuentas, solo la cola de pendientes',
      fuente: 'no hay GET /api/users/',
    },
    {
      clave: 'sinCoordenada',
      titulo: 'Eventos sin punto en el mapa',
      valor: null,
      de: 'No se cuenta: habría que traer el catálogo entero',
      fuente: 'sin endpoint de conteo por coordenada',
    },
  ]
}


/* -------------------------------------------------------------------- pagos */

/**
 * Todas las órdenes de compra, también las que no terminaron en pago.
 *
 * Un pago rechazado, uno anulado y uno vencido quedan con su estado y su motivo:
 * es lo que el equipo contesta cuando alguien pregunta «¿me cobraron?».
 */
export const cargarPagos = (af) => json(af(`${API_BASE}/pagos/`), 'cargar los pagos')

