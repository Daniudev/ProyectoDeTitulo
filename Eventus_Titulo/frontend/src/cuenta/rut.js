/**
 * El RUT chileno: formatearlo y comprobar su dígito verificador.
 *
 * ------------------------------------------------------------------------
 * Por qué está aquí y no dentro del formulario
 * ------------------------------------------------------------------------
 * Porque **el backend ya lo valida** —`UserCreate.validate_rut`, en
 * `app/schemas/user.py`— y las dos comprobaciones tienen que dar el mismo
 * resultado. Escrito dentro del componente, el día que una cambie nadie
 * encontrará la otra. Aquí es una función con nombre, y la de Python está a un
 * `grep` de distancia.
 *
 * El algoritmo es el mismo, a propósito: módulo 11 con multiplicadores 2..7
 * cíclicos de derecha a izquierda, resto 11 → «0» y resto 10 → «K».
 *
 * ------------------------------------------------------------------------
 * A quién se le pide
 * ------------------------------------------------------------------------
 * **Solo a organizadores.** Era una pregunta abierta del checklist —«¿sigue
 * siendo obligatorio con el login de Google por delante?»— y se cerró así el
 * 06-08-2026: el RUT identifica a quien se hace responsable de un evento, y
 * quien solo guarda eventos no tiene nada de lo que responder. Además resuelve
 * el choque con Google: entrar con un proveedor deja una cuenta de asistente, y
 * el RUT se pide en el paso de organización, que es un formulario de verdad
 * donde sí se puede pedir.
 *
 * Esto **pide un cambio en el backend**: hoy `UserCreate.rut` es obligatorio al
 * crear la cuenta. Queda anotado en el checklist.
 */

/** Solo lo que cuenta: dígitos y la K, sin puntos, guion ni espacios. */
const limpiar = (valor) => valor.replace(/[^0-9kK]/g, '').toUpperCase()

/**
 * El dígito que le corresponde a un cuerpo de RUT, o `null` si no hay cuerpo.
 * Se expone porque es lo único que de verdad hay que probar de este archivo.
 */
export const digitoVerificador = (cuerpo) => {
  if (!cuerpo) return null
  let suma = 0
  let multiplicador = 2
  for (let i = cuerpo.length - 1; i >= 0; i -= 1) {
    suma += Number(cuerpo[i]) * multiplicador
    multiplicador = multiplicador === 7 ? 2 : multiplicador + 1
  }
  const resto = 11 - (suma % 11)
  if (resto === 11) return '0'
  if (resto === 10) return 'K'
  return String(resto)
}

/**
 * Los RUT de relleno que **sí cuadran con la fórmula**.
 *
 * `11.111.111-1` y `22.222.222-2` pasan el módulo 11 —lo hacen los ocho, del 1 al
 * 8— y son los que se teclean cuando hay que poner un RUT y no se quiere poner el
 * propio. Los probó Daniel el 28-08-2026 y entraron los dos: el validador estaba
 * bien y la regla estaba incompleta.
 *
 * Por eso la comprobación no puede ser solo aritmética. El dígito verificador dice
 * que el número está bien escrito, no que sea de alguien.
 *
 * **Solo los ocho dígitos repetidos.** No se rechaza `12.345.678-5` aunque sea el
 * ejemplo de todo el mundo: es un número perfectamente asignable, y es el que sale
 * en el `placeholder` del formulario. Una lista más larga empieza a rechazar RUT de
 * verdad, que es un fallo peor — a quien le toque uno «raro» no tiene otro.
 */
const REPETIDO = /^(\d)\1+$/

/**
 * ¿Es un RUT válido? Comprueba el largo, el dígito y que no sea uno de relleno. No
 * si existe: eso no lo puede saber nadie sin preguntarle al Registro Civil.
 *
 * Acepta escrito como sea —«12345678-9», «12.345.678-9», «123456789»—, porque el
 * formato es cosa de `formatearRut` y rechazar por un punto que falta es
 * rechazar a alguien que puso bien su RUT.
 */
export const rutValido = (valor) => {
  const limpio = limpiar(valor)
  // 7 dígitos + dígito es el mínimo real (un RUT de 6 cifras ya casi no existe,
  // pero rechazarlo sería inventarse una regla); 9 es el máximo posible.
  if (limpio.length < 8 || limpio.length > 9) return false
  const cuerpo = limpio.slice(0, -1)
  // La K solo puede ir al final. Sin esto, «1K.234.567-8» pasaría a la suma y
  // `Number('K')` daría `NaN`, que compara falso con todo y colaría como error
  // de dígito en vez de como lo que es: un RUT mal escrito.
  if (!/^\d+$/.test(cuerpo)) return false
  if (REPETIDO.test(cuerpo)) return false
  return limpio.slice(-1) === digitoVerificador(cuerpo)
}

/**
 * «123456789» → «12.345.678-9». Con los puntos y el guion que pide el backend,
 * que valida contra `^\d{1,2}\.\d{3}\.\d{3}[-][0-9kK]{1}$`.
 *
 * **Se llama al salir del campo, no en cada tecla.** Formatear mientras se
 * escribe obliga a reponer el cursor a mano: el valor lo controla React, así que
 * cada reformateo lo manda al final, y quien vuelve a corregir el tercer dígito
 * lo pierde de sitio en cada pulsación. Al salir del campo no hay cursor que
 * mover, y la validación no depende de esto: `rutValido` limpia antes de mirar.
 */
export const formatearRut = (valor) => {
  const limpio = limpiar(valor)
  if (limpio.length < 2) return limpio
  const cuerpo = limpio.slice(0, -1)
  const dv = limpio.slice(-1)
  // Puntos de tres en tres empezando por la derecha, que es como se escribe.
  const conPuntos = cuerpo.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return `${conPuntos}-${dv}`
}
