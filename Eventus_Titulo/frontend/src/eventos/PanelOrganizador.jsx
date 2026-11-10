import Badge from '../ui/Badge'
import Button from '../ui/Button'
import ComoFunciona from '../ui/ComoFunciona'
import { cifras as cifrasDeBrecha, frase as fraseDeBrecha } from './brecha'
import { ESTADOS } from './estados'
import { cuando, haceCuanto, nota as formatoDeNota } from './formato'

/**
 * El escritorio de quien organiza.
 *
 * **No es su perfil.** Su perfil público es el escaparate —lo que produce— y
 * esto es donde trabaja. Se separan por la pregunta que responden: el perfil
 * contesta «¿quién es este organizador?» a un desconocido, y el panel contesta
 * «¿cómo va lo mío?» a su dueño.
 *
 * Por eso aquí no se repite lo público: hay una tarjeta que lo resume y lo
 * abre **tal cual lo ve cualquiera**, con una barra de edición encima. Si el
 * dueño viera una versión distinta de su escaparate no podría saber cómo lo
 * ven, que es justamente lo que viene a comprobar.
 *
 * ------------------------------------------------------------------------
 * Por qué es un vestíbulo y no un tablero
 * ------------------------------------------------------------------------
 * La primera idea de «panel de control vendible» es la de siempre: una retícula
 * de tarjetas con cifras y un par de gráficos debajo. Aquí eso no cabe ni debe
 * caber. En celular esta caja mide 336 px de ancho, y **una tarjeta cuyo cuerpo
 * se desplaza sin fin es la página con scroll que este proyecto rechazó, solo
 * girada noventa grados y más estrecha.**
 *
 * Así que el panel no crece: **despacha**. Es un vestíbulo con tres secciones
 * —una visible a la vez, la misma disciplina de «una sola cosa a la vez» un
 * nivel más abajo— y cada cosa vive en la superficie donde ya vive su tema:
 *
 *  - la evaluación de un evento, en **la pantalla de ese evento**;
 *  - dónde publicar, en **el mapa**, porque su contenido no es texto;
 *  - pagar, en **un modal**, porque es una decisión que empieza y termina.
 *
 * El contenido crece **de lado y no hacia abajo**, así que la columna no se
 * convierte nunca en una página. La contrapartida es real y hay que asumirla:
 * un segmentado esconde dos tercios del contenido detrás de un control, y el
 * destino que se abre por defecto es el que la gente creerá que «es» el panel.
 * Por eso el defecto es «Tus eventos», que es lo que ya se sabía hacer.
 *
 * La sección **no es estado de aquí**: viaja en la misma variable `capa` de la
 * vista (`capa.seccion`), que ya es el único embudo de lo que flota sobre el
 * mapa. El día que existan las rutas se convierte en URL sin rediseñar nada.
 */

const SECCIONES = [
  { clave: 'eventos', titulo: 'Tus eventos', que: 'Lo que tienes publicado y lo que espera revisión.' },
  { clave: 'como-van', titulo: 'Cómo van', que: 'Cuánto interés tienen y qué dijeron de los que ya pasaron.' },
  { clave: 'crecer', titulo: 'Crecer', que: 'Ideas para que tus eventos lleguen a más gente.' },
]

/* Una fila de evento que además dice cómo va, para no obligar a entrar. */
const FilaConResumen = ({ evento, resumen, onAbrir, pasado }) => (
  <button
    type="button"
    // Las pasadas se atenúan igual que en «Tus eventos». Si aquí no lo hicieran,
    // las mismas dos listas se verían distintas en dos secciones del mismo panel.
    className={`ev-perfil__evento${pasado ? ' ev-perfil__evento--pasado' : ''}`}
    onClick={() => onAbrir?.(evento)}
  >
    <span className="ev-perfil__evento-cuerpo">
      <span className="ev-perfil__evento-nombre">{evento.name}</span>
      <span className="ev-perfil__evento-meta">
        {pasado ? (
          resumen?.cuantasResenas > 0 ? (
            <>
              <i className="bi bi-star-fill ev-panel__estrella" aria-hidden="true" />{' '}
              {formatoDeNota(resumen.nota)} · {resumen.cuantasResenas}{' '}
              {resumen.cuantasResenas === 1 ? 'reseña' : 'reseñas'}
            </>
          ) : (
            'Sin reseñas'
          )
        ) : (
          <>
            {resumen?.guardados > 0
              ? `${resumen.guardados} ${resumen.guardados === 1 ? 'persona lo guardó' : 'personas lo guardaron'}`
              : 'Nadie lo ha guardado todavía'}
            {resumen?.faltan > 0 && ` · le faltan ${resumen.faltan} cosas`}
          </>
        )}
      </span>
    </span>
    <i className="bi bi-chevron-right" aria-hidden="true" />
  </button>
)

/**
 * El escaparate: el resumen del perfil público, dentro del panel.
 *
 * **Es una puerta solo si hay adónde ir.** El perfil público del organizador es una
 * pantalla que todavía no está portada, así que hoy la app no pasa `onVerPerfil` y
 * esto se pinta como una tarjeta y no como un botón. Mismo criterio que el de «Dónde
 * publicar tu próximo evento», y el mismo que `TarjetaEvento` ya aplica al nombre del
 * organizador: si no hay destino, no se finge una puerta.
 *
 * La cifra y el sello siguen siendo útiles sin el enlace, así que la tarjeta se
 * queda; lo que se va es la promesa de que se puede pulsar.
 */
const Escaparate = ({ organizador, nota, onVerPerfil }) => {
  const Caja = onVerPerfil ? 'button' : 'div'
  const props = onVerPerfil ? { type: 'button', onClick: onVerPerfil } : {}
  return (
  <Caja className="ev-panel__escaparate" {...props}>
                <span className="ev-perfil__bloque-titulo">Tu perfil público</span>
                <span className="ev-panel__escaparate-cifras">
                  <strong>{organizador.events_count}</strong>{' '}
                  {organizador.events_count === 1 ? 'evento publicado' : 'eventos publicados'}
                  {nota?.verificadas?.nota ? (
                    <>
                      {' · '}
                      <strong>{formatoDeNota(nota.verificadas.nota)}</strong> de{' '}
                      {nota.verificadas.cuantas} reseñas
                    </>
                  ) : (
                    ' · sin reseñas todavía'
                  )}
                </span>
                {!organizador.verificado && (
                  <Badge variant="warning" icon="patch-exclamation">
                    Sin verificar
                  </Badge>
                )}
                {onVerPerfil && (
                  <span className="ev-panel__escaparate-ir">
                    <i className="bi bi-eye" aria-hidden="true" />
                    Ver cómo te ven
                  </span>
                )}
              </Caja>
  )
}

const PanelOrganizador = ({
  organizador,
  // Solo los **publicados**: los de «Publicados · próximos» y «Ya ocurrieron».
  proximos = [],
  pasados = [],
  /*
   * Los que esperan revisión o hay que corregir, y todavía no ocurren.
   *
   * Van aparte y con su estado. Mezclados con los publicados —como estaban—
   * salían bajo «Publicados · próximos» un evento rechazado y otro en revisión,
   * sin nada que dijera que ninguno de los dos se ve en el mapa.
   */
  pendientes = [],
  nota,
  seccion = 'eventos',
  onSeccion,
  onVerPerfil,
  onCrear,
  onAbrirEvento,
  /*
   * Abrir la **evaluación** de un evento, que no es lo mismo que abrir el evento.
   *
   * «Cómo van» es la sección que existe para mirar resultados, así que sus filas
   * llevan ahí y no a la ficha pública: quien entra por ahí viene a ver cómo le
   * fue, no a leer su propio anuncio. Desde la evaluación se puede saltar a la
   * ficha, que es el camino que sí tiene sentido en ese orden.
   */
  onEvaluarEvento,
  // Solo desde «Publicados · próximos»: lo que ya ocurrió no se edita.
  onEditarEvento,
  onSpots,
  onCerrar,
  // `(evento) => ({ guardados, nota, cuantasResenas, faltan })`. El panel no
  // calcula: pinta. Así la misma fila sirve el día que esto venga de la API.
  resumenDeEvento,
  // Lo que se puede hacer sin pagar, que es lo que hace creíble lo de pagar.
  gratis = [],
  // Lo que se compra. Llega vacío hasta que exista, y entonces el bloque dice
  // que no hay nada en venta en vez de enseñar un precio inventado.
  dePago = [],
  onPromocionar,
  // La brecha entre lo que se programa y lo que se busca, ya calculada. El panel
  // no calcula: pinta.
  brecha = [],
}) => {
  if (!organizador) return null

  const sinNada = proximos.length + pasados.length + pendientes.length === 0
  const resumen = (e) => resumenDeEvento?.(e)

  return (
    <>
      <div className="va__ficha-cabecera">
        <div>
          <h2 className="va__ficha-titulo">Panel de eventos</h2>
          <p className="va__ficha-lugar">{organizador.name}</p>
        </div>
        <button
          type="button"
          className="va__ficha-cerrar"
          onClick={onCerrar}
          aria-label="Cerrar el panel"
        >
          <i className="bi bi-x-lg" aria-hidden="true" />
        </button>
      </div>

      <div className="ev-panel__secciones" role="tablist" aria-label="Secciones del panel">
        {SECCIONES.map((s) => (
          <button
            key={s.clave}
            type="button"
            role="tab"
            aria-selected={seccion === s.clave}
            className={`ev-panel__seccion${seccion === s.clave ? ' ev-panel__seccion--puesta' : ''}`}
            onClick={() => onSeccion?.(s.clave)}
          >
            {s.titulo}
          </button>
        ))}
      </div>
      {/* Para qué sirve la pestaña puesta, en una línea. Es lo que hace que no
          haga falta explicar cada bloque de abajo. */}
      <p className="ev-panel__que">{SECCIONES.find((s) => s.clave === seccion)?.que}</p>

      {/* `ev-panel__cuerpo` existe solo para quitarle el relleno de arriba. Aquí
          encima están las pastillas de sección, que ya separan; en las otras tres
          pantallas que usan `ev-perfil__cuerpo` —los dos perfiles y la evaluación—
          encima está la cabecera y ese relleno sí hace falta. */}
      <div className="va__ficha-cuerpo ev-perfil__cuerpo ev-panel__cuerpo">
        {/* ------------------------------------------------- tus eventos */}
        {seccion === 'eventos' && (
          <>
            <Button variant="accent" icon="plus-circle" block onClick={onCrear}>
              Crear evento
            </Button>

            <Escaparate organizador={organizador} nota={nota} onVerPerfil={onVerPerfil} />

            {sinNada ? (
              <p className="ev-perfil__aviso">
                <i className="bi bi-calendar-plus" aria-hidden="true" />
                Todavía no publicas nada. Tu primer evento aparecerá aquí y en el mapa.
              </p>
            ) : (
              <>
                {pendientes.length > 0 && (
                  <section className="ev-perfil__bloque">
                    <p className="ev-perfil__bloque-titulo">Esperando revisión</p>
                    <div className="ev-perfil__plegado">
                      {pendientes.map((e) => (
                        <div className="ev-panel__fila" key={e.id}>
                          <button
                            type="button"
                            className="ev-perfil__evento"
                            onClick={() => onEditarEvento?.(e)}
                          >
                            <span className="ev-perfil__evento-cuerpo">
                              <span className="ev-perfil__evento-nombre">
                                {e.name}{' '}
                                {ESTADOS[e.estado] && (
                                  <Badge variant={ESTADOS[e.estado].variante} icon={ESTADOS[e.estado].icono}>
                                    {ESTADOS[e.estado].titulo}
                                  </Badge>
                                )}
                              </span>
                              <span className="ev-perfil__evento-meta">
                                {cuando(e)} · {e.location}
                              </span>
                            </span>
                            <i className="bi bi-pencil-square" aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                <section className="ev-perfil__bloque">
                  <p className="ev-perfil__bloque-titulo">Publicados · próximos</p>
                  <div className="ev-perfil__plegado">
                    {proximos.length === 0 && (
                      <p className="ev-perfil__zona">Nada por delante ahora mismo.</p>
                    )}
                    {/*
                      Dos destinos por fila, y por eso la fila **ya no es un botón**
                      sino un contenedor con dos: un `<button>` dentro de otro no es
                      HTML válido, y el navegador lo deshace por su cuenta —el de
                      dentro sale fuera— dejando la fila partida.

                      El nombre abre el evento, que es lo que un nombre hace en toda
                      la aplicación: en la hoja, en el perfil del organizador y en el
                      calendario de un lugar, pulsar un nombre lleva a mirarlo.
                      Editar es una acción distinta y por eso tiene su propio botón.
                    */}
                    {proximos.map((e) => (
                      <div className="ev-panel__fila" key={e.id}>
                        <button
                          type="button"
                          className="ev-perfil__evento"
                          onClick={() => onAbrirEvento?.(e)}
                        >
                          <span className="ev-perfil__evento-cuerpo">
                            <span className="ev-perfil__evento-nombre">{e.name}</span>
                            <span className="ev-perfil__evento-meta">
                              {cuando(e)} · {e.location}
                            </span>
                          </span>
                          <i className="bi bi-chevron-right" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="ev-panel__fila-accion"
                          onClick={() => onEditarEvento?.(e)}
                          /* El nombre del evento va en la etiqueta porque en una
                             lista de cinco hay cinco lápices, y «editar» a secas no
                             dice cuál se está pulsando. */
                          aria-label={`Editar ${e.name}`}
                          title="Editar"
                        >
                          {/* `pencil-square` y no `pencil`: el lápiz a secas es una
                              punta afilada en diagonal y se lee como «borrador» o
                              como algo que corta. Éste es el mismo icono con el que
                              `notificaciones.js` marca el tipo `cambio`, así que
                              editar y «este evento cambió» dicen lo mismo. */}
                          <i className="bi bi-pencil-square" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                </section>

                {pasados.length > 0 && (
                  <section className="ev-perfil__bloque">
                    <p className="ev-perfil__bloque-titulo">Ya ocurrieron</p>
                    <div className="ev-perfil__plegado">
                      {pasados.map((e) => (
                        <button
                          type="button"
                          className="ev-perfil__evento ev-perfil__evento--pasado"
                          key={e.id}
                          onClick={() => onAbrirEvento?.(e)}
                        >
                          <span className="ev-perfil__evento-cuerpo">
                            <span className="ev-perfil__evento-nombre">{e.name}</span>
                            <span className="ev-perfil__evento-meta">{cuando(e)}</span>
                          </span>
                          <i className="bi bi-chevron-right" aria-hidden="true" />
                        </button>
                      ))}
                    </div>
                  </section>
                )}
              </>
            )}
          </>
        )}

        {/* ---------------------------------------------------- cómo van */}
        {seccion === 'como-van' && (
          <>
            {sinNada ? (
              /*
                El estado vacío **es el caso principal de esta sección**, no un
                `else`. Es lo que ve quien acaba de ser aprobado como
                organizador, o sea todo el mundo el primer día, y es lo que van a
                ver los profesores si la demostración se hace con esta cuenta.

                Prohibido el retículo de guiones: seis tarjetas con «—» no
                comunican «aún no hay datos», comunican «esto está roto». Se
                enseña lo que sí es cierto y se explica el hueco con una fecha.
                Un hueco explicado no es un hueco.
              */
              <p className="ev-perfil__aviso">
                <i className="bi bi-bar-chart" aria-hidden="true" />
                Aquí verás cómo va cada evento tuyo. Publica el primero y esta
                sección se llena sola.
              </p>
            ) : (
              <>
                {proximos.length > 0 && (
                  <section className="ev-perfil__bloque">
                    <p className="ev-perfil__bloque-titulo">Por delante</p>
                    <div className="ev-perfil__plegado">
                      {proximos.map((e) => (
                        <FilaConResumen
                          key={e.id}
                          evento={e}
                          resumen={resumen(e)}
                          onAbrir={onEvaluarEvento ?? onAbrirEvento}
                        />
                      ))}
                    </div>
                  </section>
                )}

                {pasados.length > 0 ? (
                  <section className="ev-perfil__bloque">
                    <p className="ev-perfil__bloque-titulo">Ya ocurrieron</p>
                    <div className="ev-perfil__plegado">
                      {pasados.map((e) => (
                        <FilaConResumen
                          key={e.id}
                          evento={e}
                          resumen={resumen(e)}
                          onAbrir={onEvaluarEvento ?? onAbrirEvento}
                          pasado
                        />
                      ))}
                    </div>
                  </section>
                ) : (
                  /*
                    La promesa con fecha, que es la parte que convierte un hueco
                    en información. «Sin datos» no dice nada; «aparece cuando
                    termine el primero, que es el 14 de agosto» dice cuándo
                    volver.
                  */
                  <p className="ev-perfil__aviso">
                    <i className="bi bi-hourglass" aria-hidden="true" />
                    La evaluación aparece cuando termine tu primer evento y alguien
                    lo reseñe. El primero ocurre {haceCuanto(proximos[0]?.starts_at)}.
                  </p>
                )}
              </>
            )}
          </>
        )}

        {/* ------------------------------------------------------ crecer */}
        {seccion === 'crecer' && (
          <>
            {/*
              Lo gratis va primero, y no es cortesía: es lo que hace creíble lo
              de pagar. Un panel que solo vende no se defiende ante nadie, y
              además la mayoría de organizadores de Eventus no va a pagar nunca.

              Cada idea en una línea (9 de noviembre de 2026). Antes cada una
              traía un párrafo con su porqué; el porqué sigue en `crecer.js`,
              para quien lea el código, y la pantalla dice solo qué hacer.
            */}
            <section className="ev-perfil__bloque">
              <p className="ev-perfil__bloque-titulo">Gratis</p>
              <ul className="ev-puntos">
                {gratis.map((g) => (
                  <li key={g.clave}>
                    <i className={`bi bi-${g.icono}`} aria-hidden="true" />
                    <span><strong>{g.titulo}.</strong> {g.ayuda}</span>
                  </li>
                ))}
              </ul>
            </section>

            {dePago.length > 0 && (
              <section className="ev-perfil__bloque">
                <p className="ev-perfil__bloque-titulo">Promocionando un evento</p>
                <ul className="ev-puntos">
                  {dePago.map((p) => (
                    <li key={p.clave}>
                      <i className={`bi bi-${p.icono}`} aria-hidden="true" />
                      <span><strong>{p.titulo}.</strong> {p.ayuda}</span>
                    </li>
                  ))}
                </ul>
                <Button variant="accent" icon="megaphone" block onClick={onPromocionar}>
                  Promocionar un evento
                </Button>
                {/*
                  El límite, escrito donde se vende y no en una página de
                  condiciones: el mapa **es** la aplicación, así que si lo que se
                  ve en él se pudiera comprar, no se podría confiar en nada.
                */}
                <p className="ev-eval__limite">
                  Promocionar no esconde a nadie: los demás eventos siguen apareciendo igual.
                </p>
              </section>
            )}

            {/*
              La brecha entre lo que se programa y lo que se busca.

              Es la reformulación de la tercera idea del docente —«dónde se
              hicieron más eventos exitosos o fallidos por categoría»— a una
              pregunta que **sí se puede contestar**: Eventus no ve el objetivo de
              nadie, así que no puede saber si un evento fue un éxito, pero sí
              cuánto se guarda de cada categoría frente a cuánto se programa.

              Se comparan **cuotas y no cifras**: «212 guardados de música» no
              dice nada sin saber cuánta música hay programada.
            */}
            {brecha.length > 0 && (
              <section className="ev-perfil__bloque">
                <p className="ev-perfil__bloque-titulo">Lo que la gente busca</p>
                <ul className="ev-panel__brecha">
                  {brecha.slice(0, 3).map((f) => (
                    <li key={f.categoria.id}>
                      <span className="ev-panel__brecha-cat">
                        {f.categoria.name}
                        <span
                          className={`ev-panel__brecha-signo${
                            f.brecha > 0.03 || f.eventos === 0 ? ' ev-panel__brecha-signo--hueco' : ''
                          }`}
                        >
                          {fraseDeBrecha(f)}
                        </span>
                      </span>
                      <span className="ev-panel__brecha-frase">{cifrasDeBrecha(f)}</span>
                    </li>
                  ))}
                </ul>
                <ComoFunciona titulo="¿De dónde sale esto?">
                  <p>
                    Compara cuánto se publica de cada categoría con cuánto se guarda en
                    Eventus. Si se guarda más de lo que se publica, hay gente esperando
                    eventos de ese tipo.
                  </p>
                  <p>Habla de lo que pasa en Eventus, no de toda la ciudad.</p>
                </ComoFunciona>
              </section>
            )}

            {/*
              La recomendación de dónde publicar es la otra forma de crecer, y no
              cuesta: sale de lo que ya pasó en la ciudad.

              **Solo se enseña si hay a dónde ir.** El recomendador de zonas es el
              modelo de las semanas 7-11 y todavía no existe, así que hoy la app no
              pasa `onSpots` y el botón no se pinta. Sin esta condición sería un
              botón que anuncia algo y no hace nada al pulsarlo, que es peor que no
              anunciarlo — es la misma regla con la que el menú lateral se quita
              «Notificaciones»: una fila que solo sabe decir «no» no se pone.

              Cuando el modelo exista, esto vuelve a aparecer pasando la función.
            */}
            {onSpots && (
              <button type="button" className="ev-panel__al-mapa" onClick={onSpots}>
                <i className="bi bi-geo-alt" aria-hidden="true" />
                Dónde publicar tu próximo evento
              </button>
            )}
          </>
        )}
      </div>
    </>
  )
}

export default PanelOrganizador
