/**
 * Los términos y la privacidad, para poder leerlos antes de aceptarlos.
 *
 * ------------------------------------------------------------------------
 * Por qué hay un texto aquí y no un enlace
 * ------------------------------------------------------------------------
 * Porque la casilla decía «Acepto los términos y la privacidad» y **no había
 * términos**: ni enlace, ni pantalla, ni texto. Pedir que se acepte lo que no se
 * puede leer no es un descuido de maquetación, es una casilla que no significa
 * nada — y `terms_accepted` se guarda en la base de datos como si significara algo.
 *
 * ------------------------------------------------------------------------
 * Este texto es provisional, y hay que decirlo
 * ------------------------------------------------------------------------
 * Es un texto **genérico**, escrito para que la pantalla esté completa mientras
 * no haya uno redactado de verdad. Lo pidió así Daniel el 27-08-2026: «de momento
 * podemos utilizar un texto genérico pero tiene que mostrar algo para poder
 * aceptarlo».
 *
 * Lo que no hace es fingir: el último apartado dice, dentro del propio documento,
 * que es un borrador. Un texto legal de mentira que se presenta como definitivo es
 * peor que no tenerlo, porque nadie vuelve a mirarlo.
 *
 * Vive en su propio archivo y no dentro del formulario porque el día que llegue el
 * texto de verdad se cambia aquí, y porque la misma lista tendrá que salir en la
 * pantalla de la cuenta y en el pie de la web.
 */

/** La fecha del texto que hay hoy. Se enseña arriba: un documento legal sin fecha
    no se puede comparar con el que había antes. */
export const TERMINOS_VERSION = 'Borrador · 27 de agosto de 2026'

export const TERMINOS = [
  {
    titulo: '1. Qué es Eventus',
    cuerpo:
      'Eventus es una plataforma para descubrir eventos y para que quien los organiza los publique. Al crear una cuenta aceptas estas condiciones de uso y la política de privacidad que se resume más abajo.',
  },
  {
    titulo: '2. Tu cuenta',
    cuerpo:
      'Los datos que entregas al registrarte tienen que ser tuyos y estar correctos. Eres responsable de tu contraseña y de lo que se haga desde tu cuenta. Puedes cerrarla cuando quieras desde tu perfil.',
  },
  {
    titulo: '3. Publicar eventos',
    cuerpo:
      'Publicar requiere una cuenta de organizador aprobada por el equipo. La información de cada evento —fecha, lugar, precio y condiciones— es responsabilidad de quien lo publica, y Eventus puede retirar lo que incumpla estas condiciones o la ley.',
  },
  {
    titulo: '4. Qué datos guardamos',
    cuerpo:
      'Guardamos lo que nos entregas al registrarte y lo que necesitamos para que la plataforma funcione: tu perfil, los eventos que guardas o a los que asistes, y tus reseñas. No vendemos tus datos ni los cedemos a terceros salvo obligación legal.',
  },
  {
    titulo: '5. Tus derechos',
    cuerpo:
      'Puedes pedir acceso a tus datos, su corrección o su eliminación escribiendo al equipo desde la sección de soporte. Atendemos la solicitud en un plazo razonable y te confirmamos por correo.',
  },
  {
    titulo: '6. Cambios en estas condiciones',
    cuerpo:
      'Si cambian, te avisamos por correo antes de que empiecen a regir. Seguir usando Eventus después de ese aviso significa que las aceptas.',
  },
  {
    titulo: '7. Sobre este texto',
    cuerpo:
      'Este es un texto provisional del proyecto Eventus, publicado para que el registro pueda completarse mientras se redacta la versión definitiva. No sustituye a un documento legal revisado.',
  },
]
