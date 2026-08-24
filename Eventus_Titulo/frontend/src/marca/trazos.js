/**
 * La geometría oficial del isotipo.
 *
 * Copiada tal cual de `documentacion/diseno/logo/marca/svg/`. **Es la fuente
 * de la verdad del dibujo: no se redibuja aquí.** Si el kit cambia, se cambia
 * este archivo; nada más en la aplicación conoce estas coordenadas.
 *
 * Cinco círculos en rueda —las personas— y un marcador —el lugar—. El pin se
 * mete en el hueco que dejan los círculos de abajo: su arco (centro 37,74 y
 * radio 13, así que sube hasta y=61) solapa con los círculos de `cy=56`, que
 * bajan hasta y=67. El solape es del diseño, no un descuadre.
 *
 * Antes aquí había miles de coordenadas que potrace sacó de un PNG, porque el
 * isotipo anterior era un dibujo. Este no: es geometría, y como tal se escribe
 * con primitivas. El PNG de origen ya ni existe.
 */

/** El isotipo. Es la pieza que funciona sola, del favicon a la barra superior. */
export const ISOTIPO = {
  viewBox: '0 0 74 95',
  circulos: [
    { cx: 37, cy: 11 },
    { cx: 63, cy: 26 },
    { cx: 63, cy: 56 },
    { cx: 11, cy: 26 },
    { cx: 11, cy: 56 },
  ],
  radio: 11,
  pin: 'M37 95 L26.79 82.05 A13 13 0 1 1 47.21 82.05 Z',
}

/**
 * Los mismos círculos, en **orden de recorrido**: arriba, derecha-arriba,
 * derecha-abajo, izquierda-abajo, izquierda-arriba. Da la vuelta a la rueda.
 *
 * No es el orden del isotipo —allí los dos de la izquierda van al revés—, y la
 * diferencia importa: el indicador de carga enciende los puntos en cascada con
 * `:nth-of-type`, así que el orden en el DOM **es** la animación. Copiarlo del
 * isotipo haría que la luz saltara de un lado a otro en vez de girar.
 */
export const RECORRIDO = [
  { cx: 37, cy: 11 },
  { cx: 63, cy: 26 },
  { cx: 63, cy: 56 },
  { cx: 11, cy: 56 },
  { cx: 11, cy: 26 },
]

/**
 * Las proporciones de los dos encajes, medidas sobre los SVG del kit para no
 * inventarlas. En ambos la referencia es el alto del isotipo.
 *
 * Horizontal (`eventus-logo-horizontal.svg`, 251.42×60): el isotipo va a
 * escala 0.631579 —alto 60— y la palabra a 40, o sea dos tercios. El hueco
 * mide 18, que son 0.45em de la palabra, y el tracking 1.6 (+4%).
 *
 * Apilado (`eventus-logo-apilado.svg`, 114.24×90.33): la palabra baja a 23
 * sobre el mismo isotipo de 60, y el tracking sube a 2.07 (+9%). El kit la
 * ensancha a propósito para que case con el ancho del isotipo; con el +4% del
 * horizontal quedaría estrecha y flotando debajo.
 *
 * `hueco` va en `em` de la palabra, no en píxeles, para que el encaje aguante
 * igual a 24 px que a 64.
 *
 * El del apilado **no es el 14 del kit traducido directo**: allí la medida va
 * de la base del isotipo al alto de la mayúscula, y un `gap` de CSS va de caja
 * a caja. Con `line-height: 1`, la mayúscula de Outfit empieza 0.16em por
 * debajo del borde de su caja —medido con `measureText` sobre la fuente que
 * carga de verdad, que no es lo mismo que sobre la de reserva—, así que el
 * hueco pedido es 14/60 − 0.16 × (23/60), que en em de la palabra son 0.4487.
 * Redondeado a 0.45, la diferencia es 0.03 px a tamaño 64.
 */
export const ENCAJE = {
  horizontal: { palabra: 40 / 60, hueco: '0.45em', tracking: '0.04em' },
  apilado: { palabra: 23 / 60, hueco: '0.45em', tracking: '0.09em' },
}
