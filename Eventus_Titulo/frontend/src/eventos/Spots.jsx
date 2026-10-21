import Button from '../ui/Button'
import { aspectosDeResenas } from './aspectos'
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

/** Un mes y un año, como se dice en Chile: «dic 2024». */
const mesYAno = (iso) => {
  if (!iso) return null
  const d = new Date(`${iso}T12:00:00`)
  return Number.isNaN(d.getTime())
    ? null
    : d.toLocaleDateString('es-CL', { month: 'short', year: 'numeric' })
}

/**
 * Los hechos del sitio, en frases que un organizador pueda comprobar.
 *
 * Cada uno lleva una segunda línea con el dato que lo hace verificable: «29
 * eventos acá» es cierto y no se puede comprobar; «29 eventos, desde dic 2024,
 * sobre todo en el Parque O'Higgins» se puede ir a buscar. Esa es la diferencia
 * entre un dato y una afirmación.
 */
const Hechos = ({ candidato, categoria, conFecha }) => {
  const de = categoria ? ` de ${categoria}` : ''
  const sostiene = candidato.sostiene ?? {}
  const desde = mesYAno(sostiene.desde)
  const principal = sostiene.lugares?.[0]
  const hechos = []

  hechos.push({
    icono: 'clock-history',
    texto: `${candidato.antecedentes} ${
      candidato.antecedentes === 1 ? 'evento' : 'eventos'
    }${de} de este tamaño se hicieron acá`,
    detalle: [
      desde && `desde ${desde}`,
      principal &&
        (sostiene.lugares.length === 1
          ? `todos en ${principal.nombre}`
          : `${principal.cuantos} en ${principal.nombre}`),
    ]
      .filter(Boolean)
      .join(' · '),
  })

  if (candidato.nota) {
    hechos.push({
      icono: candidato.nota >= 4 ? 'star-fill' : 'star-half',
      texto: `quienes fueron los calificaron con ${candidato.nota} de 5`,
      detalle: sostiene.con_nota
        ? `${sostiene.con_nota} de los ${candidato.antecedentes} tienen calificación`
        : null,
      flojo: candidato.nota < 3.5,
    })
  } else {
    hechos.push({
      icono: 'star',
      texto: 'todavía nadie los ha calificado',
      detalle: 'sin calificaciones no se puede saber si funcionaron',
      flojo: true,
    })
  }

  /*
   * La competencia solo se dice si hay fecha, y esto lo cazó Daniel usándola.
   *
   * Antes decía «esa semana no hay otros eventos de Arte y Cultura cerca» sin
   * que nadie hubiera dicho cuándo era el evento: el servidor usaba **hoy**. Su
   * pregunta fue la correcta —«¿cómo sabe cuándo haré el evento?»— y la
   * respuesta es que no lo sabía. Una afirmación sobre una semana concreta, sin
   * semana concreta, no es una afirmación.
   */
  if (conFecha) {
    hechos.push(
      candidato.competencia > 0
        ? {
            icono: 'calendar-week',
            texto:
              candidato.competencia === 1
                ? `esa semana ya hay otro evento${de} cerca`
                : `esa semana ya hay otros ${candidato.competencia} eventos${de} cerca`,
            detalle: 'competirías por el mismo público',
            flojo: true,
          }
        : {
            icono: 'calendar-check',
            texto: `esa semana no hay otros eventos${de} cerca`,
            detalle: 'tendrías el público de la zona para ti',
          },
    )
  } else {
    hechos.push({
      icono: 'calendar-plus',
      texto: 'elige el día para saber con quién competirías',
      detalle: 'y para que la cifra sea la de ese mes y no la de uno cualquiera',
      flojo: true,
    })
  }

  return (
    <ul className="ev-spots__hechos">
      {hechos.map((h) => (
        <li className={`ev-spots__hecho${h.flojo ? ' ev-spots__hecho--flojo' : ''}`} key={h.texto}>
          <i className={`bi bi-${h.icono}`} aria-hidden="true" />
          <span>{h.texto}</span>
          {h.detalle && <span className="ev-spots__hecho-detalle">{h.detalle}</span>}
        </li>
      ))}
    </ul>
  )
}

/**
 * Lo que escribió la gente, agrupado por tema y **citado literal**.
 *
 * Es la pregunta siguiente a «dónde publicar», y la que convierte esto en algo
 * por lo que un organizador pagaría: una nota de 3,1 no dice si el problema fue
 * el sonido, la comida o que no había dónde estacionar, y esas tres se arreglan
 * de forma distinta.
 *
 * El resumen **cita, no redacta**. Un texto generado podría poner en boca de
 * alguien algo que no dijo, y esto es un producto sobre la reputación de
 * terceros. Corre `aspectos.js`, que ya existía y que sabe callarse: con menos
 * de cinco reseñas no resume, porque «filas largas ×1» no es un tema que se
 * repite, es la frase de una persona con un gráfico encima.
 */
const CUANTOS_TEMAS = 3

const QueDijoLaGente = ({ resenas }) => {
  if (!resenas) return null
  const { leidas, suficientes, aspectos } = aspectosDeResenas(resenas.resenas ?? [])

  if (!leidas) {
    return (
      <p className="ev-spots__hecho-detalle">
        <i className="bi bi-chat-left-text" aria-hidden="true" /> Todavía nadie ha escrito una
        reseña de los eventos de esta zona.
      </p>
    )
  }
  if (!suficientes || !aspectos.length) {
    return (
      <p className="ev-spots__hecho-detalle">
        <i className="bi bi-chat-left-text" aria-hidden="true" /> Solo hay {leidas}{' '}
        {leidas === 1 ? 'reseña escrita' : 'reseñas escritas'}: son pocas para sacar conclusiones.
      </p>
    )
  }

  return (
    <>
      {aspectos.slice(0, CUANTOS_TEMAS).map((a) => {
        // Se cita lo que más se repite, y si predomina lo negativo se cita eso:
        // es lo accionable. Felicitar es fácil; decir qué arreglar es el valor.
        const negativo = a.negativas > a.positivas
        const cita =
          a.citas.find((c) => (negativo ? c.polaridad < 0 : c.polaridad > 0)) ?? a.citas[0]
        return (
          <div className="ev-spots__aspecto" key={a.aspecto}>
            <span className="ev-spots__aspecto-titulo">
              {a.aspecto}
              <span
                className={`ev-spots__aspecto-cuenta${negativo ? ' ev-spots__aspecto-cuenta--flojo' : ''}`}
              >
                {a.menciones} {a.menciones === 1 ? 'mención' : 'menciones'}
                {a.negativas > 0 && ` · ${a.negativas} en contra`}
              </span>
            </span>
            {cita && <p className="ev-spots__cita">«{cita.texto}»</p>}
          </div>
        )
      })}
      <p className="ev-spots__hecho-detalle">
        Leídas {leidas} reseñas de {resenas.eventos} eventos de esta zona
        {resenas.mezclada && ', de cualquier tipo: de los de tu categoría todavía hay pocos'}.
      </p>
    </>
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
  fecha,
  onFecha,
  franja,
  escala,
  onFranja,
  onEscala,
  resultado,
  resenasDeLaZona = null,
  cargandoResenas = false,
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
  const { candidatos = [], sinEvidencia = 0, estado, advertencias = [] } = resultado ?? {}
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
                  en la primera semana{fecha ? '' : ', en un mes cualquiera'}.
                </>
              ) : (
                <>
                  Puesto {elegido.posicion} de {candidatos.length} por lo que ya pasó acá.
                </>
              )}
              {elegido.entorno &&
                ' No hay un recinto que se repita en esta zona, así que el punto es su centro.'}
            </p>
          ) : (
            !faltaCategoria &&
            candidatos.length > 0 && (
              <p className="ev-spots__ayuda">Toca una zona para ver por qué está donde está.</p>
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
            <div className="ev-spots__bloque">
              <span className="ev-spots__mando-titulo">Lo que ya pasó acá</span>
              <Hechos candidato={elegido} categoria={nombreCategoria} conFecha={Boolean(fecha)} />
              {/* El contrapeso. Sin esta frase la pantalla solo sabe felicitar,
                  y algo que nunca dice qué le falta no se distingue de un
                  anuncio. */}
              {avisos.map((r) => (
                <p className="ev-spots__contrapeso" key={r}>
                  <i className="bi bi-info-circle" aria-hidden="true" />
                  {r.replace(/^ojo:\s*/, '')}
                </p>
              ))}
            </div>

            <div className="ev-spots__bloque">
              <span className="ev-spots__mando-titulo">Lo que dijo la gente</span>
              {cargandoResenas ? (
                <p className="ev-spots__hecho-detalle">Leyendo las reseñas de la zona…</p>
              ) : (
                <QueDijoLaGente resenas={resenasDeLaZona} />
              )}
            </div>

            <div className="ev-spots__acciones">
              <div className="ev-spots__acciones-izquierda">
                {/* «Ver las 5» no se entendía como volver, y con razón: enseñaba
                    un número donde hacía falta una dirección. Una flecha y la
                    palabra, que es lo que la gente busca cuando quiere salir de
                    un detalle. */}
                <Button
                  variant="outline"
                  size="sm"
                  icon="arrow-left"
                  onClick={() => onElegir(null)}
                >
                  Volver
                </Button>
                {/* Solo el icono: es una acción secundaria y el texto competía
                    con el botón que de verdad importa. */}
                <Button
                  variant="outline"
                  size="sm"
                  icon="crosshair"
                  aria-label="Centrar el mapa en esta zona"
                  title="Centrar el mapa acá"
                  onClick={() => onVerEnElMapa?.(elegido)}
                />
              </div>
              <Button
                variant="accent"
                size="sm"
                icon="plus-circle"
                onClick={() => onUsarEstePunto?.(elegido)}
              >
                Crear evento acá
              </Button>
            </div>
          </div>
        )}

        <div className="ev-spots__mandos">
          {/*
            El día. Es un mando como los otros aunque no sea de tres pasos: la
            estacionalidad entra en la predicción —una feria en diciembre no es
            la misma que en septiembre— y sin fecha no se puede decir con quién
            competirías. Sin poner nada se contesta igual, avisando de que la
            cifra es la de un mes cualquiera.
          */}
          <div className="ev-spots__mando">
            <span className="ev-spots__mando-titulo">¿Qué día?</span>
            <input
              type="date"
              id="ev-spots-fecha"
              className={`ev-spots__fecha${fecha ? '' : ' ev-spots__fecha--vacia'}`}
              value={fecha ?? ''}
              min={new Date().toISOString().slice(0, 10)}
              onChange={(e) => onFecha?.(e.target.value || null)}
              aria-label="Día del evento"
            />
          </div>
          <Mando
            titulo="Público"
            opciones={ESCALAS}
            puesta={escala}
            onElegir={onEscala}
            obligatorio
          />
          <Mando titulo="Franja" opciones={FRANJAS} puesta={franja} onElegir={onFranja} />
        </div>

        {/*
          Lo que hay que decir, y solo eso.
          ------------------------------------------------------------------
          Antes acá iba con cuántos eventos está alimentado, cuánto se equivoca
          el modelo y cuántos datos son sembrados. Daniel lo probó y su veredicto
          es el correcto: **a un organizador no le sirve ninguna de las tres**.
          Son la ficha técnica del trabajo, no información de producto, y en esta
          tarjeta solo compiten con lo que sí hay que leer.

          No se perdieron: `GET /api/analytics/modelo` las sirve enteras —la
          versión, la semilla, el error medio y la tabla de baselines— y es lo
          que se abre para defender el trabajo. Lo que cambia es a quién se le
          enseñan.

          Lo que sí queda son las dos frases que evitan que alguien lea esto como
          una promesa.
        */}
        {!faltaCategoria && (
          <p className="ev-spots__fuente">
            <strong>Esto no garantiza que la gente asista.</strong> La recomendación se arma con los
            eventos que ya se hicieron y se evaluaron dentro de Eventus: dice dónde ha funcionado
            antes algo parecido a lo tuyo, no lo que va a pasar con lo tuyo.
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
