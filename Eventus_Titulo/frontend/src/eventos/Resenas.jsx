import { useEffect, useRef, useState } from 'react'

import Badge from '../ui/Badge'
import Button from '../ui/Button'
import Estrellas from './Estrellas'
import { haceCuanto, nota as formatoDeNota } from './formato'
import { puedeResenarse } from './resenar'

/**
 * Las reseñas de un evento, y el sitio donde se deja una.
 *
 * ------------------------------------------------------------------------
 * Esto es lo que faltaba
 * ------------------------------------------------------------------------
 * Hasta ahora el sistema de reseñas era **solo de lectura**: estaban sembradas,
 * alimentaban la nota del organizador y la extracción de aspectos, y se leían en
 * su perfil y en la evaluación del dueño. **No había ninguna forma de escribir
 * una.** Aquí está.
 *
 * ------------------------------------------------------------------------
 * Durante o después, nunca antes
 * ------------------------------------------------------------------------
 * Se abre **cuando el evento empieza** y no cuando termina (ver `resenar.js`). Un
 * festival de tres días que arrancó ayer se puede reseñar hoy; con la puerta en el
 * final, no se habría podido hasta pasado mañana.
 *
 * Y antes no se puede, pero **se dice cuándo se podrá** en vez de no enseñar nada:
 * una función que aparece sola un día sin haberse anunciado no se descubre.
 *
 * ------------------------------------------------------------------------
 * El sello «Asistió» no lo pone quien escribe
 * ------------------------------------------------------------------------
 * Es lo único que separa la opinión de alguien que estuvo de la de alguien que
 * pasaba por ahí, así que **no puede ser una casilla del formulario**. Se deriva
 * de la asistencia, y mientras no exista control de acceso la respuesta honesta es
 * «no verificado» para todo el mundo. Por eso la nota se enseña en dos cifras
 * separadas y no en una.
 */

/** De 1 a 5, con el teclado incluido: un grupo de radios, no cinco botones. */
const Puntuar = ({ nota, onNota }) => (
  <fieldset className="ev-resenar__nota">
    <legend>Tu nota</legend>
    <div className="ev-resenar__estrellas">
      {[1, 2, 3, 4, 5].map((n) => (
        <label
          key={n}
          className={`ev-resenar__estrella${nota >= n ? ' ev-resenar__estrella--puesta' : ''}`}
          title={`${n} de 5`}
        >
          <input
            type="radio"
            name="nota"
            value={n}
            checked={nota === n}
            onChange={() => onNota(n)}
          />
          <i className={`bi bi-star${nota >= n ? '-fill' : ''}`} aria-hidden="true" />
          <span className="ev-resenar__oculto">{n} de 5</span>
        </label>
      ))}
    </div>
  </fieldset>
)

const Resenas = ({
  evento,
  resenas = [],
  nota,
  registrado = false,
  // Si esta persona ya reseñó este evento. Se recibe resuelto: el componente no
  // sabe quién es nadie.
  miResena = null,
  onEnviar,
  onEntrar,
  // Al llegar desde la notificación «deja tu reseña», el formulario se enfoca solo.
  enfocar = false,
}) => {
  const [nuevaNota, setNuevaNota] = useState(0)
  const [texto, setTexto] = useState('')
  const cajaRef = useRef(null)

  const estado = puedeResenarse(evento)

  /*
   * «Las demás» son las demás de verdad.
   *
   * La lista de abajo recibe **todas** las reseñas del evento, la propia
   * incluida, y arriba ya se enseña la propia en su recuadro «Tu reseña». Sin
   * este filtro, quien acababa de escribir la suya la veía dos veces y parecía
   * que se hubiera enviado dos veces —no se envía: en la base hay una sola, y
   * el servidor lo impide igualmente—, pero el susto es real.
   *
   * Se filtra por `id` y no por autor porque el componente no sabe quién es
   * nadie: `miResena` le llega ya resuelta desde fuera, y su `id` es lo único
   * que hace falta para reconocerla.
   */
  const demas = miResena ? resenas.filter((r) => r.id !== miResena.id) : resenas

  /*
   * Enfocar al llegar desde la notificación. Sin esto, la notificación abre la
   * ficha y deja al usuario buscando el formulario entre el resto del contenido,
   * que es justo el paso que la notificación venía a ahorrar.
   */
  useEffect(() => {
    if (!enfocar || !cajaRef.current) return
    cajaRef.current.scrollIntoView({ block: 'center', behavior: 'smooth' })
    cajaRef.current.querySelector('input,textarea')?.focus({ preventScroll: true })
  }, [enfocar])

  return (
    <section className="ev-resenas" ref={cajaRef}>
      <p className="ev-perfil__bloque-titulo">
        Reseñas
        {resenas.length > 0 && <span className="ev-perfil__cuenta">{resenas.length}</span>}
      </p>

      {/* La nota, en dos cifras separadas: mezclarlas escondería lo único que
          importa, que es si quien puntuó estuvo ahí. */}
      {nota?.todas?.nota != null && (
        <p className="ev-resenas__nota">
          <strong>
            {formatoDeNota(nota.verificadas.nota ?? nota.todas.nota)}
            <Estrellas nota={nota.verificadas.nota ?? nota.todas.nota} />
          </strong>
          <span>
            {nota.verificadas.cuantas > 0
              ? `${nota.verificadas.cuantas} de quienes asistieron`
              : 'ninguna verificada todavía'}
            {nota.todas.cuantas > nota.verificadas.cuantas &&
              ` · ${nota.todas.cuantas} en total`}
          </span>
        </p>
      )}

      {/* ------------------------------------------------- dejar una reseña */}

      {!estado.puede ? (
        /* Antes del evento no se puede, y se dice cuándo se podrá. Una reseña
           anterior al evento no opina del evento: opina de la expectativa. */
        <p className="ev-resenas__aviso">
          <i className="bi bi-hourglass" aria-hidden="true" />
          Podrás reseñarlo cuando empiece, {haceCuanto(evento?.starts_at)}.
        </p>
      ) : !registrado ? (
        <p className="ev-resenas__aviso">
          <i className="bi bi-star" aria-hidden="true" />
          Reseñar pide cuenta.{' '}
          <button type="button" className="ev-eval__enlace" onClick={onEntrar}>
            Iniciar sesión
          </button>
        </p>
      ) : miResena ? (
        /* Ya reseñó. Se le enseña la suya en vez de otro formulario vacío: un
           formulario que no sabe que ya escribiste invita a escribir dos veces. */
        <div className="ev-resenas__mia">
          <p className="ev-resenas__mia-titulo">
            <i className="bi bi-check-circle-fill" aria-hidden="true" />
            Tu reseña
          </p>
          <p className="ev-resenas__resena-nota">
            <Estrellas nota={miResena.nota} />
            <span>{haceCuanto(miResena.fecha)}</span>
          </p>
          <p className="ev-resenas__resena-texto">{miResena.texto}</p>
        </div>
      ) : (
        <div className="ev-resenar">
          {/* Si está ocurriendo se dice: reseñar a mitad de algo es legítimo, y
              saberlo cambia lo que uno escribe. */}
          {estado.enCurso && (
            <p className="ev-resenas__aviso ev-resenas__aviso--curso">
              <i className="bi bi-broadcast" aria-hidden="true" />
              Está ocurriendo ahora. Puedes reseñarlo ya y no hace falta esperar a
              que termine.
            </p>
          )}

          <Puntuar nota={nuevaNota} onNota={setNuevaNota} />

          <label className="ev-punto__campo">
            <span>Qué tal estuvo</span>
            <textarea
              rows={3}
              value={texto}
              maxLength={600}
              onChange={(e) => setTexto(e.target.value)}
              placeholder="Si empezó a la hora, cómo se escuchaba, si costó entrar…"
            />
          </label>
          {/*
            El texto ayuda a que la reseña sirva de algo, pero **no es
            obligatorio**: una nota sin palabras sigue contando para la media, y
            exigir un párrafo para puntuar deja fuera a la mayoría. Lo que se
            explica es para qué sirve escribir.
          */}
          <p className="ev-crear__ayuda">
            La nota basta. Si escribes, ayudas a quien todavía no decide — y el
            organizador ve qué se repite.
          </p>

          <Button
            variant="accent"
            icon="send"
            block
            disabled={nuevaNota === 0}
            onClick={() => {
              onEnviar?.({ nota: nuevaNota, texto: texto.trim() })
              setNuevaNota(0)
              setTexto('')
            }}
          >
            Enviar reseña
          </Button>
          {nuevaNota === 0 && (
            <p className="ev-crear__ayuda">Falta la nota: toca una estrella.</p>
          )}
        </div>
      )}

      {/* -------------------------------------------------------- las demás */}

      {demas.length > 0 && (
        <div className="ev-resenas__lista">
          {demas.map((r) => (
            <article className="ev-resenas__resena" key={r.id}>
              <p className="ev-resenas__resena-meta">
                <strong>{r.autor}</strong>
                {/* El sello no lo pone quien escribe: se deriva de la asistencia. */}
                {r.asistio && (
                  <Badge variant="success" icon="check-circle-fill">
                    Asistió
                  </Badge>
                )}
                <span>{haceCuanto(r.fecha)}</span>
              </p>
              <p className="ev-resenas__resena-nota">
                <Estrellas nota={r.nota} />
              </p>
              {r.texto && <p className="ev-resenas__resena-texto">{r.texto}</p>}
            </article>
          ))}
        </div>
      )}
    </section>
  )
}

export default Resenas
