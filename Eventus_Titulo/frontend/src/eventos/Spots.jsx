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
 * Geometría de tira baja pegada al borde inferior, no de ficha lateral: lo que
 * falta por decidir se decide mirando el mapa, así que la tarjeta lo deja a la
 * vista.
 *
 * ------------------------------------------------------------------------
 * Reescrita después de que Daniel la usara, y en qué se equivocaba
 * ------------------------------------------------------------------------
 * La primera versión enseñaba el desglose del modelo —barras con cuánto aporta
 * cada grupo de variables— y su veredicto fue el correcto: *«no me dice nada; si
 * yo fuera a publicar un evento, esto no me convence»*. El problema no era el
 * dato sino a quién le hablaba: **eso es la explicación para el informe, no para
 * quien tiene que decidir dónde pone su feria**.
 *
 * Lo que convence a un organizador son hechos comprobables sobre el sitio —
 * cuántos eventos como el suyo se hicieron ahí, cómo los calificaron, con qué se
 * va a cruzar esa semana— y un rango de gente en vez de un número. Las barras
 * siguen estando, debajo de «cómo se calcula esto», porque para defender el
 * trabajo hacen falta; pero dejan de ser lo primero que se lee.
 *
 * Y la categoría pasó de ser un filtro heredado del mapa a ser **la primera
 * pregunta**. Su objeción: *«si me dedico a la comida y me recomiendas el Teatro
 * Nescafé, no me sirve»*. Sin categoría lo que se contestaba era el promedio de
 * todas juntas, y ahí la señal se cancela.
 */

/* Un mando de pasos. Sin deslizadores: un deslizador promete una precisión que
   este modelo no tiene, y los pasos se prueban uno a uno. */
const Mando = ({ titulo, opciones, puesta, onElegir, obligatorio = false }) => (
  <div className="ev-spots__mando">
    <span className="ev-spots__mando-titulo">{titulo}</span>
    <div className="ev-spots__mando-pasos">
      {opciones.map((o) => (
        <button
          key={o.clave}
          type="button"
          className={`ev-spots__paso${puesta === o.clave ? ' ev-spots__paso--puesto' : ''}`}
          aria-pressed={puesta === o.clave}
          onClick={() => onElegir(puesta === o.clave && !obligatorio ? null : o.clave)}
        >
          {o.titulo}
        </button>
      ))}
    </div>
  </div>
)

/*
 * Cuánto aporta cada cosa, en personas. No es lo primero que se lee —va detrás
 * de «cómo se calcula esto»— pero sigue siendo lo que hace defendible la
 * función: un número solo no se puede discutir, y cinco barras con su cifra se
 * comprueban una a una contra el histórico.
 */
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
              zona cualquiera de la ciudad
            </span>
          </li>
        )
      })}
    </ul>
  )
}

/** Los hechos del sitio, en frases que un organizador pueda comprobar. */
const Hechos = ({ candidato, categoria }) => {
  const deLaCategoria = categoria ? ` de ${categoria}` : ''
  const hechos = [
    {
      icono: 'clock-history',
      texto: `${candidato.antecedentes} ${
        candidato.antecedentes === 1 ? 'evento' : 'eventos'
      }${deLaCategoria} de este tamaño se hicieron acá`,
    },
  ]
  if (candidato.nota) {
    hechos.push({
      icono: candidato.nota >= 4 ? 'star-fill' : 'star-half',
      texto: `los que fueron los calificaron ${candidato.nota} de 5`,
      flojo: candidato.nota < 3.5,
    })
  } else {
    hechos.push({ icono: 'star', texto: 'todavía nadie los ha reseñado', flojo: true })
  }
  hechos.push(
    candidato.competencia > 0
      ? {
          icono: 'calendar-week',
          texto: `esa semana ya hay ${candidato.competencia}${deLaCategoria} cerca`,
          flojo: true,
        }
      : { icono: 'calendar-check', texto: `esa semana no hay nada${deLaCategoria} cerca` },
  )
  return (
    <ul className="ev-spots__desglose">
      {hechos.map((h) => (
        <li key={h.texto}>
          <span className="ev-spots__desglose-dice">
            <i className={`bi bi-${h.icono}`} aria-hidden="true" />{' '}
            {h.flojo ? <em>{h.texto}</em> : h.texto}
          </span>
        </li>
      ))}
    </ul>
  )
}

const Spots = ({
  // La categoría es **la pregunta**, no un filtro. Llega la lista entera para
  // poder preguntarla aquí, y el id elegido para saber qué está puesto. Es el
  // mismo estado que la tira de filtros del mapa: dos controles para lo mismo se
  // contradicen el día que alguien toque uno y no el otro.
  categorias = [],
  categoriaId,
  onCategoria,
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
  onVerEnElMapa,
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
  const nombreCategoria = categorias.find((c) => String(c.id) === String(categoriaId))?.name ?? null
  const faltaCategoria = estado === 'falta_categoria' || !categoriaId
  const sinHistoria = estado === 'sin_historia'
  const avisos = elegido?.porque?.filter((r) => r.startsWith('ojo:')) ?? []

  return (
    <>
      <div className="ev-spots__cabecera">
        <div>
          <p className="ev-spots__titulo">
            {elegido ? (
              <>
                <span className="ev-spots__numero">{elegido.posicion}</span>
                {elegido.nombre}
              </>
            ) : (
              <>Dónde publicar{nombreCategoria ? ` · ${nombreCategoria}` : ''}</>
            )}
          </p>
          {elegido ? (
            /*
              La cifra, en el idioma de quien pregunta y con su rango. Un número
              solo promete una precisión que no existe: quien lea «24» va a
              planificar para 24. El rango sale de los errores que el modelo
              cometió sobre meses que no había visto.
            */
            <p className="ev-spots__ayuda">
              {elegido.intervalo ? (
                <>
                  Acá suelen interesarse{' '}
                  <strong>
                    entre {elegido.intervalo.desde} y {elegido.intervalo.hasta} personas
                  </strong>{' '}
                  en la primera semana.
                </>
              ) : (
                <>Puesto {elegido.posicion} de {candidatos.length} por lo que ya pasó acá.</>
              )}
              {elegido.entorno && ' No hay un recinto que se repita en esta zona, así que el punto es su centro.'}
            </p>
          ) : (
            !faltaCategoria &&
            candidatos.length > 0 && (
              <p className="ev-spots__ayuda">
                Toca una zona para ver por qué está donde está.
              </p>
            )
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
        {/*
          La categoría, primero y siempre a la vista. Es la pregunta que hace que
          la respuesta signifique algo: lo que funciona en una zona depende de
          qué se hace ahí, y promediando todas las categorías lo único que queda
          es dónde hay más gente.
        */}
        <Mando
          titulo="¿De qué es tu evento?"
          opciones={categorias.map((c) => ({ clave: String(c.id), titulo: c.name }))}
          puesta={categoriaId ? String(categoriaId) : null}
          onElegir={(v) => onCategoria(v)}
          obligatorio
        />

        {error ? (
          <p className="ev-spots__nada">
            <i className="bi bi-exclamation-triangle" aria-hidden="true" />
            No se pudo consultar el recomendador. {error}
          </p>
        ) : faltaCategoria ? (
          <p className="ev-spots__nada">
            <i className="bi bi-arrow-up" aria-hidden="true" />
            Elige arriba de qué es tu evento. Lo que funciona en una zona depende de la categoría:
            una plaza que llena una feria de comida puede estar vacía para un concierto.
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
                Todavía no se han hecho eventos de {nombreCategoria} en la ciudad, así que no hay
                con qué comparar. En cuanto haya algunos, esto empieza a servir.
              </>
            ) : (
              <>
                No hay {MINIMO_ANTECEDENTES} eventos de {nombreCategoria} de este tamaño en ninguna
                zona. Prueba con otro tamaño de público.
              </>
            )}
          </p>
        ) : !elegido ? (
          <ol className="ev-spots__lista">
            {candidatos.map((c) => (
              <li key={c.celda.clave}>
                <button type="button" className="ev-spots__candidato" onClick={() => onElegir(c)}>
                  <span className="ev-spots__numero">{c.posicion}</span>
                  <span className="ev-spots__candidato-cuerpo">
                    <span className="ev-spots__candidato-nombre">{c.nombre}</span>
                    <span className="ev-spots__candidato-meta">
                      {c.antecedentes} antes
                      {c.nota ? ` · ${c.nota} de 5` : ' · sin reseñas'}
                      {c.competencia > 0 ? ` · ${c.competencia} esa semana` : ''}
                    </span>
                  </span>
                  <span className="ev-spots__puntos">
                    {c.intervalo ? `${c.intervalo.desde}-${c.intervalo.hasta}` : c.puntos}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        ) : (
          <div className="ev-spots__detalle">
            <Hechos candidato={elegido} categoria={nombreCategoria} />

            {/* El contrapeso. Sin esta frase la pantalla solo sabe felicitar, y
                algo que nunca dice qué le falta no se distingue de un anuncio. */}
            {avisos.map((r) => (
              <p className="ev-spots__contrapeso" key={r}>
                <i className="bi bi-info-circle" aria-hidden="true" />
                {r.replace(/^ojo:\s*/, '')}
              </p>
            ))}

            <div className="ev-spots__acciones">
              <Button variant="ghost" size="sm" onClick={() => onElegir(null)}>
                Ver las {candidatos.length}
              </Button>
              {/* Llevar el mapa hasta ahí **sin** comprometerse a nada. Antes,
                  la única forma de mirar de cerca una zona era pulsar «usar este
                  punto», o sea decidir antes de haber mirado. */}
              <Button
                variant="ghost"
                size="sm"
                icon="geo-alt"
                onClick={() => onVerEnElMapa?.(elegido)}
              >
                Ver en el mapa
              </Button>
              <Button
                variant="accent"
                size="sm"
                icon="plus-circle"
                onClick={() => onUsarEstePunto?.(elegido)}
              >
                Crear evento acá
              </Button>
            </div>

            {/*
              El desglose del modelo, debajo y plegado. Es lo que hace defendible
              la función y **no** es lo que hace falta para decidir: quien está
              eligiendo dónde poner su feria necesita los hechos de arriba. Esto
              está para quien pregunta de dónde salen.
            */}
            <details className="ev-spots__sostiene">
              <summary>Cómo se calcula esto</summary>
              <div className="ev-spots__sostiene-lista">
                <Desglose partes={elegido.partes} />
                {!elegido.partes && (
                  <p className="ev-spots__ayuda">
                    Sin el modelo entrenado, el orden sale de la puntuación de tres términos.
                  </p>
                )}
              </div>
            </details>
          </div>
        )}

        <div className="ev-spots__mandos">
          <Mando titulo="Público" opciones={ESCALAS} puesta={escala} onElegir={onEscala} obligatorio />
          <Mando titulo="Franja" opciones={FRANJAS} puesta={franja} onElegir={onFranja} />
        </div>

        {/*
          Con qué está alimentado, siempre visible. Es la diferencia entre una
          función defendible y una sospechosa, y es la primera pregunta que va a
          hacer un profesor. El rótulo del histórico sembrado va aquí y no en una
          nota al pie: si hay que buscarlo, no cuenta como haberlo dicho.
        */}
        {alimentadoCon && (
          <p className="ev-spots__fuente">
            <strong>Esto no predice cuánta gente irá.</strong> Ordena zonas por lo que ya pasó en
            ellas: {alimentadoCon.eventos} eventos en {alimentadoCon.celdas} zonas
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
                  El modelo se equivoca en {modelo.mae.toFixed(1)} personas de media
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
          .filter((a) => !a.startsWith(String(sinEvidencia)) && !a.startsWith('Elige de qué'))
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
