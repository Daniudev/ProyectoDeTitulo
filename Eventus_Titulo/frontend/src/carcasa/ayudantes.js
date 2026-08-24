/**
 * Los ayudantes de la carcasa, extraídos de `prototipo/VistaApp.jsx`.
 *
 * En el prototipo viven dentro del archivo de 3.176 líneas de la carcasa, así
 * que no se podían importar desde ninguna parte. Aquí están tal cual —líneas
 * 118 a 451 del original, verbatim— para que el buscador, la hoja y la ficha
 * los compartan igual que allí.
 *
 * `useSobra` mide **cuánto contenido sobra por cada extremo** de una tira que se
 * desplaza, y `velo()` traduce esa medida a dos variables CSS. Es lo que dibuja
 * el degradado en los bordes de los filtros: sin él, una tira con más chips de
 * los que caben no da ninguna pista de que hay más.
 *
 * `useArrastreHorizontal` añade en escritorio los dos gestos que un dedo ya
 * tiene: la rueda traducida a horizontal, y el arrastre con el ratón.
 */
import { useCallback, useEffect, useRef, useState } from 'react'


/** Píxeles a partir de los cuales tocar el asa se considera arrastrarla. */
const UMBRAL_ASA = 6

/** Por debajo de este ancho la hoja es una hoja; por encima, un panel lateral. */
const ANCHO_PANEL = 760

/**
 * Si la pantalla es estrecha. La hoja se arrastra solo aquí: en el panel
 * lateral no hay nada que arrastrar, y aplicarle el `transform` del arrastre
 * lo sacaría de la pantalla.
 */
const useEsCompacta = () => {
  const [compacta, setCompacta] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < ANCHO_PANEL,
  )

  useEffect(() => {
    const consulta = window.matchMedia(`(max-width: ${ANCHO_PANEL - 1}px)`)
    const alCambiar = (e) => setCompacta(e.matches)
    setCompacta(consulta.matches)
    consulta.addEventListener('change', alCambiar)
    return () => consulta.removeEventListener('change', alCambiar)
  }, [])

  return compacta
}

/**
 * Por cuál de los dos extremos le sobra contenido a un contenedor con scroll.
 *
 * Es lo que decide de qué lado va el degradado del borde: `inicio` es arriba o
 * a la izquierda según el eje, `fin` es abajo o a la derecha. Sin las barras de
 * scroll no queda ninguna otra señal de que hay más, y un degradado permanente
 * mentiría en cuanto todo cupiera: por eso se mide el tamaño real en vez de
 * contar elementos, que depende del ancho de la pantalla y del largo de cada
 * texto, no de cuántos sean.
 *
 * Mira además la posición del scroll, no solo si desborda. Un degradado fijo a
 * la derecha desvanece un chip que ya has pasado y deja cortado en seco el que
 * queda a la izquierda, que es justo lo que el degradado venía a evitar.
 *
 * Y devuelve píxeles, no un sí o un no, para no desvanecer más de lo que hay
 * escondido: cuando lo que sobra son cuatro píxeles, un velo de 28 apaga el chip
 * entero y parece roto. El velo mide lo oculto hasta el tope de `VELO`.
 *
 * Los nombres son neutros al eje a propósito: lo usan la tira de filtros, la
 * lista de la hoja y el cuerpo de la ficha.
 */
const VELO = 28

const NADA = { inicio: 0, fin: 0 }

const useSobra = (ref, eje = 'x', dependencias = []) => {
  const [sobra, setSobra] = useState(NADA)

  useEffect(() => {
    const nodo = ref.current
    if (!nodo) {
      setSobra(NADA)
      return undefined
    }
    const medir = () => {
      const [antes, visible, total] =
        eje === 'x'
          ? [nodo.scrollLeft, nodo.clientWidth, nodo.scrollWidth]
          : [nodo.scrollTop, nodo.clientHeight, nodo.scrollHeight]
      // El margen de 1 px absorbe los tamaños fraccionarios: con zoom o con
      // un ancho impar, `scrollWidth` y `clientWidth` no coinciden nunca del
      // todo y el degradado se quedaría puesto para siempre.
      const oculto = (px) => (px > 1 ? Math.round(Math.min(px, VELO)) : 0)
      const medida = {
        inicio: oculto(antes),
        fin: oculto(total - visible - antes),
      }
      // Redondear a píxeles enteros y comparar antes de guardar: si no, cada
      // evento de scroll monta un objeto nuevo y vuelve a pintar la vista
      // entera aunque el velo no haya cambiado.
      setSobra((previa) =>
        previa.inicio === medida.inicio && previa.fin === medida.fin ? previa : medida,
      )
    }
    medir()
    const observador = new ResizeObserver(medir)
    observador.observe(nodo)
    nodo.addEventListener('scroll', medir, { passive: true })
    return () => {
      observador.disconnect()
      nodo.removeEventListener('scroll', medir)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, dependencias)

  return sobra
}

/** Si a un bloque le sobra contenido por algún lado. */
const desborda = (sobra) => sobra.inicio > 0 || sobra.fin > 0

/** El velo de cada extremo, para que el CSS lo pinte donde toca. */
const velo = (sobra) => ({
  '--_velo-inicio': `${sobra.inicio}px`,
  '--_velo-fin': `${sobra.fin}px`,
})

/**
 * Recorrer con el ratón una tira que se desplaza en horizontal.
 *
 * El dedo ya la desplaza solo, pero en escritorio no había manera: la barra de
 * scroll está oculta en toda la capa `ev-*` y con el ratón no queda gesto. Se
 * añaden los dos que se esperan de una tira así:
 *
 * - **La rueda**, traducida a horizontal. El listener tiene que ser no pasivo
 *   —de ahí el `addEventListener` a mano y no un `onWheel` de React—, porque
 *   hay que poder llamar a `preventDefault`. Solo se hace cuando la tira
 *   todavía puede moverse hacia ese lado; en el extremo el gesto se deja pasar.
 * - **Arrastrar**, solo con ratón (`pointerType`). El dedo ya tiene su
 *   desplazamiento nativo con inercia y secuestrarlo lo empeoraría.
 *
 * Arrastrar por encima de un chip terminaba en un clic que cambiaba de
 * categoría al soltar. Por eso, pasado el umbral, se anula el `click` siguiente
 * en fase de captura: el gesto era mover la tira, no elegir.
 */
const UMBRAL_ARRASTRE = 4

/**
 * Lo que un organizador puede hacer **sin pagar**, y va primero en «Crecer».
 *
 * No es cortesía: es lo que hace creíble la parte de pago. Un panel que solo
 * vende no se defiende, y la mayoría de quienes publican en Eventus no va a
 * pagar nunca. Las tres existen ya en el prototipo —seguir está montado, el
 * aviso `nuevo_evento` está en `notificaciones.js` y compartir no pide ni
 * cuenta—, así que aquí no se promete nada que no esté hecho.
 */
const CRECER_GRATIS = [
  {
    clave: 'seguidores',
    icono: 'person-plus',
    titulo: 'Tus seguidores reciben aviso',
    ayuda:
      'Cada vez que publicas, a quien te sigue le llega una notificación. Es el alcance que no cuesta nada.',
  },
  {
    clave: 'completar',
    icono: 'check2-square',
    titulo: 'Completa la publicación',
    ayuda:
      'Un evento con varias imágenes y hora de término se lee mejor en la lista y en la ficha. Lo pendiente está en «Cómo van».',
  },
  {
    clave: 'compartir',
    icono: 'share',
    titulo: 'Comparte el enlace',
    ayuda:
      'Quien lo reciba puede ver la ficha sin registrarse. Es la única acción de Eventus que no pide cuenta.',
  },
]

/**
 * Lo que se compra, dicho por lo que hace y no por lo que promete.
 *
 * El principio que ordena esta lista: **lo pagado puede añadir, nunca quitar;
 * puede enfatizar, nunca esconder.** Y su consecuencia práctica: si una
 * superficie no tiene sitio para el rótulo «Promocionado», no puede llevar
 * publicidad. Eso descarta el marcador del mapa, que a 28 px no tiene dónde
 * escribirlo, y descarta de plano lo que más se podría vender —que un evento
 * pagado se salga del racimo—: eso es comprar una excepción a la regla del mapa
 * y quitarles presencia a los demás.
 *
 * El mapa **es** la aplicación. Si lo que se ve en él se puede comprar, no se
 * puede confiar en nada de lo que muestra, y ahí se cae el producto entero.
 */
const CRECER_DE_PAGO = [
  {
    clave: 'anticipada',
    icono: 'calendar-plus',
    titulo: 'Entrada anticipada al mapa',
    ayuda:
      'El mapa muestra los próximos 14 días. Con esto tu evento entra a 30, así que aparece antes. No cambia el orden ni el aspecto de nadie.',
  },
  {
    clave: 'vacio',
    icono: 'pin-map',
    titulo: 'El hueco de «no hay nada cerca»',
    ayuda:
      'Cuando alguien filtra y no hay nada en su zona, se le ofrece lo tuyo a unos kilómetros. Es información que en ese momento quería.',
  },
  {
    clave: 'lista',
    icono: 'list-stars',
    titulo: 'Un sitio reservado en la lista',
    ayuda:
      'Rotulado, y solo si tu evento cumple el filtro y la cercanía que se están pidiendo. El dinero ordena entre los que coinciden; no mete a los que no.',
  },
  {
    clave: 'resumen',
    icono: 'envelope',
    titulo: 'Sitio en el resumen semanal',
    ayuda:
      'A quien tiene tu categoría entre sus intereses y está en tu radio. Resumen, no notificación push.',
  },
]

/**
 * Eventos que llegan ya promocionados. **Andamio, no producto.**
 *
 * Existe porque el prototipo arrancaba sin ninguno, y entonces la lista se veía
 * exactamente igual que antes: para ver la tarjeta invertida, la medalla y el
 * reparto salpicado había que entrar al panel, abrir «Crecer» y encender un
 * interruptor. Una función que solo se ve después de cuatro pasos no se puede
 * revisar, y en una demostración simplemente no aparece.
 *
 * Son **de otros organizadores, nunca de Daniel**, y eso es lo que además los
 * hace realistas: la publicidad que ves en tu lista es la de otra gente, no la
 * tuya. Sus propios eventos se promocionan desde el panel, que es donde toca.
 *
 * Cinco y no dos: con tres huecos reservados arriba, hacen falta más de tres
 * para que **el salpicado se vea sin tocar nada**. Y de categorías distintas,
 * para que al filtrar por una siga habiendo alguno.
 *
 * El día que exista el backend esto se cae: los promocionados vendrán de quién
 * pagó.
 */
const PROMOCIONADOS_SEMBRADOS = [
  1, // Festival de Primavera · Música · Corporación Cultural
  5, // Encuentro de food trucks · Gastronomía · Colectivo Raíz
  100, // Feria del libro de Maipú · Cultura · Corporación Cultural
  103, // Robótica escolar abierta · Tecnología · Corporación Cultural
  125, // Monólogos de humor · Teatro · Productora Andes Vivo
]

/**
 * Las capas que piden cuenta, y por tanto las que hay que cerrar al salir de ella.
 *
 * Fuera quedan a propósito `ficha`, `organizador` y `persona`: son públicas, y
 * cerrarlas al salir sería quitar de la pantalla algo que un invitado puede ver.
 */
const CAPAS_CON_CUENTA = [
  'yo',
  'notificaciones',
  'panel',
  'evaluacion',
  'spots',
  'crear',
  'soporte',
]

const useArrastreHorizontal = (ref, activo) => {
  const [arrastrando, setArrastrando] = useState(false)
  const gesto = useRef(null)
  const arrastro = useRef(false)

  // La rueda. Va aparte porque necesita registrarse como no pasivo.
  useEffect(() => {
    const nodo = ref.current
    if (!nodo || !activo) return undefined

    const alGirar = (e) => {
      // El ratón de rueda vertical es el caso normal; los trackpads mandan
      // ambos ejes y ahí manda el dominante.
      const bruto = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
      // Firefox puede medir en líneas (`deltaMode === 1`) en vez de píxeles.
      const delta = e.deltaMode === 1 ? bruto * 16 : bruto
      if (!delta) return
      const maximo = nodo.scrollWidth - nodo.clientWidth
      const destino = Math.min(Math.max(nodo.scrollLeft + delta, 0), maximo)
      if (destino === nodo.scrollLeft) return
      e.preventDefault()
      nodo.scrollLeft = destino
    }

    nodo.addEventListener('wheel', alGirar, { passive: false })
    return () => nodo.removeEventListener('wheel', alGirar)
  }, [ref, activo])

  // Y el clic que hay que anular tras un arrastre. También en captura, para
  // llegar antes que el `onClick` del chip.
  useEffect(() => {
    const nodo = ref.current
    if (!nodo || !activo) return undefined

    const alPulsar = (e) => {
      if (!arrastro.current) return
      e.preventDefault()
      e.stopPropagation()
      arrastro.current = false
    }

    nodo.addEventListener('click', alPulsar, true)
    return () => nodo.removeEventListener('click', alPulsar, true)
  }, [ref, activo])

  const alBajar = (e) => {
    const nodo = ref.current
    if (!activo || !nodo || e.pointerType !== 'mouse' || e.button !== 0) return
    gesto.current = { id: e.pointerId, x: e.clientX, desde: nodo.scrollLeft }
    arrastro.current = false
  }

  const alMover = (e) => {
    const nodo = ref.current
    if (!gesto.current || !nodo || e.pointerId !== gesto.current.id) return
    const recorrido = e.clientX - gesto.current.x
    if (!arrastro.current) {
      if (Math.abs(recorrido) < UMBRAL_ARRASTRE) return
      arrastro.current = true
      setArrastrando(true)
      // La captura llega aquí y no en `pointerdown`: tomarla antes convertiría
      // en arrastre cualquier clic con el ratón quieto.
      nodo.setPointerCapture(e.pointerId)
    }
    nodo.scrollLeft = gesto.current.desde - recorrido
  }

  const alSoltar = (e) => {
    if (!gesto.current || e.pointerId !== gesto.current.id) return
    const nodo = ref.current
    if (nodo?.hasPointerCapture(e.pointerId)) nodo.releasePointerCapture(e.pointerId)
    gesto.current = null
    setArrastrando(false)
  }

  return {
    arrastrando,
    manejadores: {
      onPointerDown: alBajar,
      onPointerMove: alMover,
      onPointerUp: alSoltar,
      onPointerCancel: alSoltar,
    },
  }
}

/* ------------------------------------------------------------------------ */

export { UMBRAL_ASA, ANCHO_PANEL, useEsCompacta, useSobra, desborda, velo, useArrastreHorizontal }
