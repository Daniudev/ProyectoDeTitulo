import { useState } from 'react'

import Badge from '../ui/Badge'
import Button from '../ui/Button'
import { cuando } from './formato'
import { ETIQUETAS, siguienteNivel } from './visibilidad'

/**
 * El perfil de quien va a eventos. **Sirve el tuyo y el de otra persona.**
 *
 * Es una sola pantalla con `esMio` y no dos componentes, igual que hace
 * `PerfilOrganizador`: la estructura —identidad, intereses, bloques de
 * actividad— es la misma, y mantener dos versiones de lo mismo termina con una
 * de las dos desactualizada.
 *
 * ------------------------------------------------------------------------
 * El tuyo: no es un escaparate, es tu espacio
 * ------------------------------------------------------------------------
 *
 * Lo que responde no es «qué enseño de ti» sino **«qué necesita saber la app
 * de ti para servirte»** y **«qué has hecho»**:
 *
 *  - **Tus intereses**, que no son decoración: son la entrada del recomendador.
 *  - **Tu actividad**, que es tu historial —a lo que vas, lo guardado, a lo que
 *    fuiste, lo que comentaste— reunido en un sitio y desplegable, no cuatro
 *    números sueltos.
 *  - **A quién sigues y quién te sigue**, que no es actividad sino relación, y
 *    por eso va en su propia sección y no entre los bloques del historial.
 *
 * ------------------------------------------------------------------------
 * Privado salvo que tú abras algo, y ahora en tres niveles
 * ------------------------------------------------------------------------
 *
 * Cada bloque lleva su propio ojo y **todos empiezan cerrados**. Es al revés de
 * como suelen venir las redes, y a propósito: aquí nadie tiene por qué mirarte,
 * así que el reparto por defecto es no enseñar y tú vas abriendo.
 *
 * El ojo tenía dos posiciones y tiene tres desde que se puede seguir a alguien
 * (ver `visibilidad.js`). Sin la de en medio, seguir a una persona no daría
 * nada: su perfil sería el nombre y un botón.
 *
 * El nombre no lleva ojo y **siempre se ve**. Es lo único que hace falta para
 * que un comentario tenga a alguien detrás; sin eso la conversación de un
 * evento serían frases sin autor.
 *
 * ------------------------------------------------------------------------
 * El de otra persona
 * ------------------------------------------------------------------------
 *
 * Solo los bloques que su dueño abrió hasta donde yo llego, sin ojos y sin
 * nada de la cuenta. Y **si no abrió nada se dice**: una pantalla con un
 * nombre y un hueco se lee como algo roto, no como una decisión de quien la
 * tiene.
 *
 * Tampoco lleva cifras de seguidores ni de seguidos. Un perfil de asistente no
 * compite por audiencia; el número solo invitaría a hacerlo.
 */

/**
 * El ojo: hasta dónde llega un bloque. Cicla los tres niveles al pulsarlo.
 *
 * Con dos posiciones bastaba `aria-pressed`; con tres no significa nada, así
 * que el estado se dice entero en la etiqueta y se anuncia adónde lleva el
 * siguiente toque.
 */
const Ojo = ({ nivel = 'yo', onCambiar, que }) => {
  const actual = ETIQUETAS[nivel] ?? ETIQUETAS.yo
  const proximo = ETIQUETAS[siguienteNivel(nivel)]

  return (
    <button
      type="button"
      className={`ev-perfil__ojo ev-perfil__ojo--${nivel}`}
      onClick={onCambiar}
      aria-label={`${que}: ${actual.larga.toLowerCase()}. Pulsa para cambiar a: ${proximo.larga.toLowerCase()}`}
      title={actual.larga}
    >
      <i className={`bi bi-${actual.icono}`} aria-hidden="true" />
      {actual.corta}
    </button>
  )
}

/**
 * Un bloque de actividad: cuántos hay, y la lista al desplegarlo.
 *
 * Con cuenta **y** lista, no solo cuenta: el número dice cuánto has hecho y la
 * lista dice el qué, que es de lo que sirve un historial. Plegado por defecto
 * porque son cuatro bloques y abiertos de golpe serían una pared.
 */
const Bloque = ({ icono, titulo, elementos, nivel, onCambiar, esMio = true, children }) => {
  const [abierto, setAbierto] = useState(false)

  return (
    <section className="ev-perfil__bloque">
      <div className="ev-perfil__bloque-fila">
        <button
          type="button"
          className="ev-perfil__plegable"
          onClick={() => setAbierto((v) => !v)}
          aria-expanded={abierto}
          disabled={elementos === 0}
        >
          <i className={`bi bi-${icono}`} aria-hidden="true" />
          <span className="ev-perfil__actividad-cuenta">{elementos}</span>
          <span className="ev-perfil__bloque-titulo">{titulo}</span>
          {elementos > 0 && (
            <i className={`bi bi-chevron-${abierto ? 'up' : 'down'}`} aria-hidden="true" />
          )}
        </button>
        {/* El ojo es para decidir hasta dónde llega el bloque, así que solo
            aparece cuando hay algo que decidir: en el perfil de otro no lo hay
            —ya lo decidió su dueño— y en un bloque sin nivel tampoco. Eso
            último es lo que deja sin ojo a las listas de seguimiento: a quién
            sigues y quién te sigue es tuyo y no se reparte. */}
        {esMio && nivel && <Ojo nivel={nivel} onCambiar={onCambiar} que={titulo} />}
      </div>
      {abierto && <div className="ev-perfil__plegado">{children}</div>}
    </section>
  )
}

/**
 * Una fila de persona: en las listas de seguimiento y en ningún sitio más.
 *
 * El nombre es el que lleva al perfil, no un botón aparte —«ahorra espacio y
 * evita la cantidad de botones»—, así que la fila entera es pulsable y la
 * acción de soltar va suelta a la derecha.
 */
/*
 * `FilaPersona` —la fila de una persona en las listas de seguimiento— se retiró
 * con ellas. Era el único sitio que la usaba.
 */

/** Una fila de evento del historial. */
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

const PerfilAsistente = ({
  usuario,
  categorias = [],
  voyAIr = [],
  guardados = [],
  fui = [],
  enRevision = false,
  onCerrar,
  onAbrirEvento,
  onCambiarVisibilidad,
  onCambiarClave,
  onEditarDatos,
  // Es el mío. En falso esto es el perfil de otra persona, que enseña menos y
  // no deja tocar nada.
  esMio = true,
  // Qué bloques suyos alcanzo, ya resuelto contra si la sigo (`loQueVeoDe`).
  // Solo se mira cuando no es el mío; en el mío se ve todo, faltaría más.
  alcanzo = {},
  siguiendo = false,
  onSeguir,
  silenciada = false,
  /*
   * Aquí vivían `sigo`, `meSiguen`, `onAbrirPersona`, `onDejarDeSeguir` y
   * `silenciados`: los props de las dos listas de seguimiento. Se retiraron con
   * el bloque que los pintaba (ver su nota más abajo) porque los seguidores no
   * van. Se nombran para que la vuelta sea copiar esta línea, no reconstruirla.
   */
  onSilenciar,
  // La vuelta a donde estabas, igual que en el perfil del organizador: se
  // llega aquí desde un comentario y perder el evento sería el precio.
  onVolver,
  volverA = 'al evento',
}) => {
  if (!usuario) return null

  const suyas = new Set(usuario.intereses ?? [])
  const mios = categorias.filter((c) => suyas.has(c.id))
  const ve = usuario.visible ?? {}
  const cambiar = (que) => () => onCambiarVisibilidad?.(que)

  // Visitando, un bloque solo existe si su dueño lo abrió hasta aquí. En el
  // mío están todos, incluidos los que no enseño a nadie.
  const veo = (que) => esMio || alcanzo[que]
  const comentarios = usuario.comentarios ?? []
  // Silenciada ya se explica sola justo encima, así que no se dice dos veces
  // que aquí no hay nada: la razón de que no lo haya es distinta.
  const nadaQueVer =
    !esMio && !silenciada && !['intereses', 'voyAIr', 'guardados', 'fui', 'comentarios'].some(veo)

  return (
    <>
      {onVolver && (
        <button type="button" className="va__ficha-volver" onClick={onVolver}>
          <i className="bi bi-chevron-left" aria-hidden="true" />
          Volver {volverA}
        </button>
      )}

      <div className="va__ficha-cabecera">
        <div className="ev-perfil__identidad">
          {/*
            Las iniciales, y nada más.

            Aquí había un avatar pulsable con una cámara al pie, y **no había
            foto que cambiar**: `users` no tiene columna para ella, no hay
            endpoint que la suba y no hay carpeta donde dejarla. `usuario.foto`
            no llegaba nunca ni podía llegar, así que la cámara era un botón que
            solo sabía no hacer nada — y es lo primero que pulsa quien abre su
            perfil.

            Se quita en vez de construirse porque construirla es columna nueva,
            ruta de subida, servir el archivo como estático y un volumen en el
            `docker-compose` que no lo pierda al recrear el contenedor, que es
            justo lo que pasó con las imágenes de evento. Es media sesión de
            trabajo para algo que las iniciales ya resuelven bien.

            Si vuelve: el sitio es este, y lo que hacía falta está en el párrafo
            de arriba.
          */}
          <span className="ev-perfil__avatar" aria-hidden="true">{usuario.iniciales}</span>
          <div>
            <h2 className="va__ficha-titulo">{usuario.nombre}</h2>
            {/* El correo es tuyo y de nadie más: en el perfil de otra persona
                no aparece ni aunque abra todo lo demás. */}
            {esMio && <p className="va__ficha-lugar">{usuario.correo}</p>}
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

      <div className="va__ficha-cuerpo ev-perfil__cuerpo">
        {/* Seguir va arriba del todo y no al pie: es la única decisión que se
            toma aquí, y esperar a haber bajado la pantalla entera para
            ofrecerla sería esconderla. Sin cifras al lado —un perfil de
            asistente no compite por audiencia—. */}
        {!esMio && (
          <div className="ev-perfil__acciones">
            <Button
              variant={siguiendo ? 'outline' : 'primary'}
              icon={siguiendo ? 'check-lg' : 'person-plus'}
              onClick={onSeguir}
              block
            >
              {siguiendo ? 'Siguiendo' : 'Seguir'}
            </Button>
            {/* El silencio también se ofrece aquí y no solo en tus listas: es
                donde acabas al pulsar un nombre, y es justo cuando se decide. */}
            {onSilenciar && (
              <Button
                variant={silenciada ? 'primary' : 'outline'}
                icon={silenciada ? 'volume-up' : 'volume-mute'}
                onClick={onSilenciar}
                aria-label={silenciada ? 'Dejar de silenciar' : 'Silenciar'}
                title={silenciada ? 'Dejar de silenciar' : 'Silenciar'}
              />
            )}
          </div>
        )}

        {/* Silenciada, la pantalla tiene que decir por qué enseña tan poco: si
            no, se lee como que esa persona cerró su perfil, y fuiste tú. */}
        {!esMio && silenciada && (
          <p className="ev-perfil__aviso">
            <i className="bi bi-volume-mute" aria-hidden="true" />
            La silenciaste. No os llegan avisos el uno del otro y ninguno de los dos ve lo que el
            otro reserva a sus seguidores.
          </p>
        )}

        {/* El nombre es la única pieza sin elección, así que conviene decirlo:
            una regla que no se explica se lee como un descuido. */}
        {esMio && (
          <p className="ev-perfil__aviso">
            <i className="bi bi-shield-lock" aria-hidden="true" />
            Solo tu nombre se ve siempre. Lo demás lo abres tú, y a quién.
          </p>
        )}

        {/* Un perfil con un nombre y un hueco parece roto. Se dice que está
            cerrado a propósito, y que seguir puede abrirlo: es la única pista
            de para qué sirve el botón de arriba. */}
        {nadaQueVer && (
          <p className="ev-perfil__aviso">
            <i className="bi bi-lock" aria-hidden="true" />
            {siguiendo
              ? `${usuario.nombre} no comparte nada de su actividad.`
              : `${usuario.nombre} guarda su actividad. Puede que abra algo a quien le sigue.`}
          </p>
        )}

        {veo('intereses') && (
          <section>
            <div className="ev-perfil__bloque-fila">
              <p className="ev-perfil__bloque-titulo">{esMio ? 'Tus intereses' : 'Intereses'}</p>
              {esMio && (
                <Ojo nivel={ve.intereses} onCambiar={cambiar('intereses')} que="Tus intereses" />
              )}
            </div>
            <div className="ev-perfil__intereses">
              {mios.map((c) => (
                <span className="ev-perfil__interes ev-perfil__interes--puesto" key={c.id}>
                  {c.name}
                </span>
              ))}
            </div>
            {/*
              Aquí había un «+ Añadir», y prometía lo contrario de lo que hace la
              aplicación. Los intereses de Eventus **se deducen**: son las
              categorías de lo que alguien marcó, guardó o dijo que iría, con sus
              tres pesos (`recomendacion_service.py`). No hay tabla de intereses
              declarados ni pantalla donde elegirlos, y es una decisión del 24 de
              agosto de 2026, no un hueco: un selector al registrarse lo salta la
              mayoría, y entonces el recomendador se queda sin nada justo para
              quien acaba de llegar.

              Así que el botón no se conecta —no hay dónde— y se cambia por la
              frase que explica de dónde salen. Un bloque que dice cómo se llena
              solo defiende la decisión; un botón que no responde la desmiente.
            */}
            {esMio && (
              <p className="ev-perfil__zona">
                <i className="bi bi-stars" aria-hidden="true" />
                {mios.length > 0
                  ? 'Salen solos de lo que te gusta, guardas y a lo que dices que vas.'
                  : 'Aparecerán solos: marca me gusta, guarda eventos o di que vas a alguno.'}
              </p>
            )}
            {/* La zona es de la app para servirte, no de nadie más.
                Y se pinta **solo si llega**: `usuario.zona` no existe en el
                modelo —`users` no guarda comuna ni radio— y la app no lo pasa,
                así que sin esta guarda `usuario.zona.comuna` reventaba el render
                entero y el perfil propio salía en blanco. Misma regla que las
                listas de seguimiento de más abajo: una fila que solo sabe decir
                «no» no se pone. */}
            {esMio && usuario.zona && (
              <p className="ev-perfil__zona">
                <i className="bi bi-geo-alt" aria-hidden="true" />
                Cerca de {usuario.zona.comuna} · {usuario.zona.radioKm} km
                <Button variant="ghost" size="sm" icon="pencil" aria-label="Cambiar la zona" />
              </p>
            )}
          </section>
        )}

        {/* ---------------------------------------------------- actividad */}

        {veo('voyAIr') && (
          <Bloque
            icono="check-lg"
            titulo={esMio ? 'Eventos a los que vas' : 'Eventos a los que va'}
            elementos={voyAIr.length}
            nivel={ve.voyAIr}
            onCambiar={cambiar('voyAIr')}
            esMio={esMio}
          >
            {voyAIr.map((e) => (
              <FilaEvento key={e.id} evento={e} onAbrir={onAbrirEvento} />
            ))}
          </Bloque>
        )}

        {veo('guardados') && (
          <Bloque
            icono="bookmark"
            titulo="Guardados"
            elementos={guardados.length}
            nivel={ve.guardados}
            onCambiar={cambiar('guardados')}
            esMio={esMio}
          >
            {guardados.map((e) => (
              <FilaEvento key={e.id} evento={e} onAbrir={onAbrirEvento} />
            ))}
          </Bloque>
        )}

        {veo('fui') && (
          <Bloque
            icono="clock-history"
            titulo={esMio ? 'A los que fuiste' : 'A los que fue'}
            elementos={fui.length}
            nivel={ve.fui}
            onCambiar={cambiar('fui')}
            esMio={esMio}
          >
            {fui.map((e) => (
              <FilaEvento key={e.id} evento={e} onAbrir={onAbrirEvento} apagada />
            ))}
          </Bloque>
        )}

        {veo('comentarios') && (
          <Bloque
            icono="chat"
            titulo="Comentarios"
            elementos={comentarios.length}
            nivel={ve.comentarios}
            onCambiar={cambiar('comentarios')}
            esMio={esMio}
          >
            {/*
              El evento va en la meta y no en el texto: un comentario de Eventus
              es una pregunta de logística —«¿a qué hora abren las puertas?»— y
              leída suelta no se entiende de qué habla. El nombre viene ya
              resuelto en la misma fila que el comentario (`event_name` en
              `CommentResponseSimple`), así que la lista no cuesta una petición
              por línea.
            */}
            {comentarios.map((c) => (
              <p className="ev-perfil__comentario" key={c.id}>
                <span className="ev-perfil__comentario-texto">{c.texto}</span>
                <span className="ev-perfil__comentario-meta">
                  {[c.evento, c.hace].filter(Boolean).join(' · ')}
                </span>
              </p>
            ))}
          </Bloque>
        )}

        {/* -------------------------------------------------- seguimiento */}
        {/*
          **Las dos listas de seguimiento no se pintan, y es una decisión de
          producto de Daniel del 25 de agosto de 2026: los seguidores no van.**

          No hay tabla de seguidores en el backend ni está en el plan maestro, así
          que «a quién sigues» y «quién te sigue» solo sabrían enseñar un cero. Es
          la misma regla con la que el menú lateral se quita «Notificaciones» y con
          la que el catálogo de pago retira «seguidores»: una fila que solo sabe
          decir «no» no se pone.

          Lo demás de esta pantalla que depende de seguidores —los niveles de
          visibilidad de cada bloque, seguir, silenciar— **se apaga solo**: la app
          no pasa `nivel` ni los manejadores, y sin ellos ni el ojo ni los botones
          se dibujan. Se deja escrito así, y no borrado, porque el día que exista
          ese backend esto vuelve pasando props y sin rediseñar nada.
        */}

        {/* La invitación a organizar **no** está aquí: vive en el menú, que es
            de donde se sale a todas partes. Lo que sí se queda es el estado de
            la solicitud, porque este es el sitio al que uno viene a comprobar
            en qué quedó lo suyo. */}
        {esMio && enRevision && (
          <div className="ev-perfil__revision">
            <Badge variant="warning" icon="hourglass-split">
              Solicitud en revisión
            </Badge>
            <p className="ev-perfil__zona">Te avisamos en cuanto puedas publicar.</p>
          </div>
        )}

        {/* ------------------------------------------------------- cuenta */}

        {/* Solo aquí y no en el menú: la contraseña se cambia una vez al año y
            no merece sitio permanente entre las cosas del día a día. */}
        {esMio && (
          <section className="ev-perfil__bloque">
            <p className="ev-perfil__bloque-titulo">Tu cuenta</p>
            <div className="ev-perfil__plegado">
              <button type="button" className="ev-perfil__actividad" onClick={onCambiarClave}>
                <i className="bi bi-key" aria-hidden="true" />
                <span className="ev-perfil__actividad-texto">Cambiar contraseña</span>
                <i className="bi bi-chevron-right" aria-hidden="true" />
              </button>
              <button type="button" className="ev-perfil__actividad" onClick={onEditarDatos}>
                <i className="bi bi-pencil" aria-hidden="true" />
                <span className="ev-perfil__actividad-texto">Editar mis datos</span>
                <i className="bi bi-chevron-right" aria-hidden="true" />
              </button>
            </div>
          </section>
        )}
      </div>
    </>
  )
}

export default PerfilAsistente
