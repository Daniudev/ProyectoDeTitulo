/**
 * Dónde hay interés que la oferta no cubre.
 *
 * ------------------------------------------------------------------------
 * Por qué esto y no lo que se pidió literalmente
 * ------------------------------------------------------------------------
 * La petición del docente es: «analizar dónde se hicieron más eventos **exitosos
 * o fallidos** por categoría durante 1 año, para **vender puntos de interés**».
 * La segunda mitad —vender puntos de interés— la resuelve el recomendador de
 * zonas. La primera tiene un problema que conviene decir en voz alta antes de que
 * lo diga otro:
 *
 * **Eventus no puede saber si un evento fue un éxito.** No ve el objetivo de
 * quien lo organizó: un taller con treinta personas puede ser un éxito rotundo y
 * un festival con tres mil un fracaso si esperaba diez mil. El aforo declarado no
 * sirve de denominador —no está verificado y a menudo significa «sin límite»—, y
 * una plataforma que escribe «fallido» en el panel del cliente que paga por el
 * panel no sobrevive a la primera reunión.
 *
 * Así que se cambia la pregunta por una que **sí se puede contestar con lo que ya
 * se registra**, y que además es más vendible:
 *
 *     de «dónde hubo eventos exitosos»
 *     a  «dónde hay interés que la oferta no cubre»
 *
 * Cero etiquetas de éxito, cero juicios. Y en vez de repartir culpas, señala un
 * hueco de mercado, que es exactamente lo que un organizador compra.
 *
 * ------------------------------------------------------------------------
 * Qué se portó y qué no, y por qué
 * ------------------------------------------------------------------------
 * El módulo del prototipo tenía dos funciones: `brechaOfertaInteres(...)`, que
 * calculaba las filas en el navegador recibiendo una función `interesDe`, y
 * `frase(...)`, que las redacta.
 *
 * **Aquí solo está `frase`.** El cálculo se movió a `GET /api/analytics/brecha`,
 * y no por comodidad: hacerlo en el navegador obliga a mandarle el interés de
 * *todos* los eventos futuros del catálogo —cientos— y a exponer por evento una
 * cifra que hoy solo ve su dueño. Es un agregado de mercado, así que se agrega
 * donde están los datos.
 *
 * La redacción sí se queda aquí, y también a propósito: qué se puede **afirmar**
 * con esos números es una decisión de producto, y vive mejor junto a la pantalla
 * que la enseña que dentro de una consulta SQL.
 *
 * ------------------------------------------------------------------------
 * Y una advertencia que acompaña siempre a estas cifras
 * ------------------------------------------------------------------------
 * Metodológicamente esto es **análisis descriptivo** de dos distribuciones y su
 * diferencia. No es aprendizaje automático y no se presenta como tal. Y sobre
 * datos sembrados es descriptivo **del catálogo, no de Santiago** — por eso la
 * pantalla enseña siempre con cuántos eventos se calculó.
 */

/**
 * La frase que resume una fila, escrita aquí y no en el JSX.
 *
 * Nótese que **nunca dice «deberías»**: describe una diferencia y deja la
 * decisión a quien organiza, que es el único que sabe qué sabe hacer.
 *
 * Las claves son las que devuelve la API (`cuota_oferta`, `cuota_interes`), no
 * las del prototipo (`cuotaOferta`, `cuotaInteres`). Se leen tal cual en vez de
 * renombrarlas en un adaptador: es un solo objeto plano de una sola pantalla, y
 * una capa de traducción para seis claves cuesta más de lo que aclara.
 */
export function frase(fila) {
  /*
   * El umbral de ±3 puntos porcentuales no es un número redondo elegido al azar:
   * por debajo de esa diferencia, con el volumen que maneja el catálogo, mover un
   * par de eventos de categoría cambiaría el signo. Llamar «hueco de mercado» a
   * algo que se da vuelta con dos eventos sería vender ruido.
   *
   * Las frases son cortas desde el 9 de noviembre de 2026, a pedido de Daniel:
   * decían «Música es el 23 % de lo programado y el 28 % de lo que se guarda: se
   * busca más de lo que hay» con un «+5 pp» al lado. Lo que importa es la
   * conclusión; las dos cifras van aparte, en letra chica (`cifras`).
   */
  if (fila.eventos === 0) return 'Nadie lo está organizando y la gente lo guarda'
  if (fila.brecha > 0.03) return 'Hay más interés que eventos'
  if (fila.brecha < -0.03) return 'Hay más eventos que interés'
  return 'Interés y eventos parejos'
}

/** Las dos cuotas que sostienen la frase, para quien quiera el número. */
export function cifras(fila) {
  const oferta = Math.round(fila.cuota_oferta * 100)
  const interes = Math.round(fila.cuota_interes * 100)
  return `${oferta} % de los eventos · ${interes} % de lo que se guarda`
}
