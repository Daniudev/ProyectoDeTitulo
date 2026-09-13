import Badge from '../ui/Badge'
import Button from '../ui/Button'
import { ESCALAS, FRANJAS, MINIMO_ANTECEDENTES } from './spots'

/**
 * La leyenda del recomendador de zonas.
 *
 * **El mapa lleva el dónde; esto lleva el por qué y el orden; y son una sola
 * selección.** Elegir en el mapa resalta aquí y elegir aquí resalta allí. Sin
 * eso, el mapa sería decoración de una lista y la lista sería el producto, y en
 * ese caso la única ventaja de Eventus —que el mapa ya está ahí— se tiraría a la
 * basura.
 *
 * Geometría de tira baja y ancha pegada al borde inferior, no de ficha lateral:
 * lo que falta por decidir se decide mirando el mapa, así que la tarjeta lo deja
 * a la vista. Una ficha de 360 px taparía justo la mitad de la ciudad sobre la
 * que se está opinando.
 *
 * ------------------------------------------------------------------------
 * Qué cambió respecto del prototipo
 * ------------------------------------------------------------------------
 * El desglose ya no son tres términos fijos con sus pesos —40 % actividad, 40 %
 * valoración, −20 % competencia— porque **la puntuación ya no es una suma**.
 * Detrás hay un modelo entrenado, y a un modelo no se le pueden pedir los pesos
 * de una fórmula que no tiene.
 *
 * Lo que se enseña en su lugar sale de una ablación: el servidor predice, vuelve
 * a predecir poniendo cada grupo de variables «en lo normal de la ciudad», y la
 * diferencia es lo que ese grupo aporta **a esta zona**. Se lee igual de bien
 * —una barra y una frase— y encima puede ser negativa, que es lo que permite
 * enseñar el caso incómodo: una zona que sale primera **a pesar de** su
 * valoración.
 */

/* Un mando de tres pasos. Sin deslizadores: un deslizador promete una precisión
   que este modelo no tiene, y tres pasos se prueban uno a uno. */
const Mando = ({ titulo, opciones, puesta, onElegir }) => (
  <div className="ev-spots__mando">
    <span className="ev-spots__mando-titulo">{titulo}</span>
    <div className="ev-spots__mando-pasos">
      {opciones.map((o) => (
        <button
          key={o.clave}
          type="button"
          className={`ev-spots__paso${puesta === o.clave ? ' ev-spots__paso--puesto' : ''}`}
          aria-pressed={puesta === o.clave}
          onClick={() => onElegir(puesta === o.clave ? null : o.clave)}
        >
          {o.titulo}
        </button>
      ))}
    </div>
  </div>
)

/* Cuánto aporta cada cosa, en personas. **Es la pieza que hace defendible todo
   esto**: un número solo no se puede discutir, y cinco barras con su frase se
   pueden comprobar una a una contra el histórico. */
const Desglose = ({ partes }) => {
  const entradas = Object.entries(partes ?? {})
  if (!entradas.length) return null
  return (
    <ul className="ev-spots__desglose">
      {entradas.map(([clave, p]) => {
        const resta = p.aporta < 0
        return (
          <li key={clave}>
            <span className="ev-spots__desglose-titulo">
              {p.titulo}
              <span className="ev-spots__desglose-peso">
                {resta ? '−' : '+'}
                {Math.abs(p.aporta).toFixed(1)}
              </span>
            </span>
            <span className="ev-spots__barra">
              <span
                className={`ev-spots__barra-relleno${resta ? ' ev-spots__barra-relleno--resta' : ''}`}
                style={{ width: `${Math.round((p.fraccion ?? 0) * 100)}%` }}
              />
            </span>
            <span className="ev-spots__desglose-dice">
              {resta ? 'le resta' : 'le suma'} {Math.abs(p.aporta).toFixed(1)} personas frente a una
              zona cualquiera
            </span>
          </li>
        )
      })}
    </ul>
  )
}

const Spots = ({
  // El **nombre** de la categoría, que es lo que guarda la tira de filtros del
  // mapa. Se reutiliza esa tira en vez de tener un mando propio: dos controles
  // para lo mismo se contradicen el día que alguien toque uno y no el otro.
  categoria,
  franja,
  escala,
  onFranja,
  onEscala,
  resultado,
  cargando = false,
  error = null,
  elegido,
  onElegir,
  verElAno,
  onVerElAno,
  onUsarEstePunto,
  onCerrar,
}) => {
  const {
    candidatos = [],
    sinEvidencia = 0,
    alimentadoCon,
    estado,
    modelo,
    advertencias = [],
  } = resultado ?? {}
  const nombreCategoria = categoria && categoria !== 'Todos' ? categoria : null
  const sinHistoria = estado === 'sin_historia'

  return (
    <>
      <div className="ev-spots__cabecera">
        <div>
          <p className="ev-spots__titulo">
            {elegido ? (
              <>
                <span className="ev-spots__numero">{elegido.posicion}</span>
                {elegido.nombre}
                <span className="ev-spots__puntos">{elegido.puntos}</span>
              </>
            ) : (
              <>Dónde publicar{nombreCategoria ? ` · ${nombreCategoria}` : ''}</>
            )}
          </p>
          {elegido?.entorno && (
            <p className="ev-spots__ayuda">
              No hay un recinto que se repita en esta zona, así que el punto es su centro.
            </p>
          )}
        </div>
        <div className="ev-spots__cabecera-acciones">
          <button
            type="button"
            className={`ev-spots__interruptor${verElAno ? ' ev-spots__interruptor--puesto' : ''}`}
            aria-pressed={verElAno}
            onClick={onVerElAno}
          >
            <i className="bi bi-grid-3x3" aria-hidden="true" />
            Ver el año
          </button>
          <button
            type="button"
            className="va__ficha-cerrar"
            onClick={onCerrar}
            aria-label="Salir de «dónde publicar»"
          >
            <i className="bi bi-x-lg" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="ev-spots__cuerpo">
        {error ? (
          <p className="ev-spots__nada">
            <i className="bi bi-exclamation-triangle" aria-hidden="true" />
            No se pudo consultar el recomendador. {error}
          </p>
        ) : cargando && !candidatos.length ? (
          <p className="ev-spots__ayuda">Mirando lo que ya pasó en la ciudad…</p>
        ) : candidatos.length === 0 ? (
          /*
            El estado que más credibilidad da de toda la función. Pasa de verdad:
            con Negocios o Educación no hay un solo evento anterior en la ciudad,
            así que no hay con qué recomendar, y **decirlo vale más que rellenar
            cinco puestos con ruido**. Un recomendador que siempre tiene cinco
            respuestas no está recomendando, está listando.
          */
          <p className="ev-spots__nada">
            <i className="bi bi-question-circle" aria-hidden="true" />
            {sinHistoria ? (
              <>
                No hay historia de {nombreCategoria ?? 'esta categoría'} en la ciudad todavía, así
                que no se puede decir dónde conviene.
              </>
            ) : (
              <>
                No hay historia suficiente para recomendar
                {nombreCategoria ? ` en ${nombreCategoria}` : ''}. Hacen falta al menos{' '}
                {MINIMO_ANTECEDENTES} eventos anteriores en una misma zona, y con estos mandos no
                los hay.
              </>
            )}
          </p>
        ) : (
          <>
            {!elegido && (
              <ol className="ev-spots__lista">
                {candidatos.map((c) => (
                  <li key={c.celda.clave}>
                    <button type="button" className="ev-spots__candidato" onClick={() => onElegir(c)}>
                      <span className="ev-spots__numero">{c.posicion}</span>
                      <span className="ev-spots__candidato-cuerpo">
                        <span className="ev-spots__candidato-nombre">{c.nombre}</span>
                        <span className="ev-spots__candidato-meta">
                          {c.antecedentes} {c.antecedentes === 1 ? 'evento' : 'eventos'} antes
                          {c.nota ? ` · nota ${c.nota}` : ''}
                          {c.competencia > 0 ? ` · ${c.competencia} cerca esta semana` : ''}
                        </span>
                      </span>
                      <span className="ev-spots__puntos">{c.puntos}</span>
                    </button>
                  </li>
                ))}
              </ol>
            )}

            {elegido && (
              <div className="ev-spots__detalle">
                <Desglose partes={elegido.partes} />

                {/* El contrapeso. Sin esta frase la pantalla solo sabe felicitar,
                    y algo que nunca dice qué le falta no se distingue de un
                    anuncio. Aquí sale del servidor: es el aviso de que a una zona
                    llega más gente pero no necesariamente lo pasa mejor. */}
                {elegido.porque
                  ?.filter((r) => r.startsWith('ojo:'))
                  .map((r) => (
                    <p className="ev-spots__contrapeso" key={r}>
                      <i className="bi bi-info-circle" aria-hidden="true" />
                      {r.replace(/^ojo:\s*/, '')}
                    </p>
                  ))}

                <details className="ev-spots__sostiene">
                  <summary>Qué sostiene esto</summary>
                  <div className="ev-spots__sostiene-lista">
                    <ul className="ev-spots__desglose">
                      {elegido.porque
                        ?.filter((r) => !r.startsWith('ojo:'))
                        .map((r) => (
                          <li key={r}>
                            <span className="ev-spots__desglose-dice">{r}</span>
                          </li>
                        ))}
                    </ul>
                  </div>
                </details>

                <div className="ev-spots__acciones">
                  <Button variant="ghost" size="sm" onClick={() => onElegir(null)}>
                    Ver los {candidatos.length}
                  </Button>
                  <Button
                    variant="accent"
                    size="sm"
                    icon="plus-circle"
                    onClick={() => onUsarEstePunto?.(elegido)}
                  >
                    Usar este punto
                  </Button>
                </div>
              </div>
            )}
          </>
        )}

        <div className="ev-spots__mandos">
          <Mando titulo="Franja" opciones={FRANJAS} puesta={franja} onElegir={onFranja} />
          <Mando titulo="Público" opciones={ESCALAS} puesta={escala} onElegir={onEscala} />
        </div>

        {/*
          Con qué está alimentado, siempre visible. Es la diferencia entre una
          función defendible y una sospechosa, y es la primera pregunta que va a
          hacer un profesor. El rótulo del histórico sembrado va aquí y no en una
          nota al pie: si hay que buscarlo, no cuenta como haberlo dicho.
        */}
        {alimentadoCon && (
          <p className="ev-spots__fuente">
            <strong>Esto no predice asistencia.</strong> Ordena zonas por lo que ya pasó en ellas:{' '}
            {alimentadoCon.eventos} eventos en {alimentadoCon.celdas} zonas
            {sinEvidencia > 0 &&
              `, de las cuales ${sinEvidencia} no opinan por tener menos de ${MINIMO_ANTECEDENTES}`}
            .{' '}
            {estado === 'heuristica' ? (
              <Badge variant="warning" icon="exclamation-triangle">
                Sin el modelo entrenado: puntuación de tres términos
              </Badge>
            ) : (
              modelo?.mae && (
                <Badge variant="neutral" icon="cpu">
                  Modelo {modelo.familia}: se equivoca en {modelo.mae.toFixed(1)} personas de media
                </Badge>
              )
            )}
            {alimentadoCon.sinteticos > 0 && (
              <Badge variant="neutral" icon="cone-striped">
                {alimentadoCon.sinteticos} sembrados para el prototipo · {alimentadoCon.reales}{' '}
                reales
              </Badge>
            )}
          </p>
        )}

        {advertencias
          .filter((a) => !a.startsWith(String(sinEvidencia)))
          .map((a) => (
            <p className="ev-spots__ayuda" key={a}>
              {a}
            </p>
          ))}
      </div>
    </>
  )
}

export default Spots
