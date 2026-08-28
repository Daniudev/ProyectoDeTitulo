/**
 * La contraseña: qué se le pide y qué le falta.
 *
 * ------------------------------------------------------------------------
 * Por qué ocho caracteres no bastan
 * ------------------------------------------------------------------------
 * Hasta ahora la única regla era el largo, y con eso «12345678» entraba —lo
 * probó Daniel el 27-08-2026 y pasó sin protesta—. Ocho dígitos seguidos están
 * en la primera página de cualquier lista de contraseñas filtradas: el largo
 * mide cuánto se tarda en escribirla, no cuánto se tarda en adivinarla.
 *
 * Así que las reglas son cinco y se comprueban por separado, no en una sola
 * expresión regular gigante: hace falta poder decir **cuál** falta mientras se
 * escribe, y una regla sola solo sabe decir «no».
 *
 * ------------------------------------------------------------------------
 * Y por qué vive aquí y no dentro del formulario
 * ------------------------------------------------------------------------
 * Por lo mismo que `rut.js`: el backend valida la misma contraseña en
 * `UserCreate.validate_password` y en `CambioContrasena.validar_nueva`. Las tres
 * pantallas que la piden —crear cuenta, cambiar la clave, y mañana recuperarla—
 * tienen que pedir exactamente lo mismo, o habrá una que deje escribir algo que
 * el servidor va a rechazar después de haberlo escrito.
 */

/**
 * El largo mínimo, **8 y no 6**.
 *
 * Estaba en 6 en el formulario y en 8 en el backend, así que se podía pulsar
 * «crear cuenta» con una clave que el servidor iba a rechazar. Manda el que
 * valida de verdad.
 */
export const CLAVE_MINIMA = 8

/**
 * Las cinco condiciones, en el orden en que se enseñan.
 *
 * Cada una lleva dos textos y no uno. `texto` es el de la lista de la ayuda, donde
 * hay sitio para dar ejemplos; `breve` es el que se encadena en la frase de lo que
 * falta, donde los ejemplos de tres condiciones seguidas la vuelven ilegible.
 */
export const REQUISITOS_CLAVE = [
  {
    clave: 'largo',
    texto: `Al menos ${CLAVE_MINIMA} caracteres`,
    breve: `al menos ${CLAVE_MINIMA} caracteres`,
    cumple: (v) => v.length >= CLAVE_MINIMA,
  },
  {
    clave: 'mayuscula',
    texto: 'Una mayúscula',
    breve: 'una mayúscula',
    cumple: (v) => /[A-ZÁÉÍÓÚÜÑ]/.test(v),
  },
  {
    clave: 'minuscula',
    texto: 'Una minúscula',
    breve: 'una minúscula',
    cumple: (v) => /[a-záéíóúüñ]/.test(v),
  },
  { clave: 'numero', texto: 'Un número', breve: 'un número', cumple: (v) => /\d/.test(v) },
  {
    clave: 'simbolo',
    // Se dan ejemplos porque «un símbolo» no dice si el espacio cuenta o si hay
    // una lista cerrada. Cuenta cualquier cosa que no sea letra ni número.
    texto: 'Un símbolo: . , - _ ! ? # $',
    breve: 'un símbolo',
    cumple: (v) => /[^A-Za-z0-9]/.test(v),
  },
]

/** «a, b y c». Una coma entre todas menos la última, que lleva «y». */
const enumerar = (trozos) =>
  trozos.length <= 1
    ? (trozos[0] ?? '')
    : `${trozos.slice(0, -1).join(', ')} y ${trozos[trozos.length - 1]}`

/**
 * Las cinco, enumeradas: «al menos 8 caracteres, una mayúscula, … y un símbolo».
 *
 * Se arma desde la misma lista que todo lo demás porque la dicen tres sitios —el
 * globo de la «i», el pie de «cambiar la contraseña» y el mensaje del servidor— y
 * escribirla a mano en cada uno es garantizar que un día digan cosas distintas.
 */
export const CONDICIONES_ENUMERADAS = enumerar(REQUISITOS_CLAVE.map((r) => r.breve))

/** Las que todavía no cumple, en orden. Vacío significa que ya está bien. */
export const requisitosQueFaltan = (clave) => REQUISITOS_CLAVE.filter((r) => !r.cumple(clave))

export const claveValida = (clave) => requisitosQueFaltan(clave).length === 0

/**
 * «La contraseña necesita una mayúscula y un símbolo», o `null` si no falta nada.
 *
 * En minúscula y sin punto final los tramos intermedios, porque esto se pega
 * detrás de «necesita» y se lee como una frase, no como una lista de errores.
 */
export const queLeFaltaALaClave = (clave) => {
  const faltan = requisitosQueFaltan(clave)
  if (faltan.length === 0) return null
  return `La contraseña necesita ${enumerar(faltan.map((r) => r.breve))}.`
}
