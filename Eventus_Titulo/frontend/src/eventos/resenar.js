/**
 * Cuándo se puede reseñar un evento.
 *
 * ------------------------------------------------------------------------
 * La regla: durante o después, nunca antes
 * ------------------------------------------------------------------------
 * Se abre **cuando el evento empieza**, no cuando termina. La diferencia no es
 * teórica: un festival de tres días que arrancó ayer se puede reseñar hoy, y con
 * la puerta en el final no se habría podido hasta pasado mañana — justo cuando la
 * gente ya tiene menos que contar.
 *
 * Y antes no, nunca. Una reseña de algo que no ha empezado no es una opinión
 * sobre el evento: es una opinión sobre la expectativa, y mezclarlas rompe la
 * nota.
 *
 * ------------------------------------------------------------------------
 * Y el backend hace lo mismo, aunque su docstring diga otra cosa
 * ------------------------------------------------------------------------
 * `review_service._evento_reseñable` se describe como «ya ocurrió», que suena a
 * terminado, pero lo que comprueba es `event.date > utcnow()` — o sea el
 * **inicio**. Y `models/event.py` no tiene fecha de fin: solo `date`. Así que
 * «ya empezó» y «ya terminó» son ahora mismo la misma comprobación, y las dos
 * puertas coinciden por accidente.
 *
 * Por accidente y no por diseño, y eso es lo que hay que vigilar: el día que se
 * añada `ends_at` al modelo, la frase del docstring empujará a cambiar el
 * servicio a la fecha de fin y las dos puertas se separarán sin que nadie lo
 * haya decidido. La regla acordada es esta, la del inicio; si se toca el modelo,
 * hay que venir a leer esto antes.
 *
 * ------------------------------------------------------------------------
 * Lo que no se porta
 * ------------------------------------------------------------------------
 * `avisosDeResena`, que derivaba los avisos de «deja tu reseña» de los datos.
 * Necesita notificaciones, y en el backend no hay ni tabla ni endpoint — igual
 * que la fila «Notificaciones» del menú, que tampoco se portó. Vuelve el día que
 * exista dónde ponerlos, junto con `DIAS_ANTES_DE_PEDIR` y `DIAS_DE_VENTANA`.
 */

import { haEmpezado, yaPaso } from './formato'

/**
 * ¿Se puede reseñar ya? Y si no, por qué no — la pantalla necesita las dos cosas
 * para poder decir «podrás reseñarlo cuando empiece» en vez de no decir nada.
 */
export function puedeResenarse(evento, ahora = new Date()) {
  if (!evento) return { puede: false, porque: 'sin evento' }
  if (!haEmpezado(evento, ahora)) {
    return { puede: false, porque: 'todavia', enCurso: false }
  }
  return { puede: true, enCurso: !yaPaso(evento, ahora) }
}
