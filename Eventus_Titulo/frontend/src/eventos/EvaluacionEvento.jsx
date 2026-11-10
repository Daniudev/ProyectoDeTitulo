import Badge from '../ui/Badge'
import Estrellas from './Estrellas'
import { cuando, haceCuanto, nota as formatoDeNota, yaPaso } from './formato'
import { preguntasRepetidas } from './preguntas'
import { completitud } from './publicacion'

/**
 * Un evento visto por su dueño.
 *
 * **No es la ficha pública con datos extra.** La ficha contesta «¿voy o no
 * voy?» a un desconocido; esto contesta «¿cómo va lo mío?» a quien lo publicó,
 * y son dos preguntas tan distintas que compartir pantalla las estropearía las
 * dos.
 *
 * Vive aquí y no en el panel a propósito. La evaluación es **por evento**, y el
 * evento ya tiene una pantalla propia: meter una columna de «cómo fue cada uno»
 * dentro del panel habría convertido el panel en el tablero de columnas que
 * este proyecto rechazó, y además habría duplicado la cabecera del evento.
 *
 * ------------------------------------------------------------------------
 * Dos casos, y no son el mismo con menos datos
 * ------------------------------------------------------------------------
 *
 *  - **Ya ocurrió → «Qué dejó».** Hay resultado: nota, lo que se repite en las
 *    reseñas, el interés que tuvo y las preguntas que quedaron sin contestar.
 *  - **Está por ocurrir → «Cómo va».** No hay resultado y la pantalla no
 *    finge tenerlo: habla de **marcha** y de **trabajo pendiente**. Cuánto
 *    falta, cuánto interés lleva, qué le falta a la publicación, qué le han
 *    preguntado y con qué compite.
 *
 * Lo que **no** hay en ninguno de los dos: asistentes, entradas, ingresos ni
 * porcentaje de aforo. No existen, y el aforo declarado no es un denominador
 * fiable —muchos eventos lo dejan en «sin límite»—, así que cualquier fracción
 * con él debajo sería una cifra inventada con aire de dato.
 */

/*
 * Cada cifra lleva pegado el verbo del que sale y la ventana en la que se
 * cuenta. «12 guardados» está mal; «12 guardados desde que lo publicaste, hace
 * 9 días» está bien: sin la ventana, un evento nuevo parece peor que uno viejo
 * y el organizador decide mal por culpa de la pantalla.
 */
const Interes = ({ interes, pasado }) => {
  if (!interes) return null
  const { guardados, dijeronQueVan, diasPublicado } = interes
  const nadie = guardados === 0 && dijeronQueVan === 0

  return (
    <section className="ev-eval__bloque">
      <p className="ev-perfil__bloque-titulo">
        {pasado ? 'Cuánto interés hubo' : 'Cuánto interés tiene'}
      </p>
      {nadie ? (
        // El cero se dice con palabras. Un «0» grande en una tarjeta se lee
        // como un fallo de la pantalla, no como información.
        <p className="ev-eval__vacio">
          Nadie lo guardó
          {pasado ? '.' : ` todavía. Lleva ${diasPublicado} días publicado.`}
        </p>
      ) : (
        <ul className="ev-eval__cifras">
          <li>
            <strong>{guardados.toLocaleString('es-CL')}</strong> lo{' '}
            {guardados === 1 ? 'guardó' : 'guardaron'}
          </li>
          {dijeronQueVan > 0 && (
            <li>
              <strong>{dijeronQueVan.toLocaleString('es-CL')}</strong>{' '}
              {dijeronQueVan === 1 ? 'dijo' : 'dijeron'} que {dijeronQueVan === 1 ? 'iría' : 'irían'}
            </li>
          )}
        </ul>
      )}
      {!nadie && !pasado && (
        <p className="ev-eval__ventana">Desde que lo publicaste, {haceCuanto(interes.publicado)}</p>
      )}
      {/*
        La frase que evita el malentendido más caro de esta pantalla. Guardar no
        es ir, y «interés» no es «asistencia»: si alguien monta la logística de
        su evento con esta cifra como si fuera aforo comprometido, la pantalla le
        habrá hecho daño. Y la escala se dice, porque uno de trescientos no es
        uno de tres millones.
      */}
      <p className="ev-eval__limite">
        Es interés, no asistencia: guardar o decir «voy a ir» no asegura que alguien vaya.
      </p>
    </section>
  )
}

/* Lo que falta por completar. El único bloque que nunca está vacío. */
const Completitud = ({ evento }) => {
  const { faltan, hechas, total, listo } = completitud(evento)

  return (
    <section className="ev-eval__bloque">
      <p className="ev-perfil__bloque-titulo">
        Tu publicación
        <span className="ev-perfil__temas-fuente">
          {hechas.length} de {total}
        </span>
      </p>
      {listo ? (
        <p className="ev-eval__listo">
          <i className="bi bi-check-circle-fill" aria-hidden="true" />
          Está completa.
        </p>
      ) : (
        <ul className="ev-eval__revisiones">
          {faltan.map((f) => (
            <li key={f.clave}>
              <span className="ev-eval__revision-titulo">
                <i className="bi bi-circle" aria-hidden="true" />
                {f.titulo}
              </span>
              <span className="ev-eval__revision-ayuda">{f.ayuda}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/*
 * Las preguntas. No es una métrica de éxito: es **una tarea**. Nadie tiene
 * interés en inflar este número, que es lo que la hace la cifra más fiable de
 * toda la pantalla.
 */
const Preguntas = ({ comentarios, onIr }) => {
  if (comentarios.length === 0) return null
  const sinResponder = comentarios.filter((c) => !c.respuestaDelOrganizador)
  /*
   * Las que se repiten. Es la otra minería honesta: el sentimiento de una
   * pregunta de logística no mide nada, pero **contarlas sí, y es accionable**.
   * «Cinco personas preguntaron por estacionamiento» se arregla escribiéndolo en
   * la descripción, y ahí acaba el problema para siempre.
   */
  const repetidas = preguntasRepetidas(comentarios)

  return (
    <section className="ev-eval__bloque">
      <p className="ev-perfil__bloque-titulo">Preguntas</p>

      {repetidas.length > 0 && (
        <div className="ev-eval__repetidas">
          {repetidas.map((g) => (
            <div className="ev-eval__repetida" key={g.comunes.join('-')}>
              {/* La pregunta de verdad, y cuántas se le parecen. Antes el título
                  eran las palabras compartidas —«preguntaron por puede,
                  ninos»—, que sirven para auditar el agrupado pero no se leen. */}
              <span className="ev-eval__repetida-cita">«{g.ejemplos[0].texto}»</span>
              <span className="ev-eval__repetida-titulo">
                <strong>{g.cuantas}</strong> personas preguntaron algo parecido
              </span>
            </div>
          ))}
          <p className="ev-eval__repetida-ayuda">
            <i className="bi bi-lightbulb" aria-hidden="true" /> Si respondes esto en la descripción,
            deja de preguntarse.
          </p>
        </div>
      )}

      {sinResponder.length === 0 ? (
        <p className="ev-eval__listo">
          <i className="bi bi-check-circle-fill" aria-hidden="true" />
          Contestaste las {comentarios.length}.
        </p>
      ) : (
        <>
          <p className="ev-eval__pendientes">
            <strong>{sinResponder.length}</strong>{' '}
            {sinResponder.length === 1 ? 'pregunta' : 'preguntas'} sin responder
            {sinResponder.length < comentarios.length && ` de ${comentarios.length}`}.
          </p>
          <ul className="ev-eval__preguntas">
            {sinResponder.slice(0, 3).map((c) => (
              <li key={c.id}>«{c.texto}»</li>
            ))}
          </ul>
          {onIr && (
            <button type="button" className="ev-eval__enlace" onClick={onIr}>
              Ir a contestarlas
            </button>
          )}
        </>
      )}
    </section>
  )
}

/*
 * Lo que las reseñas repiten, o el aviso de que son pocas.
 *
 * Por debajo del umbral **no se resume: se cita**. Un aspecto mencionado una vez
 * no es una tendencia, y presentarlo como tal es la clase de número que no
 * sobrevive a que alguien lo mire de cerca. Que el sistema sepa callarse es lo
 * que hace creíble lo que dice cuando habla.
 */
const Aspectos = ({ temas, resenas }) => {
  if (temas.leidas === 0) return null

  return (
    <section className="ev-eval__bloque">
      <p className="ev-perfil__bloque-titulo">
        Lo que dijeron
        <span className="ev-perfil__temas-fuente">
          en {temas.leidas} {temas.leidas === 1 ? 'reseña' : 'reseñas'}
        </span>
      </p>
      {temas.suficientes ? (
        <>
          <div className="ev-perfil__temas-lista">
            {temas.aspectos.map((a) => (
              <Badge
                key={a.aspecto}
                variant={a.negativas > a.positivas ? 'warning' : 'brand'}
                icon={a.negativas > a.positivas ? 'exclamation-triangle' : undefined}
              >
                {a.aspecto}
                <span className="ev-perfil__temas-veces">
                  {a.negativas > a.positivas
                    ? `${a.negativas} de ${a.menciones} lo critican`
                    : `${a.positivas} de ${a.menciones} lo destacan`}
                </span>
              </Badge>
            ))}
          </div>
          {/* El resumen cita, no redacta: se elige una frase de verdad en vez de
              escribir una que nadie dijo. */}
          {temas.aspectos[0]?.citas[0] && (
            <p className="ev-eval__cita">
              «{temas.aspectos[0].citas[0].texto}»
              {temas.aspectos[0].citas[0].autor && <span> — {temas.aspectos[0].citas[0].autor}</span>}
            </p>
          )}
        </>
      ) : (
        <>
          <p className="ev-eval__vacio">
            Con tan pocas reseñas todavía no se ven tendencias. Aquí están completas.
          </p>
          {resenas.map((r) => (
            <p className="ev-eval__cita" key={r.id}>
              «{r.texto}»{r.autor && <span> — {r.autor}</span>}
            </p>
          ))}
        </>
      )}
    </section>
  )
}

const EvaluacionEvento = ({
  evento,
  nota,
  temas = { leidas: 0, suficientes: false, aspectos: [] },
  resenas = [],
  interes,
  comentarios = [],
  compiten = [],
  onVolver,
  onCerrar,
  onAbrirEvento,
  onIrAComentarios,
}) => {
  if (!evento) return null
  const pasado = yaPaso(evento)

  return (
    <>
      {onVolver && (
        <button type="button" className="va__ficha-volver" onClick={onVolver}>
          <i className="bi bi-chevron-left" aria-hidden="true" />
          Volver al panel
        </button>
      )}

      <div className="va__ficha-cabecera">
        <div>
          <h2 className="va__ficha-titulo">{evento.name}</h2>
          <p className="va__ficha-lugar">
            {pasado ? 'Resultados' : 'Cómo va'} · {cuando(evento)}
          </p>
        </div>
        <button
          type="button"
          className="va__ficha-cerrar"
          onClick={onCerrar}
          aria-label="Cerrar"
        >
          <i className="bi bi-x-lg" aria-hidden="true" />
        </button>
      </div>

      <div className="va__ficha-cuerpo ev-perfil__cuerpo">
        {pasado ? (
          <>
            {/* La nota, con las dos cifras separadas: mezclarlas esconde lo
                único que importa, que es si quien puntuó estuvo ahí. */}
            {nota?.verificadas?.nota ? (
              <div className="ev-eval__nota">
                <strong>
                  {formatoDeNota(nota.verificadas.nota)}
                  <Estrellas nota={nota.verificadas.nota} />
                </strong>
                {/* `nota.todas` es opcional: la app pasa hoy solo `verificadas`.
                    Leído sin `?.` era un TypeError en pleno render y la app
                    entera quedaba en blanco al abrir la evaluación de cualquier
                    evento con reseñas. Es el mismo fallo que ya se había curado
                    en `PerfilOrganizador`, con el mismo arreglo. */}
                <span>
                  Según {nota.verificadas.cuantas}{' '}
                  {nota.verificadas.cuantas === 1 ? 'persona que fue' : 'personas que fueron'}
                  {nota.todas?.cuantas > nota.verificadas.cuantas &&
                    ` · ${nota.todas.cuantas} reseñas en total`}
                </span>
              </div>
            ) : (
              <p className="ev-eval__vacio">Todavía no tiene reseñas.</p>
            )}

            <Aspectos temas={temas} resenas={resenas} />
            <Interes interes={interes} pasado />
            <Preguntas comentarios={comentarios} onIr={onIrAComentarios} />
          </>
        ) : (
          <>
            <p className="ev-eval__cuando">
              <i className="bi bi-hourglass-split" aria-hidden="true" />
              Ocurre {haceCuanto(evento.starts_at)}
            </p>

            <Interes interes={interes} />
            <Completitud evento={evento} />
            <Preguntas comentarios={comentarios} onIr={onIrAComentarios} />

            {/*
              Con qué compite. Sale de los eventos de verdad que hay hoy en el
              catálogo, así que no hay nada estimado aquí. Es además la semilla
              honesta de la recomendación de spots: la misma pregunta —«quién
              más está en este sitio ese día»— vista desde un solo evento.
            */}
            {compiten.length > 0 && (
              <section className="ev-eval__bloque">
                <p className="ev-perfil__bloque-titulo">Con qué compite</p>
                <p className="ev-eval__pendientes">
                  <strong>{compiten.length}</strong> {compiten.length === 1 ? 'evento' : 'eventos'} de{' '}
                  {evento.category?.name} el mismo día y cerca.
                </p>
                {compiten.slice(0, 4).map((e) => (
                  <button
                    type="button"
                    className="ev-perfil__evento"
                    key={e.id}
                    onClick={() => onAbrirEvento?.(e)}
                  >
                    <span className="ev-perfil__evento-cuerpo">
                      <span className="ev-perfil__evento-nombre">{e.name}</span>
                      <span className="ev-perfil__evento-meta">{e.location}</span>
                    </span>
                    <i className="bi bi-chevron-right" aria-hidden="true" />
                  </button>
                ))}
              </section>
            )}
          </>
        )}
      </div>
    </>
  )
}

export default EvaluacionEvento
