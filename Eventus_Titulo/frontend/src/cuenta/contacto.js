/**
 * Cómo dar con una organización: el teléfono y el enlace.
 *
 * ------------------------------------------------------------------------
 * Por qué existe este archivo
 * ------------------------------------------------------------------------
 * Porque el paso de organización dejaba pasar cualquier cosa. Lo probó Daniel el
 * 28-08-2026 y quedó en la base de datos una solicitud con teléfono `123213123`,
 * web `ASDASDASDA` y nombre `41231241254`. Las tres reglas que había eran de largo:
 * ocho dígitos el teléfono, cuatro caracteres el enlace, dos el nombre. Contar
 * caracteres comprueba que el campo no está vacío, y eso no es lo que hacía falta
 * comprobar.
 *
 * ------------------------------------------------------------------------
 * Lo que un validador **no** puede hacer
 * ------------------------------------------------------------------------
 * Decir si el número contesta o si la cuenta de Instagram existe. Eso es una
 * llamada y una petición a internet. Lo que sí puede es exigir que **tengan la
 * forma de lo que se pide**: un teléfono chileno tiene nueve dígitos y no empieza
 * por 1; un enlace tiene un punto y una extensión, o empieza por arroba.
 *
 * Con eso se va lo tecleado al azar, que es de lo que se trata. Lo que quede —un
 * número que existe pero no es suyo— lo ve la persona que aprueba la solicitud, y
 * para eso está el paso de aprobación.
 */

/**
 * Un teléfono chileno.
 *
 * Nueve dígitos, con o sin el `+56` delante y escrito con los espacios que se
 * quiera. El primero dice qué es: **9** un móvil, y de **2 a 8** los códigos de
 * área de la red fija —2 en Santiago, 32 en Valparaíso, 41 en Concepción—.
 *
 * Lo que se cae es lo que no empieza por ninguno de esos, que es lo que sale al
 * teclear números al azar: `123213123` empieza por 1 y no es de nadie.
 */
export const telefonoValido = (valor) => {
  const digitos = String(valor).replace(/\D/g, '')
  // El código de país es opcional, así que se quita si está: `+56 9 1234 5678` y
  // `9 1234 5678` son el mismo número y los dos tienen que valer.
  const nacional = digitos.startsWith('56') && digitos.length > 9 ? digitos.slice(2) : digitos
  return /^[2-9]\d{8}$/.test(nacional)
}

/**
 * Una dirección web o una cuenta de Instagram.
 *
 * Dos formas, y se aceptan las dos porque una organización pequeña muchas veces no
 * tiene web y sí tiene Instagram:
 *
 *   - `@lacuenta` — arroba y entre 2 y 30 de letra, número, punto o guion bajo,
 *     que es lo que Instagram admite en un nombre.
 *   - `miorg.cl`, `www.miorg.cl`, `https://miorg.cl/eventos` — con o sin esquema,
 *     con o sin ruta, pero **con un punto y una extensión**. Es el punto lo que
 *     separa un dominio de una palabra suelta, y sin él `ASDASDASDA` es un enlace.
 */
const CUENTA = /^@[A-Za-z0-9._]{2,30}$/
const ETIQUETA = '[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?'
const DIRECCION = new RegExp(`^(https?://)?(${ETIQUETA}\\.)+[A-Za-z]{2,}(/\\S*)?$`)

export const enlaceValido = (valor) => {
  const limpio = String(valor).trim()
  if (limpio.length === 0 || /\s/.test(limpio)) return false
  return CUENTA.test(limpio) || DIRECCION.test(limpio)
}

/**
 * ¿Esto es un nombre, o son teclas?
 *
 * Dos letras como mínimo. Suena a poco y es justo lo que faltaba: `41231241254`
 * pasaba el «dos caracteres» sin tener una sola letra. Un nombre de organización
 * puede llevar cifras —«Productora 22»— pero no puede ser solo cifras.
 *
 * `\p{L}` y no `[a-z]`: «Ñandú» y «Fundación Ñuñoa» son nombres, y una clase ASCII
 * los cuenta como si tuvieran menos letras de las que tienen.
 */
export const tieneNombre = (valor) => (String(valor).match(/\p{L}/gu) ?? []).length >= 2

/**
 * ¿Hay algo escrito que se pueda leer?
 *
 * Tres palabras de dos letras o más, y que la mitad de lo escrito sean letras.
 *
 * **Esto no detecta un texto sin sentido, y no puede.** `QWEQWRT341 4 141FASDASD`
 * tiene palabras, tiene letras y no quiere decir nada; distinguirlo de un nombre
 * propio poco común, de una sigla o de un texto en otro idioma no lo hace una
 * expresión regular sin rechazar descripciones legítimas, que es el fallo caro: a
 * quien se le rechaza una descripción de verdad no tiene otra que poner.
 *
 * Lo que sí para es el campo relleno con cifras o con una sola palabra. Lo demás lo
 * lee la persona que aprueba la solicitud — es exactamente para lo que existe ese
 * paso, y hasta que apruebe, la cuenta no publica nada.
 */
export const pareceDescripcion = (valor) => {
  const texto = String(valor).trim()
  const palabras = texto.split(/\s+/).filter((p) => /\p{L}{2,}/u.test(p))
  const letras = (texto.match(/\p{L}/gu) ?? []).length
  const sinEspacios = texto.replace(/\s/g, '').length
  return palabras.length >= 3 && sinEspacios > 0 && letras / sinEspacios >= 0.5
}
