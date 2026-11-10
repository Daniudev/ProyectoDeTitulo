import { useRef } from 'react'

import Button from '../ui/Button'
import { Comentarios, Compartir, DetalleEvento, Resenas, yaPaso } from '../eventos'
import { useSobra, velo } from './ayudantes'

/**
 * La ficha del evento: un panel que flota sobre el mapa **sin bloquearlo**.
 *
 * ------------------------------------------------------------------------
 * Esta es la diferencia de fondo con lo que había
 * ------------------------------------------------------------------------
 * El comentario del prototipo lo dice entero: «Flota sobre el mapa y NO lo
 * bloquea: se puede seguir moviendo el mapa con la ficha abierta, igual que en
 * el Eventus original, donde era una `.event-card` en `position: absolute` y no
 * un modal».
 *
 * `EventCard.jsx` era un modal: fondo oscuro, mapa inerte, foco atrapado. Esta
 * ficha es un `aside` posicionado, así que se puede arrastrar el mapa mientras
 * está abierta — que es justo lo que quiere quien está mirando dónde cae un
 * evento.
 *
 * Y por eso **no usa `ui/Modal`**: todo lo que `Modal` aporta —el foco atrapado,
 * el fondo bloqueado, el scroll congelado— es precisamente lo que aquí hay que
 * no hacer.
 *
 * ------------------------------------------------------------------------
 * El pie tiene dos versiones y ninguna es «botones apagados»
 * ------------------------------------------------------------------------
 * Con cuenta: guardar, me gusta, compartir, reportar, centrar en el mapa y el
 * RSVP. Sin cuenta: compartir —que no actúa sobre tu cuenta sino sobre alguien
 * que todavía no está aquí— más una frase que dice qué se gana al entrar.
 *
 * Es el mismo criterio que en los comentarios: «una función escondida no
 * convence a nadie de registrarse, y una función que no responde tampoco».
 *
 * ------------------------------------------------------------------------
 * Dos detalles del original que se conservan
 * ------------------------------------------------------------------------
 * El icono de «centrar en el mapa» es **el mismo pin** que lleva «ver en el
 * mapa» en las tarjetas de la lista. Su comentario dice que Daniel lo señaló:
 * son el mismo gesto pedido desde dos sitios, y dos iconos distintos para la
 * misma acción se aprenden como dos acciones distintas.
 *
 * Y el RSVP no se ofrece en un evento que ya pasó: «decir que vas a ir a lo de
 * la semana pasada no significa nada».
 */
const Ficha = ({
  evento,
  registrado = false,
  saliendo = false,
  hojaAbierta = false,
  // Interacciones
  guardado = false,
  meGusta = false,
  voyAIr = false,
  cuposDisponibles = null,
  dijeronQueIran = 0,
  onGuardar,
  onMeGusta,
  onRsvp,
  onCentrarEnElMapa,
  onReportar,
  onCerrar,
  onEntrar,
  onVerPerfil,
  // Abrir el calendario del recinto. Sin él, la fila no se dibuja.
  onCalendarioDelLugar,
  /*
   * La vuelta al punto compartido, cuando se llegó desde uno.
   *
   * `{ total }` y `onVolver`. Va **encima de la cabecera** y no como un botón más
   * del pie: es navegación, no una acción sobre el evento, y mezclarla con
   * guardar y me gusta la convertiría en una de ellas.
   *
   * La ✕ cierra —es «ya está», no «llévame un paso atrás»—, y para lo segundo
   * está esto. Sin esta vuelta, entrar en uno de los cinco eventos del Estadio
   * Nacional significaba perder los otros cuatro y tener que encontrar el racimo
   * otra vez.
   */
  grupo = null,
  onVolverAlGrupo,
  // Reseñas
  resenas = [],
  notaDeResenas = null,
  miResena = null,
  onEnviarResena,
  avisoResena = null,
  // Comentarios
  comentarios = [],
  textoComentario = '',
  onTextoComentario,
  enviandoComentario = false,
  onEnviarComentario,
}) => {
  const cuerpoRef = useRef(null)
  const fichaSobra = useSobra(cuerpoRef, 'y', [evento?.id, comentarios.length, resenas.length])

  if (!evento) return null

  const clase = [
    'va__ficha',
    hojaAbierta ? '' : 'va__ficha--sola',
    saliendo ? 'va__ficha--saliendo' : '',
  ]
    .filter(Boolean)
    .join(' ')

  const pasado = yaPaso(evento)

  return (
    <aside className={clase} aria-label={`Ficha de ${evento.name}`}>
      {grupo && (
        <button type="button" className="va__ficha-volver" onClick={onVolverAlGrupo}>
          <i className="bi bi-chevron-left" aria-hidden="true" />
          Eventos aquí
          <span className="va__ficha-volver-cuenta">{grupo.total}</span>
        </button>
      )}

      <div className="va__ficha-cabecera">
        <div>
          <h2 className="va__ficha-titulo">{evento.name}</h2>
          <p className="va__ficha-lugar">{evento.location}</p>
        </div>
        <button
          type="button"
          className="va__ficha-cerrar"
          onClick={onCerrar}
          aria-label="Cerrar la ficha"
        >
          <i className="bi bi-x-lg" aria-hidden="true" />
        </button>
      </div>

      <div className="va__ficha-cuerpo" style={velo(fichaSobra)} ref={cuerpoRef}>
        <DetalleEvento evento={evento} registrado={registrado} onVerPerfil={onVerPerfil} />

        {/*
          Cuánta gente dijo que irá, con las palabras del backend.

          «Dijeron que irán» y nunca «asistentes»: una intención declarada
          sobreestima siempre, y quien monte logística creyendo que este número
          es aforo comprometido fue dañado por la pantalla.
        */}
        {!pasado && (
          <p className="va__ficha-lugar">
            {dijeronQueIran === 0
              ? 'Nadie ha dicho que irá todavía'
              : `${dijeronQueIran} ${dijeronQueIran === 1 ? 'persona dijo' : 'personas dijeron'} que irá${dijeronQueIran === 1 ? '' : 'n'}`}
            {evento.max_attendees != null && cuposDisponibles != null && (
              <> · {cuposDisponibles} de {evento.max_attendees} libres</>
            )}
          </p>
        )}

        {/*
          Qué más pasa en este mismo lugar.

          Va aquí, pegado a la ficha del evento, porque la pregunta nace mirándolo:
          «¿y qué más hacen en la Plaza Ñuñoa?». Puesto en el menú sería una
          pantalla que hay que ir a buscar sabiendo de antemano qué se quiere.

          Solo si hay algo que enseñar: un calendario de un evento es un calendario
          vacío con un punto.
        */}
        {onCalendarioDelLugar && (
          <button
            type="button"
            className="va__ficha-volver"
            onClick={() => onCalendarioDelLugar(evento)}
          >
            <i className="bi bi-calendar3" aria-hidden="true" />
            Qué más pasa en {evento.location}
          </button>
        )}

        <Comentarios
          comentarios={comentarios}
          registrado={registrado}
          onEntrar={onEntrar}
          texto={textoComentario}
          onTexto={onTextoComentario}
          enviando={enviandoComentario}
          onEnviar={onEnviarComentario}
        />

        {/*
          Las reseñas van **debajo de los comentarios y no mezcladas con ellos**:
          los comentarios son preguntas de antes y las reseñas opinión de
          después, y juntarlas sería juntar dos conversaciones que ocurren en
          momentos distintos. Es la misma separación que hay en el backend, donde
          `Comment` y `Review` son dos tablas y no una con un campo.
        */}
        {/*
          El rechazo del servidor, escrito en la pantalla.

          Va aquí y no dentro de `Resenas` porque ese componente está portado
          verbatim y no tiene por qué saber de códigos HTTP. Y va escrito en vez
          de en consola porque el 409 es esperable: la pantalla abre el
          formulario en cuanto el evento empieza y el servicio lo exige
          terminado, así que hay una franja real en la que pasa.
        */}
        {avisoResena && (
          <p className="ev-resenas__aviso" role="alert">
            <i className="bi bi-exclamation-triangle" aria-hidden="true" />
            {avisoResena}
          </p>
        )}

        <Resenas
          evento={evento}
          resenas={resenas}
          nota={notaDeResenas}
          registrado={registrado}
          miResena={miResena}
          onEnviar={onEnviarResena}
          onEntrar={onEntrar}
        />
      </div>

      {registrado ? (
        <div className="va__ficha-pie">
          <Button
            variant="ghost"
            icon={guardado ? 'bookmark-fill' : 'bookmark'}
            aria-label={guardado ? 'Quitar de guardados' : 'Guardar'}
            onClick={onGuardar}
          />
          <Button
            variant="ghost"
            icon={meGusta ? 'heart-fill' : 'heart'}
            aria-label={meGusta ? 'Quitar me gusta' : 'Me gusta'}
            onClick={onMeGusta}
          />
          <Compartir evento={evento} alInicio />
          {/* Quien llega a la ficha para mirar de cerca algo que le chirría es
              justo quien va a reportarlo. */}
          <Button
            variant="ghost"
            icon="flag"
            aria-label={`Reportar ${evento.name}`}
            onClick={onReportar}
          />

          {/* Llevar el mapa al evento va pegado a la acción principal porque las
              dos son «qué hago con este evento», y separado de guardar y me
              gusta, que son «qué hago con mi cuenta». */}
          <div className="va__ficha-acciones">
            <Button
              variant="ghost"
              icon="geo-alt"
              onClick={onCentrarEnElMapa}
              aria-label="Centrar el evento en el mapa"
            />
            {!pasado && (
              <Button
                variant={voyAIr ? 'outline' : 'accent'}
                icon={voyAIr ? 'check-circle-fill' : 'check-lg'}
                disabled={!voyAIr && cuposDisponibles === 0}
                onClick={onRsvp}
              >
                {voyAIr ? 'Vas a ir' : cuposDisponibles === 0 ? 'Aforo completo' : 'Voy a ir'}
              </Button>
            )}
          </div>
        </div>
      ) : (
        /* Compartir también sin cuenta, y por eso está fuera de la frase de
           invitación en vez de dentro de lo que se gana al entrar: es lo único
           del pie que no actúa sobre tu cuenta sino sobre alguien que todavía no
           está aquí. */
        <div className="va__ficha-pie va__ficha-pie--invitacion">
          <Compartir evento={evento} alInicio />
          <p className="va__ficha-invitacion">
            Guardar, centrar en el mapa y avisar de que vas piden cuenta.
          </p>
          <Button variant="outline" size="sm" icon="box-arrow-in-right" onClick={onEntrar}>
            Iniciar sesión
          </Button>
        </div>
      )}
    </aside>
  )
}

export default Ficha
