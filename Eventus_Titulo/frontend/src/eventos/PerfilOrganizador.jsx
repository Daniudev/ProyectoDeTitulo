import { useState } from 'react'

import Badge from '../ui/Badge'
import Button from '../ui/Button'
import Estrellas from './Estrellas'
import { tituloDelTipo } from '../cuenta/organizacion'
import { cuando, haceCuanto, nota as formatoDeNota } from './formato'

/**
 * El perfil público de quien organiza.
 *
 * A diferencia del perfil de un asistente, este tiene público de verdad: quien
 * mira está decidiendo si le confía su sábado, y a veces su plata. Por eso todo
 * lo que hay aquí responde a esa pregunta y no a «cuéntame de ti».
 *
 * ------------------------------------------------------------------------
 * Mucha información sin abrumar
 * ------------------------------------------------------------------------
 *
 * Las dos cosas tiran en direcciones opuestas, y la salida no es recortar
 * contenido sino **ordenarlo por decisión**:
 *
 *  1. Arriba y sin pedir nada: quién es, si está verificado, cuánto lleva y qué
 *     dicen de él. Es lo que resuelve el «me fío o no» en tres segundos.
 *  2. Debajo y desplegado: lo que viene, que es lo accionable.
 *  3. Plegado: el historial, las reseñas una a una y el contacto. Detalle para
 *     quien ya se fió y quiere más.
 *
 * Nada se esconde; lo que cambia es el orden en que se ofrece.
 */

/**
 * Una sección que se puede plegar.
 *
 * Empieza cerrada cuando el contenido es detalle, y la cuenta va en la
 * cabecera: así se sabe qué hay dentro sin abrirlo, que es lo que hace que
 * plegar no sea esconder.
 */
const Plegable = ({ titulo, cuenta, abiertoPorDefecto = false, children }) => {
  const [abierto, setAbierto] = useState(abiertoPorDefecto)

  return (
    <section className="ev-perfil__bloque">
      <button
        type="button"
        className="ev-perfil__plegable"
        onClick={() => setAbierto((v) => !v)}
        aria-expanded={abierto}
      >
        <span className="ev-perfil__bloque-titulo">{titulo}</span>
        {cuenta > 0 && <span className="ev-perfil__cuenta">{cuenta}</span>}
        <i className={`bi bi-chevron-${abierto ? 'up' : 'down'}`} aria-hidden="true" />
      </button>
      {abierto && <div className="ev-perfil__plegado">{children}</div>}
    </section>
  )
}

/** Una fila de evento, en versión mínima: aquí ya sabes de quién es. */
const FilaEvento = ({ evento, onAbrir, apagada = false }) => (
  <button
    type="button"
    className={`ev-perfil__evento${apagada ? ' ev-perfil__evento--pasado' : ''}`}
    onClick={() => onAbrir?.(evento)}
  >
    <span className="ev-perfil__evento-cuerpo">
      <span className="ev-perfil__evento-nombre">{evento.name}</span>
      <span className="ev-perfil__evento-meta">
        {cuando(evento)} · {evento.location}
      </span>
    </span>
    <i className="bi bi-chevron-right" aria-hidden="true" />
  </button>
)

/**
 * Cuántas filas se enseñan antes de ofrecer el resto.
 *
 * La Corporación Cultural tiene dieciséis eventos por delante, y abrir el panel
 * con dieciséis filas de golpe es justo lo que había que evitar. Cinco caben en
 * pantalla sin desplazar y bastan para hacerse una idea del ritmo que lleva.
 */
const TOPE = 5

/** Una lista de eventos con tope, y la puerta para ver el resto. */
const ListaDeEventos = ({ eventos, onAbrir, apagadas = false }) => {
  const [todos, setTodos] = useState(false)
  const visibles = todos ? eventos : eventos.slice(0, TOPE)
  const restantes = eventos.length - visibles.length

  return (
    <>
      {visibles.map((e) => (
        <FilaEvento key={e.id} evento={e} onAbrir={onAbrir} apagada={apagadas} />
      ))}
      {restantes > 0 && (
        <button type="button" className="ev-perfil__mas" onClick={() => setTodos(true)}>
          Ver los {restantes} restantes
        </button>
      )}
    </>
  )
}

const PerfilOrganizador = ({
  organizador,
  proximos = [],
  pasados = [],
  resenas = [],
  nota,
  // La forma que devuelve `aspectosDeResenas`, no una lista: el resultado trae
  // cuántas reseñas se leyeron y si son suficientes para resumir, y las dos
  // cosas se pintan.
  temas = { leidas: 0, suficientes: false, aspectos: [] },
  onAbrirEvento,
  onVolver,
  // Adónde vuelve, dicho con su nombre: desde una ficha se vuelve al evento y
  // desde el panel al panel. «Volver» a secas obliga a recordar por dónde
  // entraste, que es justo lo que la miga de pan viene a evitar.
  volverA = 'al evento',
  onCerrar,
  // Lo está mirando su dueño desde su panel. **Es la misma pantalla**, con una
  // barra encima: si el dueño viera una versión distinta no podría saber cómo
  // lo ven, que es justo para lo que entra aquí.
  esMio = false,
  onEditar,
  siguiendo = false,
  onSeguir,
}) => {
  if (!organizador) return null

  const iniciales = organizador.name
    .split(' ')
    .filter((p) => p.length > 2)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase()

  const desde = organizador.desde
    ? new Date(organizador.desde).toLocaleDateString('es-CL', { year: 'numeric', month: 'long' })
    : null

  const contacto = organizador.contacto ?? {}
  const enlaces = [
    contacto.web && { icono: 'globe', texto: contacto.web, href: `https://${contacto.web}` },
    contacto.instagram && {
      icono: 'instagram',
      texto: `@${contacto.instagram}`,
      href: `https://instagram.com/${contacto.instagram}`,
    },
    contacto.correo && {
      icono: 'envelope',
      texto: contacto.correo,
      href: `mailto:${contacto.correo}`,
    },
  ].filter(Boolean)

  return (
    <>
      {esMio && (
        <div className="ev-perfil__soyYo">
          <span>
            <i className="bi bi-eye" aria-hidden="true" />
            Así te ven
          </span>
          {/* Solo si hay adónde llevarlo. Llevaba a la solicitud de organizador,
              que para una cuenta ya acreditada no puede hacer nada: editar los
              datos de la organización no existe todavía en el servidor. */}
          {onEditar && (
            <Button variant="outline" size="sm" icon="pencil" onClick={onEditar}>
              Editar
            </Button>
          )}
        </div>
      )}

      {/* La vuelta al evento desde el que llegaste. Sin esto, ver quién
          organiza cuesta perder la ficha que estabas leyendo. */}
      {onVolver && (
        <button type="button" className="va__ficha-volver" onClick={onVolver}>
          <i className="bi bi-chevron-left" aria-hidden="true" />
          Volver {volverA}
        </button>
      )}

      <div className="va__ficha-cabecera">
        <div className="ev-perfil__identidad">
          <span className="ev-perfil__avatar" aria-hidden="true">
            {iniciales}
          </span>
          <div>
            <h2 className="va__ficha-titulo">
              {organizador.name}
              {organizador.verificado && (
                <i
                  className="bi bi-patch-check-fill ev-perfil__verificado"
                  title="Organizador verificado"
                />
              )}
            </h2>
            <p className="va__ficha-lugar">
              {tituloDelTipo(organizador.tipo)}
              {desde && ` · en Eventus desde ${desde}`}
            </p>
          </div>
        </div>
        <button
          type="button"
          className="va__ficha-cerrar"
          onClick={onCerrar}
          aria-label="Cerrar el perfil"
        >
          <i className="bi bi-x-lg" aria-hidden="true" />
        </button>
      </div>

      {/* `ev-perfil__cuerpo` da el ritmo vertical. Faltaba, y por eso esta
          pantalla estaba pegada de arriba abajo: medido, los huecos entre
          todos sus bloques eran de 0 px, porque `va__ficha-cuerpo` es un
          bloque sin `gap` y aquí nada trae margen. El perfil de asistente sí
          lo tenía; este se quedó atrás. */}
      <div className="va__ficha-cuerpo ev-perfil__cuerpo">
        {/* ------------------------------------------------- lo que decide */}

        {/* Seguir va antes que las cifras: es lo que se hace aquí, y las
            cifras están para decidir si hacerlo. Su dueño no se sigue a sí
            mismo. */}
        {/* Seguir: solo si hay a quién seguir de verdad. Los seguidores no van
            (decisión del 25 ago 2026, ver la nota de `PerfilAsistente`), así que
            la app no pasa `onSeguir` y el botón no se dibuja. Sin esta segunda
            condición sería un botón que promete y no hace nada. */}
        {!esMio && onSeguir && (
          <Button
            variant={siguiendo ? 'outline' : 'primary'}
            icon={siguiendo ? 'check-lg' : 'person-plus'}
            onClick={onSeguir}
            block
          >
            {siguiendo ? 'Siguiendo' : 'Seguir'}
          </Button>
        )}

        <div className="ev-perfil__cifras">
          <div className="ev-perfil__cifra">
            <strong>{organizador.events_count}</strong>
            <span>eventos publicados</span>
          </div>
          {/*
            Aquí había una cifra de seguidores, y decía «— · sin seguidores
            todavía» a todo el mundo, siempre. «Todavía» promete que algún día
            habrá, y **los seguidores no van desde el 25 de agosto de 2026**: no
            hay tabla, ni endpoints, ni forma de seguir a nadie.

            Es la tercera de la misma familia que se retira hoy, con el mismo
            criterio que el ojo de visibilidad y la cámara del avatar: una fila
            que solo sabe decir «no» no se pone, y una que además dice «todavía»
            está prometiendo.

            Si vuelven los seguidores, vuelve aquí: el argumento a favor era
            bueno —quien mira decide si le confía su sábado, y cuánta gente le
            sigue es parte de esa respuesta— y sigue siéndolo.
          */}
          {nota?.verificadas?.nota ? (
            <div className="ev-perfil__cifra ev-perfil__cifra--ancha">
              <strong>
                {formatoDeNota(nota.verificadas.nota)}
                <Estrellas nota={nota.verificadas.nota} />
              </strong>
              {/* Las dos cifras separadas y dicho cuál es cuál: mezclarlas
                  escondería lo único que importa, que es si quien puntuó
                  estuvo ahí. */}
              {/*
                `nota.todas` es opcional y hay que tratarlo como tal: la app pasa
                hoy solo `verificadas`, así que `nota.todas.cuantas` era un
                TypeError en pleno render y React tiraba el árbol entero — el
                perfil público del organizador salía **en blanco**. Es el mismo
                fallo que `usuario.zona.comuna` en el perfil de la persona, y por
                el mismo motivo: un renglón escrito para un dato que nadie manda.

                `undefined > n` es falso, así que la comparación con `?.` basta y
                la segunda cifra aparece sola el día que llegue.
              */}
              <span>
                {nota.verificadas.cuantas} de quienes asistieron
                {nota.todas?.cuantas > nota.verificadas.cuantas &&
                  ` · ${nota.todas.cuantas} en total`}
              </span>
            </div>
          ) : (
            <div className="ev-perfil__cifra ev-perfil__cifra--ancha ev-perfil__cifra--vacia">
              <strong>—</strong>
              <span>sin reseñas todavía</span>
            </div>
          )}
        </div>

        {/* El resumen del text mining. Es lo que convierte treinta y ocho
            reseñas en algo que se lee de un vistazo, y por eso va arriba y no
            dentro del plegable de reseñas.

            Con pocas reseñas **no se resume: se dice que son pocas.** Un
            aspecto mencionado una vez no es «lo que más se repite», es la frase
            de una persona con un gráfico encima; y presentarlo como tendencia
            es la clase de número que no sobrevive a que alguien lo mire de
            cerca. Saber callarse es lo que hace creíble lo que se dice cuando
            sí hay materia. */}
        {temas.aspectos.length > 0 && temas.suficientes && (
          <div className="ev-perfil__temas">
            <p className="ev-perfil__bloque-titulo">
              Lo que más se repite
              {/* De dónde sale la cifra, pegado a la cifra. Un resumen de siete
                  reseñas que declara que son siete no engaña a nadie. */}
              <span className="ev-perfil__temas-fuente">leído en {temas.leidas} reseñas</span>
            </p>
            <div className="ev-perfil__temas-lista">
              {temas.aspectos.map((a) => (
                <Badge
                  key={a.aspecto}
                  variant={a.negativas > a.positivas ? 'warning' : 'brand'}
                  icon={a.negativas > a.positivas ? 'exclamation-triangle' : undefined}
                >
                  {a.aspecto}
                  <span className="ev-perfil__temas-veces">{a.menciones}</span>
                </Badge>
              ))}
            </div>
          </div>
        )}

        {temas.aspectos.length > 0 && !temas.suficientes && (
          <p className="ev-perfil__aviso">
            <i className="bi bi-chat-quote" aria-hidden="true" />
            {temas.leidas === 1
              ? 'Hay una sola reseña. Está abajo, entera.'
              : `Hay ${temas.leidas} reseñas, muy pocas para sacar un patrón. Están abajo, enteras.`}
          </p>
        )}

        {organizador.bio && <p className="ev-perfil__bio">{organizador.bio}</p>}

        {/* ------------------------------------------------- lo accionable */}

        {proximos.length > 0 && (
          <Plegable titulo="Próximos eventos" cuenta={proximos.length} abiertoPorDefecto>
            <ListaDeEventos eventos={proximos} onAbrir={onAbrirEvento} />
          </Plegable>
        )}

        {/* ------------------------------------------------------ el detalle */}

        {pasados.length > 0 && (
          <Plegable titulo="Eventos pasados" cuenta={pasados.length}>
            <ListaDeEventos eventos={pasados} onAbrir={onAbrirEvento} apagadas />
          </Plegable>
        )}

        {resenas.length > 0 && (
          <Plegable titulo="Reseñas" cuenta={resenas.length}>
            {resenas.map((r) => (
              <article className="ev-perfil__resena" key={r.id}>
                <p className="ev-perfil__resena-meta">
                  <strong>{r.autor}</strong>
                  {r.asistio && (
                    <Badge variant="success" icon="check-circle-fill">
                      Asistió
                    </Badge>
                  )}
                  <span>{haceCuanto(r.fecha)}</span>
                </p>
                <p className="ev-perfil__resena-nota">
                  <Estrellas nota={r.nota} />
                  <span className="ev-perfil__resena-evento">{r.evento?.name}</span>
                </p>
                <p className="ev-perfil__resena-texto">{r.texto}</p>
              </article>
            ))}
          </Plegable>
        )}

        {enlaces.length > 0 && (
          <Plegable titulo="Contacto" cuenta={enlaces.length}>
            {enlaces.map((e) => (
              <a
                key={e.texto}
                className="ev-perfil__enlace"
                href={e.href}
                target="_blank"
                rel="noreferrer"
              >
                <i className={`bi bi-${e.icono}`} aria-hidden="true" />
                {e.texto}
              </a>
            ))}
          </Plegable>
        )}
      </div>
    </>
  )
}

export default PerfilOrganizador
