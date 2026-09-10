import { useRef } from 'react'

import Badge from '../ui/Badge'
import Button from '../ui/Button'
import usePasador from '../ui/usePasador'
import { cuando } from './formato'

/**
 * Lo que se te ofrece al abrir.
 *
 * ------------------------------------------------------------------------
 * Un evento a la vez, no una lista
 * ------------------------------------------------------------------------
 * La primera versión era una lista de tres filas, y era un error: **se veía
 * igual que el resto de la aplicación**, así que no llamaba la atención de nada.
 * Una lista invita a repasar; esto tiene que invitar a mirar *una* cosa.
 *
 * Así que el evento es el protagonista: una imagen grande, su nombre, un gancho
 * y sus datos. Para pasar al siguiente hay flechas `‹ ›`, puntos, y **arrastrar
 * con el dedo**, que es lo que la gente intenta primero. El paso lo hace el
 * navegador con `scroll-snap` (ver `usePasador`), así que la inercia es la del
 * sistema y no hay nada que reimplementar.
 *
 * ------------------------------------------------------------------------
 * Centrada, y aun así **no es un modal**
 * ------------------------------------------------------------------------
 * Va en el centro de la pantalla, en celular y en escritorio, porque es donde
 * más atención capta y para eso existe. Pero **no lleva velo y no bloquea**: el
 * mapa se sigue moviendo con ella abierta, igual que la ficha de un evento. Esa
 * es la línea que la separa de un intersticial —el patrón más odiado de la web—
 * y la que mantiene en pie la regla de `mapa-primero.md`: en Eventus las cosas
 * flotan sobre el mapa, no lo tapan.
 *
 * Se cierra con su ✕ y **la salida va animada**, como todas las tarjetas del
 * proyecto: una tarjeta que desaparece de golpe se lee como un fallo de pintado,
 * y era el bug de la primera versión.
 *
 * ------------------------------------------------------------------------
 * **Aquí solo entran eventos pagados**
 * ------------------------------------------------------------------------
 * Es el inventario publicitario de la apertura y nada más. Se probó mezclando lo
 * pagado con coincidencias orgánicas y Daniel lo descartó: la tarjeta del
 * principio es la publicidad.
 *
 * Con eso, **la tarjeta es un anuncio** y ya no pasa la prueba de «si se quitara
 * lo pagado, ¿quedaría algo útil?». Así que lo que la mantiene aceptable es todo
 * lo demás, y no se puede tocar sin volver a hablarlo: no bloquea, se descarta,
 * sale una vez por sesión, **exige coincidir** con los intereses y la zona, y
 * **si nada pagado coincide no hay tarjeta** —no se rellena con orgánicos para
 * que salga algo—. La regla completa está en `recomendar.js`.
 *
 * Por eso todas las láminas llevan el rótulo y la medalla: no es que unas sí y
 * otras no, es que aquí todas lo son. Y como todas lo son, `pagado` no decide
 * nada dentro de la lámina — se conserva para que el componente siga sirviendo
 * si algún día vuelve a mezclarse.
 *
 * Cuando un organizador promociona, elige **qué imagen** se ve aquí y escribe
 * **su propio gancho**: es su anuncio, así que el texto es suyo. Lo que no
 * elige es el rótulo «Promocionado», que va siempre y en el mismo sitio.
 */

/* Una lámina: un evento con su protagonismo. */
const Lamina = ({ elegido, onAbrir }) => {
  const { evento, porQue, pagado, gancho, imagen } = elegido
  // La imagen que eligió el organizador si promocionó; si no, la primera del
  // evento. El respaldo es el mismo placeholder que usa el resto.
  const foto = imagen ?? evento.images?.[0] ?? '/placeholder-event.svg'
  /*
   * El gancho del organizador manda sobre la descripción del evento: lo escribió
   * para esto. Sin gancho, la descripción, recortada por CSS y no por JS —así el
   * corte se adapta al ancho real en vez de a un número de caracteres que
   * acierta en un solo tamaño de pantalla—.
   */
  const texto = gancho ?? evento.description

  return (
    <article className="ev-parati__lamina">
      <div className="ev-parati__foto">
        <img
          src={foto}
          alt={evento.name}
          draggable={false}
          onError={(e) => {
            e.currentTarget.onerror = null
            e.currentTarget.src = '/placeholder-event.svg'
          }}
        />
        <div className="ev-parati__sobre-foto">
          {pagado && (
            /* Siempre «Promocionado», nunca «Destacado» —que afirma un mérito
               que nadie ha juzgado—, y en neutro y nunca en lima: el acento es
               el token de «la acción principal» y gastarlo aquí sería vender la
               atención de la propia marca. */
            <Badge variant="neutral" icon="megaphone">
              Promocionado
            </Badge>
          )}
          <Badge variant="brand">{evento.category?.name}</Badge>
        </div>

        {/* La misma medalla que en la lista, en el mismo sitio. Un símbolo que
            significa una cosa en una pantalla y otra en la siguiente no
            significa nada: la esquina superior derecha de la imagen es «esto lo
            pagó su organizador», aquí y en la lista. */}
        {pagado && (
          <span className="ev-medalla ev-parati__medalla" title="Evento promocionado" aria-hidden="true">
            <i className="bi bi-star-fill" />
          </span>
        )}
      </div>

      <div className="ev-parati__cuerpo">
        <h3 className="ev-parati__nombre">{evento.name}</h3>
        <p className="ev-parati__texto">{texto}</p>
        <p className="ev-parati__datos">
          <span>
            <i className="bi bi-calendar-event" aria-hidden="true" />
            {cuando(evento)}
          </span>
          <span>
            <i className="bi bi-geo-alt" aria-hidden="true" />
            {evento.location}
          </span>
        </p>
        {/* Por qué se te ofrece. Una recomendación que no dice de dónde sale no
            se puede evaluar ni corregir: si el motivo está mal, hay que poder
            verlo para arreglar los intereses. */}
        <p className="ev-parati__porque">
          <i className="bi bi-stars" aria-hidden="true" />
          {porQue}
        </p>
        <Button variant="accent" icon="arrow-right" block onClick={() => onAbrir?.(evento)}>
          Ver el evento
        </Button>
      </div>
    </article>
  )
}

const ParaTi = ({ elegidos = [], saliendo = false, onAbrir, onCerrar, onVerTodo }) => {
  const pistaRef = useRef(null)
  const { activa, varias, irA, anterior, siguiente, alTeclear, enElPrimero, enElUltimo } =
    usePasador(pistaRef, elegidos.length)

  if (elegidos.length === 0) return null

  return (
    <>
      {/*
        El velo. Apaga y desenfoca todo lo que queda por detrás mientras la
        tarjeta está puesta.

        Es un cambio de criterio de Daniel del 10 de septiembre de 2026: antes lo
        único que la despegaba del mapa era su propia sombra, y con un mapa lleno
        de pines de colores debajo eso no basta para que se lea como «esto es
        para ti» en vez de como un cartel más flotando.

        Es un `button` y no un `div` porque **se puede pulsar para cerrar**: quien
        toca fuera de una tarjeta que ocupa el centro de la pantalla está diciendo
        que ya la ha visto, y obligarle a apuntar a la ✕ es cobrarle un gesto de
        más. Y siendo un botón, se anuncia y se alcanza con el teclado en vez de
        ser una trampa invisible.
      */}
      <button
        type="button"
        className={`ev-parati__velo${saliendo ? ' ev-parati__velo--saliendo' : ''}`}
        onClick={onCerrar}
        aria-label="Cerrar las sugerencias"
      />

      <section
      className={`ev-parati${saliendo ? ' ev-parati--saliendo' : ''}`}
      aria-label="Para ti esta semana"
    >
      <div className="ev-parati__cabecera">
        <p className="ev-parati__titulo">Para ti esta semana</p>
        <button
          type="button"
          className="va__ficha-cerrar"
          onClick={onCerrar}
          aria-label="Cerrar las sugerencias"
        >
          <i className="bi bi-x-lg" aria-hidden="true" />
        </button>
      </div>

      <div
        className="ev-parati__pista"
        ref={pistaRef}
        tabIndex={varias ? 0 : undefined}
        onKeyDown={alTeclear}
        role={varias ? 'group' : undefined}
        aria-roledescription={varias ? 'carrusel' : undefined}
      >
        {elegidos.map((el) => (
          <Lamina key={el.evento.id} elegido={el} onAbrir={onAbrir} />
        ))}
      </div>

      {varias && (
        <>
          {/* Las flechas van fuera de la pista y por encima de la foto: dentro
              del contenedor con scroll se irían con el desplazamiento. */}
          <button
            type="button"
            className="ev-parati__flecha ev-parati__flecha--izq"
            onClick={anterior}
            disabled={enElPrimero}
            aria-label="Sugerencia anterior"
          >
            <i className="bi bi-chevron-left" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="ev-parati__flecha ev-parati__flecha--der"
            onClick={siguiente}
            disabled={enElUltimo}
            aria-label="Sugerencia siguiente"
          >
            <i className="bi bi-chevron-right" aria-hidden="true" />
          </button>
        </>
      )}

      <div className="ev-parati__pie">
        {varias && (
          <div className="ev-parati__puntos">
            {elegidos.map((el, i) => (
              <button
                type="button"
                key={el.evento.id}
                className={`ev-parati__punto${i === activa ? ' ev-parati__punto--activo' : ''}`}
                onClick={(e) => irA(i, e)}
                aria-label={`Ir a la sugerencia ${i + 1} de ${elegidos.length}`}
                aria-current={i === activa || undefined}
              />
            ))}
          </div>
        )}
        {onVerTodo && (
          <button type="button" className="ev-parati__todo" onClick={onVerTodo}>
            Ver todo lo que hay cerca
            <i className="bi bi-chevron-right" aria-hidden="true" />
          </button>
        )}
      </div>
      </section>
    </>
  )
}

export default ParaTi
