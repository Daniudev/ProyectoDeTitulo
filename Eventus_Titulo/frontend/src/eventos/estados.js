/*
 * Los estados de la revisión de un evento, como se leen en pantalla.
 *
 * Vivían dentro de «Mis eventos». Se sacaron aquí cuando el panel del organizador
 * también tuvo que decirlos (9 de noviembre de 2026): con una copia en cada
 * pantalla, el día que cambie un rótulo cambiaría en una sola.
 */

/**
 * Cómo se lee cada estado de la revisión.
 *
 * `publicado` **no está**, y es a propósito: es lo esperado, así que no lleva
 * distintivo. Un distintivo en las filas que están bien deja de significar nada;
 * el que importa es el que se sale de lo normal.
 */
/*
 * El nombre que se lee, que no es el nombre del estado.
 *
 * ------------------------------------------------------------------------
 * «Rechazado» decía algo que a veces no era cierto
 * ------------------------------------------------------------------------
 * Desde el 11 de septiembre de 2026 un evento publicado cae a `rechazado` solo
 * con **editarlo**, si el cambio lo saca de lo que su permiso amparaba: otro
 * lugar, otro día, empezar antes o terminar más tarde. Es exacto —dejó de estar
 * autorizado— y suena a que alguien te dijo que no, cuando fue consecuencia de
 * tu propia edición. Lo señaló Daniel y decidió el rótulo.
 *
 * «Sin permiso vigente» sirve para los dos casos y no miente en ninguno: lo
 * rechazó una persona, o se salió de lo autorizado. **Por qué** lo dice el
 * motivo, que va justo al lado.
 *
 * `borrador` cambia por lo mismo. Dejó de ser un sitio donde viven eventos —el
 * formulario crea, sube y entrega de una vez— así que ver uno significa que algo
 * se rompió a mitad, y «Borrador» lo presenta como si fuera normal.
 */
export const ESTADOS = {
  borrador: {
    titulo: 'Sin terminar',
    variante: 'neutral',
    icono: 'file-earmark',
  },
  en_revision: {
    titulo: 'En revisión',
    variante: 'warning',
    icono: 'hourglass-split',
  },
  rechazado: {
    titulo: 'Sin permiso vigente',
    variante: 'danger',
    icono: 'x-circle',
  },
}

/** Los que todavía no se ven en el mapa: esperan revisión o hay que corregirlos. */
export const esPendiente = (evento) => evento?.estado != null && evento.estado !== 'publicado'
