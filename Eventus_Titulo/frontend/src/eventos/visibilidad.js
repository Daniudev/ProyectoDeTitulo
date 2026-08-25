/**
 * Hasta dónde llega cada bloque de un perfil.
 *
 * Eran dos niveles —tuyo o de todos— y son tres desde que se puede seguir a
 * alguien. El de en medio es el que hace que seguir signifique algo: el
 * reparto por defecto es no enseñar, así que sin él el perfil de cualquiera
 * sería su nombre y nada más, y seguirlo no cambiaría nada.
 *
 * Vive aquí y no en `datos.js` porque no es un dato de prueba: es la regla, y
 * la usan tanto los datos como la pantalla que los pinta. En un sitio solo,
 * que es como no se descuadran.
 *
 * El orden **importa**: van de menos a más, y se comparan por posición para no
 * encadenar condiciones.
 */
export const NIVELES = ['yo', 'seguidores', 'todos']

/** Cómo se dice cada nivel. En primera persona, que es quien lo elige. */
export const ETIQUETAS = {
  yo: { corta: 'Solo yo', larga: 'Solo yo', icono: 'lock' },
  seguidores: { corta: 'Seguidores', larga: 'Quien me sigue', icono: 'people' },
  todos: { corta: 'Cualquiera', larga: 'Cualquiera', icono: 'globe' },
}

/** El siguiente nivel, dando la vuelta. Es lo que hace el ojo al pulsarlo. */
export function siguienteNivel(nivel) {
  const i = NIVELES.indexOf(nivel)
  return NIVELES[(i + 1) % NIVELES.length]
}

/**
 * ¿Alcanzo yo un bloque declarado en `nivel`?
 *
 * `sigo` dice si sigo a su dueño. El umbral es lo mínimo que el bloque tiene
 * que declarar para que yo llegue: siguiéndole me basta con «seguidores»; sin
 * seguirle, hace falta «cualquiera».
 */
export function alcanza(nivel, sigo) {
  const umbral = sigo ? NIVELES.indexOf('seguidores') : NIVELES.indexOf('todos')
  return NIVELES.indexOf(nivel) >= umbral
}

/**
 * Si cuento como seguidor de alguien, **para lo que se ve**.
 *
 * Silenciar es mutuo y no es un bloqueo: el seguimiento sigue en pie, pero los
 * dos dejáis de contar como seguidores el uno del otro, así que cada uno cae
 * al nivel de un desconocido en el perfil del otro. Silenciar «no pueda ver
 * tus movimientos» tenía que llegar hasta aquí; si solo callara la campana, la
 * actividad se seguiría leyendo en el perfil y el silencio sería de mentira.
 *
 * Se pasa por esta función y no por `sigo` a secas en todas partes: es lo que
 * evita que alguien lo resuelva bien en la campana y se le olvide en el perfil.
 */
export function cuentaComoSeguidor(id, { sigo = [], silenciados = [] } = {}) {
  return sigo.includes(id) && !silenciados.includes(id)
}
