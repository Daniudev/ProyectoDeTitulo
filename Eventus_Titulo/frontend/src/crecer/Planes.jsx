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
 * Ahora se puede contratar
 * ------------------------------------------------------------------------
 * Hasta que existió la pasarela (9 de noviembre de 2026) aquí no había ningún
 * botón que prometiera cobrar: un «Contratar» que no contrata es la clase de
 * promesa vacía que este proyecto se quita de encima en todas partes. Con la
 * pasarela, cada plan que se compra tiene su botón y lleva a pagar con Webpay;
 * el evento destacado, a elegir qué evento promocionar.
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
 *
 * El 9 de noviembre de 2026 Daniel pidió lo otro: menos texto y nada técnico.
 * No se contradicen. Las filas siguen diciendo qué es cada cosa, pero en
 * palabras de todos los días —«aparece en el mapa 2 semanas antes», «hasta 5
 * fotos»— y sin el paréntesis que explicaba cada regla. Ni etiquetas que hay
 * que saber descifrar, ni párrafos.
 */
const incluye = (p) => {
  const antes = p.ventana_dias >= 60 ? '2 meses' : p.ventana_dias === 14 ? '2 semanas' : `${p.ventana_dias} días`
  const filas = [
    p.eventos_activos === null
      ? 'Todos los eventos que quieras, a la vez'
      : `${p.eventos_activos} evento publicado a la vez`,
    `Aparece en el mapa ${antes} antes`,
    p.imagenes === 1 ? '1 foto por evento' : `Hasta ${p.imagenes} fotos por evento`,
  ]
  if (p.destaca_eventos) filas.push('Más arriba en las listas')
  if (p.recomendador) filas.push('Te sugerimos las mejores zonas para publicar')
  if (p.asesoria) filas.push('Asesoría para elegir fecha y lugar')
  return filas
}

const dia = (iso) =>
  new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso))

/*
 * Si el plan vigente ya se puede renovar. Es mensual y vence; en sus últimos
 * días se paga el mes siguiente, que se suma al que queda. Cuántos días lo dice
 * el catálogo (`renovable_dias_antes`), que lo lee de `app/core/planes.py`: el
 * número no se repite aquí.
 */
const DIA_EN_MS = 24 * 60 * 60 * 1000
const renovable = (p, hasta) =>
  hasta != null &&
  p.renovable_dias_antes != null &&
  new Date(hasta) - Date.now() <= p.renovable_dias_antes * DIA_EN_MS

const Planes = ({
  planes = [],
  planActual = 'gratis',
  // Hasta cuándo dura el plan pagado, si hay uno.
  planHasta = null,
  // Solo un organizador acreditado contrata: el plan es para publicar.
  puedeContratar = false,
  onSuscribirse,
  contratando = false,
  // Lo que dijo el servidor si no dejó empezar el pago.
  aviso = null,
  onPromocionar,
  onCerrar,
}) => (
  <>
    <div className="va__ficha-cabecera">
      <div>
        <h2 className="va__ficha-titulo">Planes</h2>
        <p className="va__ficha-lugar">Elige cómo quieres publicar tus eventos.</p>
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
        Publicar siempre es <strong>gratis</strong>. Pagar hace que tu evento se vea
        antes y más arriba.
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
            <strong>{pesos(p.precio_clp)}</strong>
            {p.periodo === 'mes' && <span className="ev-planes__periodo">al mes</span>}
            {p.periodo === 'evento' && <span className="ev-planes__periodo">por evento</span>}
            {!p.periodo && <span className="ev-planes__periodo">para siempre</span>}
          </p>
          <p className="ev-crear__ayuda">{p.descripcion}</p>
          <ul className="ev-puntos">
            {incluye(p).map((linea) => (
              <li key={linea}>
                <i className="bi bi-check-lg" aria-hidden="true" />
                <span>{linea}</span>
              </li>
            ))}
          </ul>

          {/* La acción de cada plan, dentro de su tarjeta: así no hay que
              adivinar a cuál de los tres se refiere un botón suelto al final. */}
          {p.periodo === 'mes' && (
            p.clave === planActual ? (
              <>
                {planHasta && <p className="ev-crear__ayuda">Vigente hasta el {dia(planHasta)}.</p>}
                {puedeContratar && renovable(p, planHasta) && (
                  <Button
                    variant="accent"
                    icon="arrow-repeat"
                    block
                    loading={contratando}
                    onClick={() => onSuscribirse?.(p.clave)}
                  >
                    Renovar un mes más por {pesos(p.precio_clp)}
                  </Button>
                )}
              </>
            ) : puedeContratar ? (
              <>
                {/* Venció: la cuenta volvió al gratuito y la fecha se quedó para
                    decirlo. Sin esta línea, alguien que pagó el mes pasado vería
                    «Contratar» sin saber qué pasó con su plan. */}
                {planHasta && <p className="ev-crear__ayuda">Tu plan venció el {dia(planHasta)}.</p>}
                <Button
                  variant="accent"
                  icon="credit-card"
                  block
                  loading={contratando}
                  onClick={() => onSuscribirse?.(p.clave)}
                >
                  Contratar por {pesos(p.precio_clp)} al mes
                </Button>
              </>
            ) : (
              <p className="ev-crear__ayuda">
                Para contratar un plan primero tienes que ser organizador acreditado.
              </p>
            )
          )}
          {p.periodo === 'evento' && onPromocionar && planActual !== 'productora' && (
            <Button variant="outline" icon="megaphone" block onClick={onPromocionar}>
              Elegir un evento para promocionar
            </Button>
          )}
        </section>
      ))}

      {aviso && (
        <p className="ev-resenas__aviso" role="alert">
          <i className="bi bi-exclamation-triangle" aria-hidden="true" />
          <span>{aviso}</span>
        </p>
      )}

      <p className="ev-eval__limite">
        <strong>Los pagos se hacen con Webpay Plus.</strong> Esta versión usa un
        simulador del ambiente de pruebas de Transbank: no se cobra nada y solo
        acepta tarjetas de prueba.
      </p>
    </div>
  </>
)

export default Planes
