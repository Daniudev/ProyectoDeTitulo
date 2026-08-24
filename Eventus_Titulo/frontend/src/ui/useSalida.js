import { useEffect, useRef, useState } from 'react'

/**
 * Deja que algo se vaya en vez de desaparecer.
 *
 * React desmonta en cuanto la condición se vuelve falsa, así que una tarjeta
 * que se cierra no se cierra: se corta. Entrar sí se animaba —basta un
 * `animation` al montar— y salir no, y la asimetría se nota: abrir era suave y
 * cerrar era un salto.
 *
 * Este gancho **retiene el último valor** durante `duracion` para que dé tiempo
 * a pintar la salida, y avisa con `saliendo` para poder ponerle la clase.
 *
 *   const { valor: visible, saliendo } = useSalida(capa)
 *   {visible && <aside className={saliendo ? 'x--saliendo' : ''}>…</aside>}
 *
 * ------------------------------------------------------------------------
 * Por qué se retiene **durante el render** y no en un efecto
 * ------------------------------------------------------------------------
 *
 * Es lo que parecía natural y produce un parpadeo. Un efecto corre *después*
 * del render, así que en el render en el que el valor se vuelve nulo el gancho
 * devolvía nulo, React quitaba el nodo, y el efecto lo volvía a montar un
 * fotograma más tarde ya con la clase de salida.
 *
 * Medido con un `MutationObserver`: baja a los 4 ms, alta a los 8, baja
 * definitiva a los 207. Ese hueco de cuatro milisegundos era el parpadeo, y
 * encima el nodo remontado estrenaba la animación de entrada antes de irse.
 *
 * Guardando el último valor en una `ref` que se actualiza **mientras se
 * renderiza**, el nodo nunca llega a desmontarse: solo cambia de clase.
 *
 * `duracion` tiene que ir a la par con la del CSS. Si el CSS dura más, la
 * tarjeta desaparece a media animación; si dura menos, se queda un rato
 * quieta e invisible ocupando sitio.
 *
 * ------------------------------------------------------------------------
 * Cerrar y relevar no son lo mismo
 * ------------------------------------------------------------------------
 *
 * **Cambiar de un valor a otro no anima nada**, y es a propósito: cuando algo
 * releva a otra cosa no hay salida, hay relevo. Eso el gancho lo sabe solo
 * mientras las dos cosas sean el mismo valor —una capa que sustituye a otra—,
 * pero no cuando viven en variables distintas.
 *
 * Pasó con la tira de guardados y la ficha: al tocar un pin del mapa, la tira
 * se desvanecía en su sitio mientras la ficha aparecía justo encima, y durante
 * unos 100 ms se leían **los dos contenidos superpuestos** —«5 eventos
 * guardados» a través de la descripción del evento—. Un fundido cruzado de dos
 * tarjetas distintas en los mismos píxeles no se lee como una transición: se
 * lee como un fallo de pintado.
 *
 * Por eso `animar`. En falso, el valor se suelta de golpe y el que llega tapa
 * el hueco. Se cierra con animación; se releva sin ella.
 */
export function useSalida(valor, { duracion = 200, animar = true } = {}) {
  const ultimo = useRef(valor)
  // Solo sirve para volver a pintar cuando el reloj termina; su valor da igual.
  const [, repintar] = useState(0)

  // Actualizar una `ref` mientras se renderiza es lo que evita el fotograma en
  // blanco: cuando `valor` llega nulo, `ultimo` todavía tiene el anterior y el
  // nodo sigue montado. Es idempotente, así que el doble render de StrictMode
  // no lo altera.
  if (valor) ultimo.current = valor
  // Relevo: se suelta en el mismo render, sin retener nada. El que llega ya
  // está ocupando el sitio, así que no hay hueco que tapar.
  if (!valor && !animar) ultimo.current = null

  const saliendo = !valor && Boolean(ultimo.current)

  useEffect(() => {
    if (!saliendo) return undefined
    const reloj = setTimeout(() => {
      ultimo.current = null
      repintar((n) => n + 1)
    }, duracion)
    // Si vuelve antes de tiempo, el reloj se cancela y la tarjeta se queda.
    return () => clearTimeout(reloj)
  }, [saliendo, duracion])

  // `||` y no `??`. El gancho recibe tanto objetos —la capa— como banderas, y
  // `false ?? algo` devuelve `false`: con `??`, la tira de guardados y la hoja
  // se seguían cortando en seco mientras la capa sí se desvanecía. Aquí lo que
  // importa es «hay algo o no», no si es nulo.
  return { valor: valor || ultimo.current, saliendo }
}

export default useSalida
