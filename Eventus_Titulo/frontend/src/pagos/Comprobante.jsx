import { Button } from '../ui'
import Cargando from '../marca/Cargando'

/**
 * El comprobante: lo que ve la persona al volver de Webpay.
 *
 * ------------------------------------------------------------------------
 * Dice lo que pasó, también cuando no se pagó
 * ------------------------------------------------------------------------
 * Un pago rechazado, uno anulado y uno vencido tienen su propio comprobante con
 * su motivo, y los tres terminan igual: **no se cobró nada**. Es la frase que
 * busca quien vuelve de una pasarela sin saber si le cobraron, y es lo que
 * separa un flujo de pago de una maqueta.
 *
 * ------------------------------------------------------------------------
 * Y lo que se compró, dicho en lo que cambia
 * ------------------------------------------------------------------------
 * «Pago aprobado» a secas obliga a ir a comprobar si funcionó. Así que el
 * comprobante dice qué cambió —el evento ya sale destacado, el plan dura hasta
 * tal día— y ofrece ir a verlo.
 */

const TITULOS = {
  aprobado: { texto: 'Pago aprobado', icono: 'check-circle-fill', clase: 'ok' },
  rechazado: { texto: 'Pago rechazado', icono: 'x-circle-fill', clase: 'mal' },
  anulado: { texto: 'Pago anulado', icono: 'slash-circle', clase: 'neutro' },
  vencido: { texto: 'El pago venció', icono: 'hourglass-bottom', clase: 'neutro' },
}

const fechaLarga = (iso) =>
  iso
    ? new Intl.DateTimeFormat('es-CL', { dateStyle: 'long', timeStyle: 'short' }).format(new Date(iso))
    : '—'

const dia = (iso) =>
  iso ? new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso)) : ''

/** Qué cambió con lo que se compró, en una frase. */
const queCambio = (c) => {
  if (c.concepto === 'productora') {
    return `Tu plan Productora está activo hasta el ${dia(c.plan_hasta)}. Todos tus eventos salen destacados, publicas sin límite y tienes el recomendador de zonas.`
  }
  if (c.event_id && c.descripcion.startsWith('Promoción')) {
    return 'Tu evento ya está promocionado: entra al mapa hasta 60 días antes y sale más arriba en las listas, rotulado como «Promocionado».'
  }
  return 'Tienes un evento adicional pagado. Se usa al crear tu próximo evento, que se publica además del gratuito y sale destacado.'
}

const Comprobante = ({ comprobante, onCerrar, onIrAPromocionar, onIrAPlanes, onCrearEvento }) => {
  const cargando = !comprobante || comprobante.cargando
  const fallo = comprobante?.error
  const titulo = TITULOS[comprobante?.estado]

  return (
    <>
      <div className="va__ficha-cabecera">
        <div>
          <h2 className="va__ficha-titulo">
            {cargando ? 'Confirmando tu pago…' : fallo ? 'No pudimos confirmar el pago' : titulo?.texto}
          </h2>
          {!cargando && !fallo && <p className="va__ficha-lugar">{comprobante.descripcion}</p>}
        </div>
        <button type="button" className="va__ficha-cerrar" onClick={onCerrar} aria-label="Cerrar">
          <i className="bi bi-x-lg" aria-hidden="true" />
        </button>
      </div>

      <div className="va__ficha-cuerpo ev-pago">
        {cargando && (
          <p className="ev-pago__esperando">
            <Cargando size={20} etiqueta="" />
            Preguntándole a Webpay cómo terminó el pago. Hasta que responda no se entrega nada.
          </p>
        )}

        {fallo && (
          <p className="ev-resenas__aviso" role="alert">
            <i className="bi bi-exclamation-triangle" aria-hidden="true" />
            <span>{fallo}</span>
          </p>
        )}

        {!cargando && !fallo && (
          <>
            <div className={`ev-pago__resultado ev-pago__resultado--${titulo?.clase}`}>
              <i className={`bi bi-${titulo?.icono}`} aria-hidden="true" />
              <div>
                <strong className="ev-pago__monto">{comprobante.monto_texto}</strong>
                <p>
                  {comprobante.estado === 'aprobado' ? queCambio(comprobante) : comprobante.motivo}
                </p>
              </div>
            </div>

            {comprobante.ya_resuelto && (
              <p className="ev-resenas__aviso">
                <i className="bi bi-info-circle" aria-hidden="true" />
                <span>Este pago ya estaba confirmado: no se volvió a cobrar ni a entregar.</span>
              </p>
            )}

            <dl className="ev-pago__detalle">
              <div><dt>Orden de compra</dt><dd>{comprobante.orden_compra}</dd></div>
              <div><dt>Fecha</dt><dd>{fechaLarga(comprobante.fecha)}</dd></div>
              {comprobante.tarjeta && (
                <div><dt>Tarjeta</dt><dd>•••• {comprobante.tarjeta}</dd></div>
              )}
              {comprobante.tipo_pago && (
                <div>
                  <dt>Forma de pago</dt>
                  <dd>
                    {comprobante.tipo_pago}
                    {comprobante.cuotas > 1 ? ` · ${comprobante.cuotas} cuotas` : ''}
                  </dd>
                </div>
              )}
              {comprobante.estado === 'aprobado' && (
                <div><dt>Código de autorización</dt><dd>{comprobante.codigo_autorizacion}</dd></div>
              )}
            </dl>

            <div className="ev-pago__acciones">
              {comprobante.concepto === 'productora' ? (
                <Button variant="accent" icon="tags" block onClick={onIrAPlanes}>
                  {comprobante.estado === 'aprobado' ? 'Ver mi plan' : 'Volver a los planes'}
                </Button>
              ) : comprobante.estado === 'aprobado' && !comprobante.event_id ? (
                <Button variant="accent" icon="plus-circle" block onClick={onCrearEvento}>
                  Crear el evento
                </Button>
              ) : (
                <Button variant="accent" icon="megaphone" block onClick={onIrAPromocionar}>
                  {comprobante.estado === 'aprobado' ? 'Ver mis promociones' : 'Volver a promocionar'}
                </Button>
              )}
              <Button variant="ghost" block onClick={onCerrar}>
                Volver al mapa
              </Button>
            </div>
          </>
        )}

        <p className="ev-pago__pie">
          Pago procesado con Webpay Plus. Esta versión usa un simulador: no se realizan cobros reales.
        </p>
      </div>
    </>
  )
}

export default Comprobante
