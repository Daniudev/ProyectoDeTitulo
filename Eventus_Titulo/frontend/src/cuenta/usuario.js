/**
 * El nombre de usuario: sugerirlo y comprobar su forma.
 *
 * ------------------------------------------------------------------------
 * Por qué se sugiere en vez de pedirlo en blanco
 * ------------------------------------------------------------------------
 * `User.username` es único y `nullable=False`, así que toda cuenta necesita uno
 * —también las que entren por Google, que no pasan por este formulario—. Y
 * pensar un nombre disponible es justo donde más gente abandona un registro: el
 * aviso de «ya está tomado» llega **después** de haberlo pensado.
 *
 * Así que se rellena solo desde el nombre y el apellido, y se puede cambiar.
 * Quien no quiere decidirlo no lo decide; quien quiere el suyo lo escribe. La
 * misma función servirá para las cuentas de proveedor, y por eso vive aquí y no
 * dentro del componente: si el usuario de una cuenta de Google se generara con
 * otra regla, habría dos formas de nombrar a la misma persona.
 *
 * ------------------------------------------------------------------------
 * Lo que esto **no** puede hacer en el prototipo
 * ------------------------------------------------------------------------
 * Decir si está libre. Eso es una consulta al servidor y aquí no hay servidor,
 * así que la pantalla no finge un «disponible ✓» que no ha comprobado: lo dice
 * en la nota de límites, con el resto de lo que falta.
 */

/**
 * Sin tildes, sin ñ, sin mayúsculas y sin nada que no sea letra o número.
 *
 * `NFD` parte cada letra acentuada en la letra y su acento, y el rango de
 * combinatorios se lleva el acento: «Muñoz» → «munoz», «Ibáñez» → «ibanez». Es
 * eso o una tabla de reemplazos escrita a mano, que siempre se queda corta.
 */
const sinAdornos = (texto) =>
  texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')

/**
 * «Daniel», «Urrutia Muñoz» → «daniel.urrutiamunoz». Sin apellido, solo el nombre.
 *
 * El recorte a 30 se limpia el separador que pueda quedar al final. Sin eso, un
 * nombre de 29 letras más el punto daba «christopheralexander.vanderberg» cortado
 * justo en el punto, y `usuarioValido` lo rechazaba: el campo salía relleno y en
 * rojo sin que la persona hubiera escrito nada.
 */
export const sugerirUsuario = (nombre, apellido) => {
  const n = sinAdornos(nombre)
  const a = sinAdornos(apellido)
  if (!n) return ''
  const junto = a ? `${n}.${a}` : n
  return junto.slice(0, 30).replace(/[._-]+$/, '')
}

/**
 * Minúsculas, números, punto, guion y guion bajo; entre 3 y 30; y ni empieza ni
 * termina en separador.
 *
 * El límite de la base de datos es 150, no 30. Se acorta a propósito: es el
 * nombre con el que te ven los demás, y 150 caracteres no es un nombre, es un
 * párrafo. El mínimo de 3 evita que las iniciales de alguien se coman el
 * nombre corto que otro sí iba a usar.
 */
export const usuarioValido = (usuario) => /^[a-z0-9][a-z0-9._-]{1,28}[a-z0-9]$/.test(usuario)
