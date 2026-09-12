import { Badge, Button } from '../ui'

/**
 * El catálogo de planes, con sus precios y sus límites.
 *
 * ------------------------------------------------------------------------
 * Por qué esta pantalla no existía
 * ------------------------------------------------------------------------
 * `GET /api/users/planes` está desde el 23 de agosto de 2026 y **no lo llamaba
 * nadie**: era una de las cuatro cosas que vivían en la API y no en pantalla. El
 * precio solo aparecía al chocar contra el 402 al intentar promocionar, o sea que
 * para enterarse de cuánto cuesta había que intentar comprar.
 *
 * Eso es exactamente al revés de como se decide una compra, y además hace parecer
 * el precio un castigo por haber hecho algo mal en vez de una oferta.
 *
 * ------------------------------------------------------------------------
 * Lo que esta pantalla NO hace, y se dice
 * ------------------------------------------------------------------------
 * **No se puede pagar todavía.** La pasarela simulada de Webpay es de la semana 6,
 * así que aquí no hay ningún botón que prometa cobrar. Lo que hay es el precio,
 * lo que incluye cada plan, y cuál tienes puesto.
 *
 * Un botón «Contratar» que no contrata sería la clase de promesa vacía que este
 * proyecto se quita de encima en todas partes: es la misma regla del botón de
 * spots y de la tarjeta del escaparate.
 *
 * ------------------------------------------------------------------------
 * Los precios no se escriben aquí
 * ------------------------------------------------------------------------
 * Llegan de la API, que los lee de `app/core/planes.py` — el único sitio del
 * proyecto donde vive un precio. Escribirlos en el JSX crearía un segundo sitio
 * que se olvidaría de actualizar, y una pantalla que anuncia un precio distinto
 * del que cobra el servidor es peor que no tener pantalla.
 */

const pesos = (n) => `$${n.toLocaleString('es-CL')}`

/** Lo que incluye un plan, dicho con lo que la API devuelve y no a mano. */
/**
 * Lo que incluye un plan, en frases que digan qué significan.
 *
 * ------------------------------------------------------------------------
 * Aquí se explica de más, y es a propósito
 * ------------------------------------------------------------------------
 * Las filas eran etiquetas: «Entra al mapa 14 días antes», «1 imagen por
 * evento». Daniel las probó el 11 de septiembre de 2026 y el problema no es que
 * sean falsas, es que **no se entienden sin saber ya cómo funciona Eventus**:
 * ¿entrar al mapa es aparecer, o es otra cosa? ¿un evento activo es uno
 * publicado?
 *
 * En una pantalla que no vende nada, ahorrar palabras está bien. En la que
 * decide un pago, cada duda que no se resuelve aquí es una consulta que llega
 * después — o una venta que no ocurre. Así que cada fila dice **qué es** y no
 * solo cuánto.
 */
const incluye = (p) => {
  const filas = [
    p.eventos_activos === null
      ? 'Publica los eventos que quieras a la vez, sin límite'
      : `${p.eventos_activos} evento${p.eventos_activos === 1 ? '' : 's'} publicado${p.eventos_activos === 1 ? '' : 's'} a la vez` +
        ' (los que ya pasaron no cuentan)',
    `Aparece en el mapa desde ${p.ventana_dias} días antes del evento` +
      (p.ventana_dias > 14 ? ', y no 14 como el plan gratuito' : ''),
    `${p.imagenes} ${p.imagenes === 1 ? 'imagen' : 'imágenes'} por evento` +
      (p.imagenes === 1 ? ' (solo la portada)' : ' (portada y galería)'),
  ]
  if (p.destaca_eventos) filas.push('Sale más arriba en las listas y en las búsquedas')
  if (p.recomendador) filas.push('Recomendador de zonas: dónde hay interés sin cubrir')
  if (p.asesoria) filas.push('Asesoría para elegir fecha y lugar')
  return filas
}

const Planes = ({ planes = [], planActual = 'gratis', onPromocionar, onCerrar }) => (
  <>
    <div className="va__ficha-cabecera">
      <div>
        <h2 className="va__ficha-titulo">Planes</h2>
        <p className="va__ficha-lugar">Qué cambia si pagas, y cuánto cuesta</p>
      </div>
      <button type="button" className="va__ficha-cerrar" onClick={onCerrar} aria-label="Cerrar">
        <i className="bi bi-x-lg" aria-hidden="true" />
      </button>
    </div>

    <div className="va__ficha-cuerpo ev-perfil__cuerpo">
      {/*
        La regla del producto, arriba y no en letra pequeña. Es lo que hace que
        pagar no dé miedo: lo gratuito no desaparece, se ordena detrás.
      */}
      <p className="ev-crear__ayuda">
        Un evento gratuito <strong>siempre</strong> aparece en la búsqueda y siempre
        entra al mapa. Pagar lo adelanta y lo sube en las listas; nunca decide si
        existe.
      </p>

      {planes.map((p) => (
        <section
          key={p.clave}
          className={`ev-perfil__bloque${p.clave === planActual ? ' ev-panel__escaparate' : ''}`}
        >
          <p className="ev-perfil__bloque-titulo">
            {p.nombre}
            {p.clave === planActual && (
              <Badge variant="brand" icon="check-lg">
                El tuyo
              </Badge>
            )}
          </p>
          {/* El periodo, en su propia línea y no pegado al precio.
              «$12.990 por evento» y «$38.990 al mes» son cosas muy distintas, y
              en el mismo renglón que la cifra grande el sufijo se lee al final o
              no se lee. Es lo primero que hay que entender de una tarifa. */}
          <p className="ev-panel__escaparate-cifras">
            <strong>{p.precio_clp === 0 ? 'Gratis' : pesos(p.precio_clp)}</strong>
            {p.periodo === 'mes' && <span className="ev-planes__periodo">al mes</span>}
            {p.periodo === 'evento' && <span className="ev-planes__periodo">por evento</span>}
            {!p.periodo && <span className="ev-planes__periodo">para siempre</span>}
          </p>
          <p className="ev-crear__ayuda">{p.descripcion}</p>
          <ul className="ev-eval__cifras">
            {incluye(p).map((linea) => (
              <li key={linea}>{linea}</li>
            ))}
          </ul>
        </section>
      ))}

      {/*
        La única acción de verdad que hay hoy: ir a promocionar un evento
        concreto, que es donde el 402 explica el precio y dónde se enchufará la
        pasarela. No se ofrece «contratar» porque no se puede contratar.
      */}
      {onPromocionar && (
        <Button variant="accent" icon="megaphone" block onClick={onPromocionar}>
          Promocionar un evento
        </Button>
      )}

      <p className="ad__limite">
        <strong>Todavía no se puede pagar dentro de Eventus.</strong> La pasarela va
        en la semana 6 del plan, contra un simulador que replica el contrato de
        Webpay Plus — así que migrar a producción será cambiar una dirección y unas
        credenciales, no volver a escribir esto. Mientras tanto los planes se
        asignan desde administración.
      </p>
    </div>
  </>
)

export default Planes
