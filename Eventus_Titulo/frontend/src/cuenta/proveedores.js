/**
 * Los proveedores de identidad con los que se puede entrar.
 *
 * ------------------------------------------------------------------------
 * Por qué van arriba del formulario, no debajo
 * ------------------------------------------------------------------------
 * Es lo que hace casi todo el mundo (Airbnb, Booking, Spotify, Notion) y la razón
 * es que **la mayoría entra por aquí**. Poner el correo y la contraseña primero
 * obliga a quien iba a pulsar un botón a leer dos campos que no va a usar, y
 * empuja a quien no tiene cuenta a inventarse una contraseña más.
 *
 * ------------------------------------------------------------------------
 * Sin colores de marca, y a propósito
 * ------------------------------------------------------------------------
 * Un botón azul de Facebook y otro negro de X al lado del acento de Eventus son
 * tres acentos discutiendo, y el token de acento aquí significa «la acción» —el
 * mismo criterio por el que la publicidad no puede ir en lima—. Además cada marca
 * tiene su propia guía de uso y sus propios contrastes, así que pintarlos bien en
 * los dos temas serían seis combinaciones que mantener.
 *
 * Se resuelve con el glifo de la marca —que es lo que se reconoce— sobre el botón
 * `outline` de siempre.
 *
 * ------------------------------------------------------------------------
 * Solo el glifo, y el nombre en la etiqueta
 * ------------------------------------------------------------------------
 * Los tres van en una fila, sin texto visible. El nombre no se pierde: viaja en
 * `aria-label` y en `title`, y sigue siendo «Continuar con X» y no «Iniciar sesión
 * con X» — el mismo botón sirve para entrar y para crear la cuenta, que es lo que
 * hace el proveedor, así que no promete cuál de las dos va a pasar.
 *
 * `titulo` sigue haciendo falta justo por eso: es de donde sale esa etiqueta.
 */

/**
 * Nota sobre X, que conviene tener por escrito antes de la defensa: es el más
 * flojo de los tres como proveedor de identidad. Su API de autenticación pasó a
 * ser de pago por niveles, mucha gente ya no tiene cuenta, y no garantiza
 * devolver un correo verificado — que es justo el dato que hace falta para poder
 * avisar de un evento. Se deja porque Daniel lo pidió y porque el hueco de la
 * pantalla es el mismo; si hubiera que quitar uno, es este.
 *
 * El que falta y algún día hará falta es **Apple**: si Eventus llega a tener app
 * de iOS, ofrecer otros proveedores sin ofrecer «Sign in with Apple» es motivo de
 * rechazo en la App Store. Hoy Eventus es web, así que no toca todavía.
 */
export const PROVEEDORES = [
  { clave: 'google', titulo: 'Google', icono: 'google' },
  { clave: 'facebook', titulo: 'Facebook', icono: 'facebook' },
  { clave: 'x', titulo: 'X', icono: 'twitter-x' },
]
