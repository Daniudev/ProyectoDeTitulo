/**
 * El correo: comprobar que tiene la forma de una dirección.
 *
 * ------------------------------------------------------------------------
 * Por qué hay una comprobación aquí, si antes se decía que no la hubiera
 * ------------------------------------------------------------------------
 * El formulario tenía escrito «nada de validar el formato del correo a mano: el
 * navegador ya sabe». Y era verdad a medias: el navegador solo valida un
 * `type="email"` **cuando el formulario se envía de verdad**, y aquí no hay
 * `<form>` que se envíe — el botón llama a una función. Así que la única regla
 * que corría era «tiene una arroba y mide más de cuatro».
 *
 * Con eso, `@.com` pasaba al paso siguiente (lo probó Daniel el 27-08-2026): son
 * cinco caracteres y tiene arroba. La cuenta reventaba después, en el servidor,
 * con un 422 de Pydantic — a dos pantallas de distancia del campo que estaba mal.
 *
 * ------------------------------------------------------------------------
 * Qué comprueba, y qué **no**
 * ------------------------------------------------------------------------
 * Que haya algo antes de la arroba, un dominio con al menos una etiqueta, y una
 * extensión de dos letras o más. Ni una letra más allá: la expresión regular
 * «completa» del RFC 5322 tiene varios miles de caracteres y rechaza direcciones
 * que funcionan. Lo que esto atrapa es la errata —`@.com`, `daniel@`, `daniel.cl`—,
 * que es el 99 % de lo que se escribe mal.
 *
 * Lo que **no** puede saber es si la dirección existe. Eso solo lo dice un correo
 * de confirmación, y ese es otro trabajo.
 */

/**
 * Algo, arroba, etiquetas separadas por puntos, y una extensión de dos letras.
 *
 * Las etiquetas del dominio no pueden empezar ni terminar en guion (`-uno.cl`) ni
 * ir vacías (`a@.com`, `a@uno..cl`), que es justo lo que se cuela con un
 * `includes('@')`.
 */
const ETIQUETA = '[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?'
const FORMA = new RegExp(`^[^\\s@]+@(?:${ETIQUETA}\\.)+[A-Za-z]{2,}$`)

/** El largo de `User.email` en la base, y el máximo que admite un correo. */
export const CORREO_MAXIMO = 254

export const correoValido = (valor) => {
  const limpio = valor.trim()
  return limpio.length <= CORREO_MAXIMO && FORMA.test(limpio)
}
