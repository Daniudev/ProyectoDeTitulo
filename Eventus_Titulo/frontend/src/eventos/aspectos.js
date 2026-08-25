/**
 * Extracción de aspectos y polaridad sobre las reseñas. **El text mining.**
 *
 * Vive aquí y no en `src/prototipo/datos.js` por lo mismo que `formato.js` y
 * `ventanas.js`: la galería y sus datos de prueba se borran, y esto no. Es la
 * lógica que la aplicación real necesita, y acabará corriendo en el backend al
 * escribir una reseña, guardando el resultado en una tabla de aspectos para que
 * el panel no tenga que analizar texto cada vez que se abre.
 *
 * ------------------------------------------------------------------------
 * Lo que corre hoy son reglas, y se dice sin adornos
 * ------------------------------------------------------------------------
 * Esto es una **línea base de PLN**: normalización, léxico curado por aspecto,
 * separación por marcadores de contraste y ventana de negación. Es legítima —se
 * publica gente con menos— y corre en cualquier sitio, incluido un servidor sin
 * salida a internet, que es una restricción real de este proyecto.
 *
 * Lo que **no** es: un modelo entrenado. La versión defendible como *machine
 * learning* se entrena y se **mide** sobre un corpus público anotado por aspecto
 * y polaridad, con su tabla de precisión, exhaustividad y F1 sobre un conjunto
 * retenido. Ese es el artefacto que contesta «¿dónde está el ML?»; esto es lo que
 * hace que la pantalla funcione mientras tanto y lo que sirve de referencia
 * contra la que comparar.
 *
 * Y hay una advertencia que conviene decir antes de que la digan los profesores:
 * un modelo entrenado sobre reseñas que escribimos nosotros aprende nuestra forma
 * de escribir, no el español de las reseñas.
 *
 * ------------------------------------------------------------------------
 * La forma de la respuesta es lo definitivo
 * ------------------------------------------------------------------------
 * Antes esto devolvía `{ tema: 'poca señalización', veces: 2 }`, que mezcla el
 * aspecto con su juicio en una sola cadena. Un modelo real no puede devolver eso:
 * detecta el **aspecto** («señalización») y la **polaridad** por separado, y no
 * hay forma de que produzca la palabra «poca» como etiqueta. Construir la
 * pantalla contra la forma vieja habría obligado a rehacerla el día que el modelo
 * existiera.
 *
 * De paso, la forma nueva es la útil: «señalización: 5 menciones, 4 negativas»
 * dice qué arreglar. «poca señalización ×2» ya venía con el juicio horneado.
 */

/** Minúsculas y sin tildes: «señalización» y «senalizacion» son la misma. */
export const normalizar = (t) =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')

/*
 * Los aspectos son **cosas**, no valoraciones: sonido, no «buen sonido». Es la
 * lista que en la app real sale de un léxico curado o de un modelo entrenado.
 */
export const ASPECTOS = [
  { aspecto: 'puntualidad', claves: ['puntual', 'a la hora', 'retras', 'tarde'] },
  { aspecto: 'sonido', claves: ['sonido', 'audio', 'se escuchaba', 'acustica'] },
  { aspecto: 'señalización', claves: ['senaletica', 'senalizacion', 'no sabia', 'indicacion'] },
  { aspecto: 'accesos y filas', claves: ['fila', 'entrada', 'acceso', 'inscribirse'] },
  { aspecto: 'organización', claves: ['organiza', 'organizado', 'organizacion'] },
  { aspecto: 'espacio', claves: ['espacio', 'apretado', 'lleno', 'comod'] },
]

/*
 * Polaridad, en dos listas y con las de varias palabras primero.
 *
 * El orden importa porque las expresiones de varias palabras se comprueban como
 * un bloque **antes** de que la negación pueda tocarlas: «nada que reclamar» es
 * un elogio, y si «nada» se leyera sola como negador, la reseña más positiva del
 * lote contaría como queja.
 */
export const POSITIVAS = [
  'nada que reclamar',
  'harto espacio',
  'a la hora',
  'se noto',
  'clar',
  'buen',
  'bien',
  'excelente',
  'comod',
  'rapid',
  'puntual',
  'perfecto',
]

export const NEGATIVAS = [
  'no pude',
  'no sabia',
  'no habia',
  'no se aviso',
  'no alcance',
  'falto',
  'falta',
  'poca',
  'poco',
  'bajo',
  'larga',
  'largo',
  'demasiado',
  'mal',
  'retras',
  'tarde',
  'apretado',
  'lento',
]

/*
 * Las expresiones que ya llevan la negación dentro. Se protegen antes de aplicar
 * la ventana de negación, o se contarían dos veces: «no pude entrar» es negativo
 * por sí mismo, y volver a girarlo por el «no» lo dejaría positivo.
 */
const INMUNES = [
  'nada que reclamar',
  'no pude',
  'no sabia',
  'no habia',
  'no se aviso',
  'no alcance',
]

const NEGADORES = ['no', 'ni', 'nunca', 'tampoco', 'sin', 'jamas']

/**
 * Cuántas palabras atrás se busca un negador.
 *
 * Tres. Con una no se pilla «no estuvo mal»; con seis, un «no» de la frase
 * anterior gira algo que no le tocaba. Es el mismo compromiso que hace cualquier
 * analizador de sentimiento por reglas, y es también la razón por la que estas
 * reglas tienen techo: la negación en español se cuela por sitios que una ventana
 * fija no ve.
 */
export const VENTANA_DE_NEGACION = 3

/*
 * Se parte la reseña en trozos por puntuación **y por los marcadores de
 * contraste** («pero», «aunque», «eso sí»). Sin eso, «Muy buena música, aunque el
 * sonido se escuchaba bajo» daría el sonido como positivo: la frase entera tiene
 * más elogio que queja, pero la queja es justamente la parte que habla del
 * sonido. La unidad de la polaridad es el trozo, no la reseña.
 */
export const trozos = (texto) =>
  normalizar(texto)
    .split(/[.,;:]|\baunque\b|\bpero\b|\beso si\b/)
    .map((t) => t.trim())
    .filter(Boolean)

/** Dónde aparece por primera vez cualquiera de estos términos, o -1. */
const primeraAparicion = (trozo, terminos) =>
  terminos.reduce((antes, t) => {
    const donde = trozo.indexOf(t)
    if (donde === -1) return antes
    return antes === -1 ? donde : Math.min(antes, donde)
  }, -1)

/**
 * ¿Hay un negador en las tres palabras anteriores a esta posición?
 *
 * Es lo que convierte «no estuvo mal» en un elogio y «no muy bueno» en una queja.
 * Sin esta comprobación, la mitad de las quejas suaves del español —que casi
 * siempre se dicen negando un elogio— se contaban al revés.
 */
const negadoAntesDe = (trozo, posicion) => {
  const antes = trozo.slice(0, posicion).trim().split(/\s+/).filter(Boolean)
  return antes.slice(-VENTANA_DE_NEGACION).some((p) => NEGADORES.includes(p))
}

/**
 * La polaridad de un trozo: 1, -1 o 0.
 *
 * Cuando hay marca de los dos signos gana **la que aparece antes**, y no la
 * primera de la lista: en «buen sonido pero la fila era larga» el elogio va
 * delante y es lo que califica al sonido. Buscar por orden de la lista haría que
 * el resultado dependiera de cómo está escrito el léxico, que es la clase de
 * detalle que nadie recuerda seis meses después.
 */
export const polaridadDe = (trozo) => {
  // Las expresiones inmunes se resuelven antes que nada: llevan la negación
  // dentro y la ventana las estropearía.
  const inmune = INMUNES.find((i) => trozo.includes(i))
  if (inmune) return POSITIVAS.includes(inmune) ? 1 : -1

  const posPositiva = primeraAparicion(trozo, POSITIVAS)
  const posNegativa = primeraAparicion(trozo, NEGATIVAS)

  let positivo = posPositiva !== -1
  let negativo = posNegativa !== -1

  // La negación gira el signo de lo que encuentra.
  if (positivo && negadoAntesDe(trozo, posPositiva)) {
    positivo = false
    negativo = true
  } else if (negativo && negadoAntesDe(trozo, posNegativa)) {
    negativo = false
    positivo = true
  }

  if (positivo && negativo) return posNegativa < posPositiva ? -1 : 1
  if (negativo) return -1
  if (positivo) return 1
  return 0
}

/** Por debajo de esto no se resume: se cita. */
export const MINIMO_PARA_RESUMIR = 5

/**
 * Los aspectos que aparecen en un conjunto de reseñas.
 *
 * Devuelve también **cuántas reseñas se leyeron** y si son suficientes, y las dos
 * cosas son parte del resultado a propósito. Con dos reseñas, «filas largas ×1»
 * no es un tema que se repite: es la frase de una persona con un gráfico encima.
 * Que el sistema sepa cuándo callarse es lo que hace creíble lo que dice cuando
 * habla, y es la respuesta a «¿y con siete reseñas qué?».
 *
 * Las citas van literales. **El resumen cita, no redacta:** un resumen generado
 * podría poner en boca de alguien algo que no dijo, y esto es un producto sobre la
 * reputación de terceros. También elimina de un golpe el riesgo de que el modelo
 * alucine delante de un tribunal.
 */
export function aspectosDeResenas(resenas = []) {
  const encontrados = ASPECTOS.map(({ aspecto, claves }) => {
    const citas = []
    let positivas = 0
    let negativas = 0

    resenas.forEach((r) => {
      if (!r?.texto) return
      const pedazos = trozos(r.texto).filter((t) => claves.some((c) => t.includes(c)))
      if (pedazos.length === 0) return
      const polaridad = pedazos.map(polaridadDe).find((p) => p !== 0) ?? 0
      if (polaridad > 0) positivas += 1
      if (polaridad < 0) negativas += 1
      citas.push({ resena: r.id, autor: r.autor, texto: r.texto, polaridad })
    })

    return { aspecto, menciones: citas.length, positivas, negativas, citas }
  })

  return {
    leidas: resenas.length,
    suficientes: resenas.length >= MINIMO_PARA_RESUMIR,
    aspectos: encontrados
      .filter((a) => a.menciones > 0)
      .sort((a, b) => b.menciones - a.menciones || b.negativas - a.negativas),
  }
}
