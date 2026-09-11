import { useState } from 'react'

import Badge from '../ui/Badge'
import Button from '../ui/Button'
import { cuando } from './formato'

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
 *
 * ------------------------------------------------------------------------
 * Sin reparto de visibilidad, porque no hay a quién repartirle
 * ------------------------------------------------------------------------
 *
 * Cada bloque llevaba su ojo —«Solo yo», «Seguidores», «Cualquiera»— y se ha
 * retirado: ver la nota donde vivía `Ojo`. La versión corta es que los tres
 * niveles necesitan seguidores y no los hay, así que nadie puede llegar al
 * perfil de otro y no había nada que repartir.
 *
 * ------------------------------------------------------------------------
 * El de otra persona
 * ------------------------------------------------------------------------
 *
 * `esMio` en falso sigue en pie y enseña menos: solo los bloques que `alcanzo`
 * deja pasar, y nada de la cuenta. Hoy no hay forma de llegar ahí desde la app
 * —haría falta un perfil público de asistente—, pero la pantalla ya lo
 * distingue y quitarlo sería rehacerlo el día que exista.
 *
 * No lleva cifras de seguidores ni de seguidos. Un perfil de asistente no
 * compite por audiencia; el número solo invitaría a hacerlo.
 */

/*
 * Aquí vivía `Ojo`: el botón que ciclaba «Solo yo» → «Seguidores» →
 * «Cualquiera» para decidir hasta dónde llegaba cada bloque.
 *
 * Se retira porque no decidía nada. `App.jsx` nunca pasó `onCambiarVisibilidad`
 * ni `usuario.visible`, así que pulsarlo no hacía nada y se pintaba siempre en
 * «Solo yo», que es el valor por defecto y no una elección de nadie. Y no era un
 * cable suelto que hubiera que enchufar: **los tres niveles se apoyan en
 * seguidores, y no hay seguidores** —decisión del 25 de agosto de 2026—, así que
 * no existe la pantalla desde la que alguien pueda ver el perfil de otro. Un
 * repartidor de audiencia sin audiencia que repartir.
 *
 * `visibilidad.js` se queda con sus tres niveles escritos, ya sin nadie que lo
 * importe: si vuelven los seguidores, vuelve con ellos.
 */

/**
 * Un bloque de actividad: cuántos hay, y la lista al desplegarlo.
 *
 * Con cuenta **y** lista, no solo cuenta: el número dice cuánto has hecho y la
 * lista dice el qué, que es de lo que sirve un historial. Plegado por defecto
 * porque son cuatro bloques y abiertos de golpe serían una pared.
 */
const Bloque = ({ icono, titulo, elementos, children }) => {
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
                  ? 'Tus intereses se generan con tus interacciones: me gusta, guardados y a lo que vas.'
                  : 'Tus intereses se generan con tus interacciones: da me gusta, guarda eventos o di que vas a alguno.'}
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

          Seguir y silenciar siguen apagándose solos: la app no pasa sus
          manejadores y sin ellos los botones no se dibujan. Se dejan escritos, y
          no borrados, porque el día que exista ese backend vuelven pasando props
          y sin rediseñar nada.

          Los niveles de visibilidad **sí se borraron**, y por eso no están en la
          lista de arriba: apagarse solos era justamente el problema —el ojo se
          pintaba igual, en «Solo yo», y no hacía nada al pulsarlo—. Un control
          que se dibuja sin poder decidir no es una pieza esperando su backend,
          es una promesa falsa. Ver la nota donde vivía `Ojo`.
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
