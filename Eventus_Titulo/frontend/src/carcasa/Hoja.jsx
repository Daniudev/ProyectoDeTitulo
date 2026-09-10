import { useCallback, useEffect, useMemo, useRef } from 'react'

import { repartirPromocionados, TarjetaEvento } from '../eventos'
import { ANCHO_PANEL, useEsCompacta, useSobra, velo } from './ayudantes'

/** Cuánto asoma la hoja recogida. Es por donde se vuelve a subirla. */
const ASOMO = 96

/**
 * La hoja inferior con la lista de eventos.
 *
 * Extraída de `prototipo/VistaApp.jsx` (bloque `va__hoja`) con su arrastre y sus
 * dos posiciones.
 *
 * ------------------------------------------------------------------------
 * Por qué importa para las tarjetas
 * ------------------------------------------------------------------------
 * `.ev-card` **no tiene ancho propio**: toma el de su contenedor. Ese contenedor
 * es `va__hoja-lista`, una columna con `gap` donde las tarjetas van a ancho
 * completo y apiladas.
 *
 * Hasta ahora las tarjetas portadas vivían en la rejilla de Bootstrap
 * (`col-md-6 col-lg-4`), o sea en tres columnas: por eso sus tamaños y
 * posiciones no eran los del prototipo aunque el componente sí lo fuera. **La
 * tarjeta no puede tener el tamaño correcto hasta que esté en su contenedor.**
 *
 * ------------------------------------------------------------------------
 * Dos posiciones, no tres
 * ------------------------------------------------------------------------
 * El comentario original lo explica: había una intermedia al 52 % y se quitó
 * porque «la hoja o la estás usando o quieres el mapa, y el punto medio no
 * servía para ninguna de las dos cosas». Además convertía el gesto en una
 * lotería de tres destinos, que es lo que hacía que soltar no se sintiera
 * predecible.
 *
 * Al soltar se ancla a la más cercana de las dos y no se queda donde el dedo la
 * dejó: una hoja a media altura arbitraria recorta el mapa sin motivo.
 *
 * ------------------------------------------------------------------------
 * El asa es un botón, y eso no es un detalle
 * ------------------------------------------------------------------------
 * Es el área de arrastre **y** un botón. Sin lo segundo la hoja solo se abriría
 * con un gesto, que no existe con teclado.
 *
 * El arrastre solo se aplica en pantalla estrecha: por encima de
 * `ANCHO_PANEL` la hoja es un panel lateral y no hay nada que arrastrar —
 * aplicarle el `transform` lo sacaría de la pantalla.
 */
const Hoja = ({
  eventos = [],
  categoria = 'Todos',
  saliendo = false,
  /*
   * La posición la manda el padre, no la hoja.
   *
   * Y esto es del prototipo, donde `posicion` vive en `VistaApp` y no dentro del
   * bloque de la hoja. La razón es que quien la mueve casi nunca es el asa:
   * abrir una ficha la recoge —«un marcador abre la ficha y aparta la hoja, o la
   * taparía»— y abrirla desde el menú la despliega entera. Con el estado dentro,
   * el padre no podría hacer ni una de las dos cosas.
   */
  posicion = 'maxima',
  onPosicion,
  onAbrirEvento,
  onVerEnElMapa,
  onCerrar,
  onReportar,
  registrado = false,
}) => {
  const hojaRef = useRef(null)
  const listaRef = useRef(null)
  const inicioRef = useRef(null)
  const arrastreRef = useRef(null)
  const arrastroElAsa = useRef(false)

  const esCompacta = useEsCompacta()
  const listaSobra = useSobra(listaRef, 'y', [eventos.length, posicion])

  /*
   * Cómo se reparten los eventos pagados por la lista.
   *
   * La regla vive en `eventos/recomendar.js` y no aquí: es negocio, no pintado,
   * así que se puede medir sin abrir un navegador. Hace dos colocaciones a la
   * vez —los tres primeros huecos reservados, y luego uno cada diez orgánicos,
   * al estilo de las aplicaciones que intercalan publicidad en un hilo—.
   *
   * Y **cada pagado aparece una sola vez**, que es la diferencia con «1 cada 10»
   * a secas: una app de vídeos tiene miles de anunciantes, así que uno cada diez
   * son siempre distintos. Eventus tiene tantos pagados como organizadores que
   * hayan pagado, hoy uno o dos. Repitiendo, una lista de cincuenta enseñaría la
   * misma tarjeta cinco veces, y eso no se lee como publicidad: se lee como que
   * la lista está rota.
   *
   * El sobrante no se pierde ni se apila al final: entra en su sitio de la lista
   * como cualquier otro evento, solo sin el rótulo. Nadie deja de ver su evento y
   * la cuenta de la cabecera sigue cuadrando.
   */
  const listados = useMemo(
    () =>
      repartirPromocionados({
        visibles: eventos,
        // `destacado` es lo que compra el plan en nuestro backend. El prototipo
        // llevaba la lista de ids en el estado porque no tenía dónde guardarla.
        promocionados: eventos.filter((e) => e.destacado).map((e) => e.id),
      }),
    [eventos],
  )

  const desplazamientoDe = useCallback((estado, alto) => {
    if (estado === 'maxima') return 0
    return Math.max(0, alto - ASOMO)
  }, [])

  /*
   * ------------------------------------------------------------------------
   * El relevo, mientras el dedo sube
   * ------------------------------------------------------------------------
   * La hoja va un `z-index` por debajo de la ficha del evento, así que sube
   * **por detrás** de ella. Antes la ficha no se enteraba hasta soltar: durante
   * todo el gesto se veía la tarjeta flotando encima de la lista que trepaba, y
   * al soltar desaparecía de golpe. Con un toque no se nota, porque ahí el
   * relevo ocurre en el mismo instante en que la hoja arranca.
   *
   * El primer intento fue un umbral —pasada la mitad, fuera la ficha—, y se
   * sentía como un imán a media pantalla: descartar la ficha es un `setState`
   * que desmonta su árbol entero, y ese trabajo en mitad de un gesto se come
   * fotogramas que el dedo nota. Un relevo binario, además, no puede ser fluido
   * por definición: pasa de 1 a 0 sin nada en medio.
   *
   * Así que es continuo y **no pasa por React**. Se escribe una variable de CSS
   * en la raíz, de 0 a 1, y `.va__ficha` la lee para su opacidad. Misma razón
   * que el `transform` de aquí al lado: en un `pointermove` no puede haber un
   * render de por medio.
   *
   * Llega a 1 —ficha del todo ida— justo en el punto de anclaje, no al final del
   * recorrido: pasado ese punto la hoja ya se va a quedar la pantalla, y lo que
   * queda de gesto no debe seguir cambiando nada.
   */
  const relevar = useCallback(
    (donde, alto) => {
      const recogida = desplazamientoDe('minima', alto)
      if (recogida <= 0) return
      const avance = (recogida - donde) / (recogida / 2)
      const cuanto = Math.min(Math.max(avance, 0), 1)
      document.documentElement.style.setProperty('--va-relevo', String(cuanto))
    },
    [desplazamientoDe],
  )

  /** Devolver la ficha a su opacidad. Con transición, que aquí ya no hay dedo. */
  const soltarElRelevo = useCallback(() => {
    document.documentElement.classList.remove('va-arrastrando')
    document.documentElement.style.removeProperty('--va-relevo')
  }, [])

  /*
   * Si la hoja se desmonta a media faena —cambio de ancho, cierre de sesión—, la
   * variable se quedaría puesta y la ficha invisible sin que nada la explique.
   */
  useEffect(() => soltarElRelevo, [soltarElRelevo])

  const alPulsar = (e) => {
    if (!esCompacta || !hojaRef.current) return
    const alto = hojaRef.current.offsetHeight
    const desde = desplazamientoDe(posicion, alto)
    inicioRef.current = { y: e.clientY, desde, alto }
    arrastreRef.current = desde
    arrastroElAsa.current = false
    // El dedo manda: se apaga la transición para que la hoja siga al dedo sin ir
    // 200 ms por detrás, y se fija dónde está antes del primer movimiento.
    hojaRef.current.style.transition = 'none'
    hojaRef.current.style.transform = `translateY(${desde}px)`
    // Mientras hay dedo, la opacidad de la ficha tampoco lleva transición: iría
    // 200 ms por detrás del gesto, que es justo lo que se quiere evitar.
    document.documentElement.classList.add('va-arrastrando')
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const alMover = (e) => {
    if (!inicioRef.current || !hojaRef.current) return
    const { y, desde, alto } = inicioRef.current
    const recorrido = e.clientY - y
    if (Math.abs(recorrido) > 6) arrastroElAsa.current = true
    const donde = Math.min(Math.max(desde + recorrido, 0), alto - ASOMO)
    arrastreRef.current = donde
    // Directo al nodo. Aquí no puede haber un render de por medio.
    hojaRef.current.style.transform = `translateY(${donde}px)`
    relevar(donde, alto)
  }

  const alSoltar = () => {
    if (!inicioRef.current) return
    const { alto } = inicioRef.current
    const actual = arrastreRef.current ?? 0
    const cercana = actual < desplazamientoDe('minima', alto) / 2 ? 'maxima' : 'minima'
    inicioRef.current = null
    arrastreRef.current = null
    // Se devuelve el mando al CSS: fuera el `transform` en línea y fuera el
    // `transition: none`, para que la transición interpole desde donde quedó el
    // dedo hasta la posición de reposo y el anclaje se vea.
    if (hojaRef.current) {
      hojaRef.current.style.transition = ''
      hojaRef.current.style.transform = ''
    }
    /*
     * Soltada, manda la posición de reposo. Si se ancla arriba, `moverHoja`
     * descarta la ficha en este mismo lote y la variable ya no pinta nada; si
     * vuelve abajo, la ficha reaparece **con transición**, porque aquí ya no hay
     * dedo al que seguir.
     */
    soltarElRelevo()
    onPosicion?.(cercana)
  }

  return (
    <section
      className={`va__hoja va__hoja--${posicion}${saliendo ? ' va__hoja--saliendo' : ''}`}
      ref={hojaRef}
      aria-label="Eventos cerca"
    >
      <button
        type="button"
        className="va__asa"
        onPointerDown={alPulsar}
        onPointerMove={alMover}
        onPointerUp={alSoltar}
        onPointerCancel={alSoltar}
        onClick={() => {
          // El clic que sigue a un arrastre no es una pulsación: el gesto ya
          // colocó la hoja en `alSoltar`.
          if (arrastroElAsa.current) {
            arrastroElAsa.current = false
            return
          }
          onPosicion?.(posicion === 'maxima' ? 'minima' : 'maxima')
        }}
        aria-expanded={posicion !== 'minima'}
        aria-label={posicion === 'maxima' ? 'Recoger la lista' : 'Desplegar la lista'}
      >
        <span className="va__asa-barra" aria-hidden="true" />
      </button>

      <header className="va__hoja-cabecera">
        <div>
          <h2 className="va__hoja-titulo">
            {eventos.length} {eventos.length === 1 ? 'evento cerca' : 'eventos cerca'}
          </h2>
          <span className="va__hoja-nota">
            {categoria === 'Todos' ? 'Todas las categorías' : categoria}
          </span>
        </div>
        <button
          type="button"
          className="va__ficha-cerrar"
          onClick={onCerrar}
          aria-label="Cerrar la lista"
        >
          <i className="bi bi-x-lg" aria-hidden="true" />
        </button>
      </header>

      {/*
        `velo(listaSobra)` es lo que dibuja el degradado en el borde por el que
        sobra contenido. Al quitar la barra de scroll no queda ninguna otra pista
        de que hay más tarjetas: abajo mientras quede lista, arriba en cuanto has
        bajado, y nada en una lista que cabe entera.
      */}
      <div className="va__hoja-lista" style={velo(listaSobra)} ref={listaRef}>
        {listados.map(({ evento: e, pagado }) => (
          <TarjetaEvento
            key={e.id}
            evento={e}
            onAbrir={() => onAbrirEvento?.(e)}
            onVer={onVerEnElMapa}
            registrado={registrado}
            promocionado={pagado}
            onReportar={registrado ? onReportar : undefined}
          />
        ))}

        {eventos.length === 0 && (
          <div className="va__nada-cerca">
            <p className="va__nada-cerca-titulo">
              No hay {categoria === 'Todos' ? 'nada' : categoria} en esta ventana de tiempo.
            </p>
            {/*
              El prototipo ofrece aquí «lo más próximo, con su distancia
              escrita», porque una lista vacía era un callejón sin salida.

              Eso necesita la distancia desde donde está quien mira, y para eso
              hace falta su ubicación —que no se pide en ninguna parte de la app
              todavía—. Así que por ahora se dice qué hacer en vez de dejar el
              hueco: quitar el filtro es la salida que sí existe.
            */}
            <p className="va__nada-cerca-ayuda">
              Prueba con «Todo» en el filtro de fecha, o con otra categoría.
            </p>
          </div>
        )}
      </div>
    </section>
  )
}

export { ANCHO_PANEL, ASOMO }
export default Hoja
