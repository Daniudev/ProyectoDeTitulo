/**
 * Qué le falta a una publicación para estar bien puesta.
 *
 * Es la única métrica del panel del organizador que es **cien por cien real y
 * cien por cien accionable**, y por eso importa más de lo que parece:
 *
 *  - No se puede falsear. Falsearla es *arreglarla*, que es exactamente lo que
 *    se busca. Ninguna otra cifra de un panel tiene esa propiedad.
 *  - No necesita backend, ni asistentes, ni dinero: sale de campos del evento
 *    que están o no están.
 *  - **Nunca está vacía.** Es el único bloque que tiene algo que decirle a
 *    quien acaba de publicar su primer evento, y ese es el caso principal del
 *    panel, no el borde.
 *
 * También es el gancho honesto de «publicitar»: antes de venderle alcance a
 * alguien se le dice qué le falta para que su publicación se vea bien. Un panel
 * que solo vende no se defiende.
 *
 * ------------------------------------------------------------------------
 * El aforo no está en la lista, y es a propósito
 * ------------------------------------------------------------------------
 * `formato.js` ya decidió que un aforo vacío significa «sin límite de público»
 * y no «cero». Si aquí se contara como un hueco, la interfaz estaría pidiendo
 * que se rellene algo que ella misma trata como una respuesta válida, y el
 * organizador que quiso decir «entran todos» vería un aviso de que le falta
 * algo. Dos reglas contradictorias sobre el mismo campo es peor que no tener
 * ninguna.
 */

import { tieneCoordenadas } from './enlaces'

/* Cuántos caracteres hacen una descripción que se pueda leer. Un evento con
   «Música en vivo.» y nada más no da para decidir si vas. */
const DESCRIPCION_CORTA = 90

/* Con una sola imagen el carrusel no es un carrusel. Es la petición de Eric de
   varias imágenes por evento, vista desde el lado de quien publica. */
const IMAGENES_PARA_CARRUSEL = 2

const REVISIONES = [
  {
    clave: 'imagenes',
    falta: (e) => (e.images?.length ?? 0) === 0,
    titulo: 'Añade una imagen',
    ayuda: 'Sin imagen tu evento sale con un marcador de posición en la lista y en la ficha.',
  },
  {
    clave: 'carrusel',
    falta: (e) => (e.images?.length ?? 0) === 1,
    titulo: 'Añade más imágenes',
    ayuda: 'Con dos o más, la ficha las pasa en carrusel. Con una sola, no.',
  },
  {
    clave: 'termino',
    falta: (e) => !e.ends_at,
    titulo: 'Di a qué hora termina',
    ayuda: 'Sin hora de término se cuenta que dura hasta el final del día, y quien mira no sabe cuánto reservar.',
  },
  {
    clave: 'descripcion',
    falta: (e) => (e.description?.trim().length ?? 0) < DESCRIPCION_CORTA,
    titulo: 'Cuenta un poco más',
    ayuda: 'La descripción es lo que decide si alguien va. Ahora es demasiado corta para eso.',
  },
  {
    clave: 'coordenadas',
    falta: (e) => !tieneCoordenadas(e),
    titulo: 'Fija el punto en el mapa',
    ayuda: 'Sin coordenada tu evento no sale en el mapa, y el mapa es por donde entra la gente.',
  },
]

/**
 * `{ faltan, hechas, total, listo }`.
 *
 * `faltan` y `hechas` son las revisiones, no números: la lista de lo que ya está
 * bien se enseña igual que la de lo que falta. Un panel que solo enumera
 * defectos es una regañina; enseñar las dos convierte lo mismo en progreso.
 */
export function completitud(evento) {
  if (!evento) return { faltan: [], hechas: [], total: 0, listo: false }
  const faltan = []
  const hechas = []
  REVISIONES.forEach((r) => {
    const { clave, titulo, ayuda } = r
    ;(r.falta(evento) ? faltan : hechas).push({ clave, titulo, ayuda })
  })
  // `carrusel` no cuenta como hueco cuando ni siquiera hay una imagen: son el
  // mismo problema en dos etapas, y decir las dos cosas a la vez se lee como si
  // faltaran dos cosas distintas.
  const sinImagenes = faltan.some((f) => f.clave === 'imagenes')
  const limpias = sinImagenes ? faltan.filter((f) => f.clave !== 'carrusel') : faltan
  return {
    faltan: limpias,
    hechas,
    total: REVISIONES.length,
    listo: limpias.length === 0,
  }
}
