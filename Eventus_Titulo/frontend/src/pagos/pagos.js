/**
 * La ida y la vuelta de Webpay, vistas desde el navegador.
 *
 * ------------------------------------------------------------------------
 * La ida: un formulario, no un enlace
 * ------------------------------------------------------------------------
 * Webpay recibe el token **por POST**, en un campo `token_ws`, y es lo que hace
 * cualquier comercio integrado: arma un formulario oculto y lo envía. Con un
 * enlace el token quedaría en la dirección, en el historial y en los registros
 * del servidor, que es justo lo que el POST evita.
 *
 * ------------------------------------------------------------------------
 * La vuelta: tres formas de volver
 * ------------------------------------------------------------------------
 *     ?token_ws=…                     se intentó pagar: hay que confirmar
 *     ?TBK_TOKEN=…&TBK_ORDEN_COMPRA=… se anuló en el formulario de Webpay
 *     ?TBK_ORDEN_COMPRA=…             se acabó el tiempo en Webpay
 *
 * Son las tres de Webpay Plus. Volver con `token_ws` **no es haber pagado**: lo
 * dice la confirmación, que hace el servidor.
 */

export const irAWebpay = ({ url, token }) => {
  const formulario = document.createElement('form')
  formulario.method = 'POST'
  formulario.action = url
  const campo = document.createElement('input')
  campo.type = 'hidden'
  campo.name = 'token_ws'
  campo.value = token
  formulario.appendChild(campo)
  document.body.appendChild(formulario)
  formulario.submit()
}

/** Cómo se volvió de Webpay, o `null` si esta carga no viene de allí. */
export const leerRetorno = () => {
  const p = new URLSearchParams(window.location.search)
  if (p.get('token_ws')) return { tipo: 'confirmar', token: p.get('token_ws') }
  if (p.get('TBK_TOKEN')) return { tipo: 'anulado', token: p.get('TBK_TOKEN') }
  if (p.get('TBK_ORDEN_COMPRA')) return { tipo: 'vencido', orden: p.get('TBK_ORDEN_COMPRA') }
  return null
}

/**
 * Quitar el token de la dirección una vez resuelto.
 *
 * No por seguridad —confirmar es idempotente y recargar no cobra dos veces—
 * sino para que recargar la app no vuelva a abrir el comprobante.
 */
export const limpiarRetorno = () => {
  window.history.replaceState(null, '', window.location.pathname)
}

/** La dirección a la que Webpay tiene que devolver a la persona: esta app. */
export const urlDeRetorno = () => `${window.location.origin}${window.location.pathname}`
