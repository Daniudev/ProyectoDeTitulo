/**
 * Detectar preguntas repetidas en los comentarios de un evento.
 *
 * **Es la otra minería honesta**, y estaba anotada como idea guardada desde que
 * se decidió que el text mining va sobre las reseñas y no sobre los comentarios.
 * La razón de esa decisión vale también aquí, del revés: los comentarios de
 * Eventus son preguntas de logística previas al evento —«¿se puede entrar con
 * coche de bebé?», «¿a qué hora abren las puertas?»—, así que **analizar su
 * sentimiento no mide nada**. Pero contarlas sí dice algo, y algo accionable:
 * «cinco personas preguntaron por estacionamiento» se arregla escribiéndolo en la
 * descripción.
 *
 * Es la pieza de minería más fiable de todo el panel, y por un motivo que no
 * tiene nada que ver con el algoritmo: **a nadie le interesa inflar este
 * número.** No es una métrica de vanidad ni de éxito, es una tarea pendiente.
 *
 * ------------------------------------------------------------------------
 * La técnica, y por qué esta
 * ------------------------------------------------------------------------
 * Bolsa de palabras con descarte de vacías, y similitud del coseno entre pares.
 * Es TF sin IDF a propósito: el IDF necesita un corpus grande para que las
 * frecuencias documentales signifiquen algo, y aquí el corpus es *los comentarios
 * de un evento* —diez o veinte—. Con tan poco, el IDF añade varianza y no señal.
 *
 * La versión con más ambición sería agrupar por incrustaciones (embeddings), que
 * pillaría «¿hay dónde dejar el auto?» junto a «¿tienen estacionamiento?» sin
 * compartir ninguna palabra. Necesita un modelo, y un modelo necesita descargarse:
 * el servidor de la presentación puede no tener salida a internet, que es el mismo
 * motivo por el que la tipografía de la marca se autoaloja. Así que la mejora
 * queda anotada y no puesta.
 */

import { normalizar } from './aspectos'

/*
 * Palabras que no distinguen nada. Sin descartarlas, dos preguntas cualesquiera
 * comparten «de», «que» y «se» y todo se parece a todo.
 */
const VACIAS = new Set([
  'a', 'al', 'algo', 'algun', 'alguna', 'alguien', 'ante', 'con', 'como', 'cual',
  'cuando', 'cuanto', 'de', 'del', 'donde', 'el', 'ella', 'ellos', 'en', 'es',
  'esa', 'ese', 'esta', 'este', 'esto', 'hay', 'la', 'las', 'lo', 'los', 'mas',
  'me', 'mi', 'muy', 'no', 'o', 'para', 'por', 'porque', 'que', 'se', 'si',
  'sobre', 'su', 'sus', 'tambien', 'te', 'tiene', 'tienen', 'un', 'una', 'uno',
  'y', 'ya',
])

const palabras = (texto) =>
  normalizar(texto)
    .replace(/[¿?¡!.,;:()"']/g, ' ')
    .split(/\s+/)
    .filter((p) => p.length > 2 && !VACIAS.has(p))

/**
 * Similitud del coseno entre dos bolsas de palabras.
 *
 * Coseno y no cuántas comparten a secas: contar coincidencias premia a las
 * preguntas largas, que comparten más palabras solo por ser largas. El coseno
 * normaliza por longitud, así que dos preguntas cortas y casi iguales puntúan alto
 * y una larga con un par de palabras en común, no.
 */
export function similitud(a, b) {
  if (a.length === 0 || b.length === 0) return 0
  const cuenta = (lista) => {
    const m = new Map()
    lista.forEach((p) => m.set(p, (m.get(p) ?? 0) + 1))
    return m
  }
  const x = cuenta(a)
  const y = cuenta(b)
  let punto = 0
  x.forEach((v, k) => {
    if (y.has(k)) punto += v * y.get(k)
  })
  const norma = (m) => Math.sqrt([...m.values()].reduce((s, v) => s + v * v, 0))
  const d = norma(x) * norma(y)
  return d === 0 ? 0 : punto / d
}

/**
 * A partir de qué parecido se consideran la misma pregunta.
 *
 * 0,45 no sale de una fórmula: se eligió mirando los grupos que produce sobre los
 * comentarios sembrados. Más alto solo agrupa las casi idénticas y el bloque no
 * aparece nunca; más bajo mete en el mismo grupo preguntas de temas distintos, y
 * un grupo mal hecho es peor que ningún grupo porque el organizador contesta una
 * cosa creyendo que contesta otra.
 */
export const UMBRAL_DE_PARECIDO = 0.45

/** Cuántas hacen falta para que valga la pena decir «esto lo pregunta todo el mundo». */
export const MINIMO_PARA_AGRUPAR = 2

/**
 * `preguntasRepetidas(comentarios)` → `[{ cuantas, ejemplos, comunes }]`.
 *
 * Agrupación aglomerativa simple: cada pregunta entra en el primer grupo con el
 * que se parece por encima del umbral, y si no se parece a ninguno abre grupo
 * propio. No es el mejor algoritmo de agrupación que existe; es el que se puede
 * explicar entero en una diapositiva y comprobar a mano sobre veinte preguntas,
 * que para una defensa vale más.
 *
 * `comunes` son las palabras que comparte el grupo, y están para que el
 * organizador vea **por qué** se agruparon: una agrupación que no se puede
 * auditar no se puede corregir.
 */
export function preguntasRepetidas(comentarios = []) {
  const conBolsa = comentarios
    .filter((c) => c?.texto)
    .map((c) => ({ comentario: c, bolsa: palabras(c.texto) }))
    .filter((c) => c.bolsa.length > 0)

  const grupos = []
  conBolsa.forEach((item) => {
    const grupo = grupos.find(
      (g) => similitud(g.centro, item.bolsa) >= UMBRAL_DE_PARECIDO,
    )
    if (grupo) {
      grupo.miembros.push(item)
      // El centro es la unión: así una tercera pregunta que se parece a la
      // segunda pero no a la primera también entra, que es como funciona un
      // grupo y no una cadena de parejas.
      grupo.centro = [...new Set([...grupo.centro, ...item.bolsa])]
    } else {
      grupos.push({ centro: [...item.bolsa], miembros: [item] })
    }
  })

  return grupos
    .filter((g) => g.miembros.length >= MINIMO_PARA_AGRUPAR)
    .map((g) => {
      // Las palabras que están en todas las preguntas del grupo: eso es lo que
      // de verdad comparten, y no la unión.
      const comunes = g.miembros
        .map((m) => new Set(m.bolsa))
        .reduce((a, b) => new Set([...a].filter((p) => b.has(p))))
      return {
        cuantas: g.miembros.length,
        comunes: [...comunes],
        // Literales, como en las reseñas: el resumen cita, no redacta.
        ejemplos: g.miembros.map((m) => m.comentario),
      }
    })
    .sort((a, b) => b.cuantas - a.cuantas)
}
