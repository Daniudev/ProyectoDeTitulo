import { useCallback, useEffect, useState } from 'react'

/**
 * Pasar láminas: el mecanismo, sin la pinta.
 *
 * Lo usan el carrusel de imágenes de un evento y el carrusel de eventos de la
 * tarjeta de sugerencias. Estaba escrito una vez dentro de `Carrusel.jsx` y se
 * sacó aquí cuando hizo falta el segundo: dos copias de esto se habrían
 * desincronizado en el primer arreglo, y el arreglo interesante —deducir la
 * lámina del scroll en vez de confiar en un índice— es justo el que no se
 * recuerda.
 *
 * ------------------------------------------------------------------------
 * Las tres decisiones que hay dentro
 * ------------------------------------------------------------------------
 *
 * 1. **El desplazamiento lo hace el navegador, no JavaScript.** Las láminas van
 *    en un contenedor con `scroll-snap`, así que arrastrar con el dedo funciona
 *    solo, la inercia es la del sistema y no hay que reimplementarla. Los
 *    botones y los puntos solo llaman a `scrollTo`. Es además la única forma de
 *    que el gesto vaya a 60 fps: escribir el desplazamiento en el estado de
 *    React ya se midió aquí en 38.
 *
 * 2. **Qué lámina está activa se deduce mirando el scroll**, no guardando un
 *    índice y confiando en él. Si alguien arrastra a mano, el índice se entera
 *    igual; con un índice propio, los puntos y la lámina se irían separando.
 *
 * 3. El `scroll` se lee en un `requestAnimationFrame` y no en cada evento: un
 *    arrastre emite decenas por segundo y cada uno provocaría un render.
 */
export function usePasador(pistaRef, cuantas) {
  const [activa, setActiva] = useState(0)
  const varias = cuantas > 1

  /*
   * `e?.stopPropagation()` porque esto suele vivir dentro de una tarjeta que
   * entera es un botón: **pasar de lámina no es abrir el evento.** Sin esto,
   * tocar la flecha derecha abriría la ficha.
   */
  const irA = useCallback(
    (indice, e) => {
      e?.stopPropagation()
      const pista = pistaRef.current
      if (!pista) return
      const limitado = Math.max(0, Math.min(indice, cuantas - 1))
      pista.scrollTo({ left: pista.clientWidth * limitado, behavior: 'smooth' })
    },
    [pistaRef, cuantas],
  )

  const anterior = useCallback((e) => irA(activa - 1, e), [irA, activa])
  const siguiente = useCallback((e) => irA(activa + 1, e), [irA, activa])

  useEffect(() => {
    const pista = pistaRef.current
    if (!pista || !varias) return undefined

    let pendiente = null
    const alDesplazar = () => {
      if (pendiente) return
      pendiente = requestAnimationFrame(() => {
        pendiente = null
        const ancho = pista.clientWidth || 1
        setActiva(Math.round(pista.scrollLeft / ancho))
      })
    }

    pista.addEventListener('scroll', alDesplazar, { passive: true })
    return () => {
      pista.removeEventListener('scroll', alDesplazar)
      if (pendiente) cancelAnimationFrame(pendiente)
    }
  }, [pistaRef, varias])

  /*
   * Si la cantidad de láminas baja por debajo de donde estabas, hay que volver a
   * la última. Pasa al cambiar de filtro: estabas en la tercera sugerencia y la
   * consulta nueva devuelve dos, así que el carrusel quedaría en una lámina
   * vacía con los puntos señalando a la nada.
   */
  useEffect(() => {
    if (activa > cuantas - 1) irA(Math.max(0, cuantas - 1))
  }, [cuantas, activa, irA])

  /** Las flechas de teclado, para quien no usa ratón ni dedo. */
  const alTeclear = useCallback(
    (e) => {
      if (!varias) return
      if (e.key === 'ArrowRight') {
        e.preventDefault()
        e.stopPropagation()
        siguiente()
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        e.stopPropagation()
        anterior()
      }
    },
    [varias, anterior, siguiente],
  )

  return {
    activa,
    varias,
    irA,
    anterior,
    siguiente,
    alTeclear,
    enElPrimero: activa === 0,
    enElUltimo: activa >= cuantas - 1,
  }
}

export default usePasador
