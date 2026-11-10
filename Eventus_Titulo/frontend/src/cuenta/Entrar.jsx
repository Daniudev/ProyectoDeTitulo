import { useId, useState } from 'react'

import Button from '../ui/Button'
import { CONDICIONES_ENUMERADAS, REQUISITOS_CLAVE, queLeFaltaALaClave } from './clave'
import { enlaceValido, pareceDescripcion, telefonoValido, tieneNombre } from './contacto'
import { correoValido } from './correo'
import { TIPOS_DE_ORGANIZACION } from './organizacion'
import { formatearRut, rutValido } from './rut'
import { TERMINOS, TERMINOS_VERSION } from './terminos'
import { sugerirUsuario, usuarioValido } from './usuario'
import { ACCESO } from '../soporte/soporte'

/**
 * Entrar en Eventus: la pantalla que no existía.
 *
 * Hasta ahora «Iniciar sesión» y «Registrarse» eran atajos del andamio que
 * saltaban directos a «asistente». Esto es la pantalla de verdad, y es **una capa
 * más sobre el mapa**: entrar es algo que se hace mientras miras Eventus, no un
 * sitio al que te lleva.
 *
 * ------------------------------------------------------------------------
 * Los pasos, y por qué son una sola capa
 * ------------------------------------------------------------------------
 * `entrar` → `crear` → `organizacion`, y por otro lado `recuperar` → `enviado` →
 * `acceso` → `acceso-enviado`. Todos viajan en el mismo objeto de `capa` que el
 * resto de la aplicación, así que no hay una segunda invariante que mantener:
 * `ponerCapa` sigue siendo el único embudo y esto no puede coexistir con la ficha
 * ni con el panel.
 *
 * Que sea una capa y no varias tiene una consecuencia buena que se usa aquí: el
 * componente **no se desmonta al cambiar de paso**, así que lo escrito en el paso
 * 1 sigue estando cuando se vuelve del 2. Sin eso, «volver a tus datos» sería
 * «rellenarlo otra vez».
 *
 * ------------------------------------------------------------------------
 * Registrarse ya como organizador
 * ------------------------------------------------------------------------
 * Es lo que pidió Daniel el 06-08-2026 y lo que el checklist ya tenía decidido:
 * los dos caminos —registrarse ya como organizador, o pedirlo teniendo cuenta—
 * desembocan en «en revisión», y ninguno publica nada hasta que alguien apruebe.
 *
 * La app heredada tenía el casillero «quiero ser organizador de eventos», pero
 * solo levantaba la bandera: los datos de la organización se pedían **después**,
 * en otro modal, en otro momento. Eso es una vuelta de más para quien entró
 * justamente a publicar. Aquí el casillero abre el paso 2 en el sitio, y el botón
 * cambia de «Crear mi cuenta» a «Continuar» para avisar de que falta algo.
 *
 * Marcarlo también cambia lo que hacen los proveedores: Google sabe quién eres,
 * no a qué organización perteneces, así que con el casillero puesto un proveedor
 * también lleva al paso 2 en vez de dejarte dentro.
 *
 * ------------------------------------------------------------------------
 * Un enlace, no dos
 * ------------------------------------------------------------------------
 * Google pone dos —«¿Olvidaste tu correo?» y «¿Olvidaste tu contraseña?»— y puede
 * permitírselo porque tiene varios identificadores por cuenta (teléfono, correo de
 * recuperación) para buscarte. Eventus tiene un correo. Instagram, Facebook, X,
 * GitHub, Spotify, Airbnb y Booking ponen uno solo.
 *
 * Aquí va uno, y dice **«¿No puedes entrar?»** en vez de «¿Olvidaste tu
 * contraseña?». Dos enlaces parten una decisión que la persona no puede tomar:
 * quien no puede entrar no sabe si su problema es cuál era su cuenta o cuál era su
 * clave. Sabe que no puede entrar. Y «olvidaste tu contraseña» ya da por hecho el
 * diagnóstico.
 *
 * ------------------------------------------------------------------------
 * La respuesta no dice si el correo existe
 * ------------------------------------------------------------------------
 * Ésta es la decisión que después cuesta cambiar. «Ese correo no está registrado»
 * le dice a cualquiera si una dirección tiene cuenta en Eventus, y con eso se puede
 * ir probando direcciones — es enumeración de cuentas. Se contesta siempre igual:
 * *si* hay una cuenta con ese correo, le llega un mensaje. Cuesta un poco de
 * comodidad y evita convertir la pantalla en un comprobador de direcciones.
 *
 * ------------------------------------------------------------------------
 * El botón no se apaga: se pulsa, y dice qué falta
 * ------------------------------------------------------------------------
 * Es el cambio del 27-08-2026, y viene de probar la pantalla: el botón apagado no
 * dice **cuál** de los seis campos está mal. Quien deja uno a medias ve un botón
 * que no responde, y la única salida era una nota debajo explicando en general que
 * hacían falta todos.
 *
 * Ahora el botón siempre se puede pulsar. Al pulsarlo con algo incompleto no se
 * envía nada: se levanta `intentado`, sale un aviso que **nombra los campos** y
 * cada uno de ellos se marca en rojo con lo que le falta debajo. Y hasta el primer
 * intento no hay nada en rojo: nadie ha hecho nada mal todavía por no haber
 * terminado de escribir.
 *
 * Las reglas viven fuera —`correo.js`, `clave.js`, `rut.js`— porque el servidor
 * valida las mismas y las dos comprobaciones tienen que dar el mismo resultado.
 * La del correo hacía falta: aquí no hay `<form>` que se envíe, así que el
 * `type="email"` del navegador nunca llegaba a comprobar nada y `@.com` pasaba de
 * largo hasta reventar en un 422 del backend, a dos pantallas del campo.
 */
const Entrar = ({
  paso = 'entrar',
  onPaso,
  onEntrar,
  onReportarAcceso,
  onCerrar,
  /*
   * Lo que dijo el servidor cuando dijo no.
   *
   * No estaba en el prototipo porque allí no había servidor que pudiera negarse.
   * Y hace falta: sin esto, «Credenciales incorrectas» o «ese correo ya tiene
   * cuenta» se quedan en la consola y el botón parece no haber hecho nada, que es
   * la peor respuesta posible a un intento de entrar.
   */
  error = null,
  enviando = false,
  /*
   * Solo el paso de la organización, para quien **ya tiene cuenta**.
   *
   * Es la puerta del menú —«¿Organizas eventos?» y, tras un rechazo, «Corregir y
   * volver a enviarla»—. Antes abría otro formulario, el del prototipo, que no
   * pedía ni el RUT ni el teléfono: el servidor los exige, así que la solicitud
   * no salía nunca y el aviso pedía dos campos que no estaban en pantalla. Ahora
   * es este mismo paso, con los seis campos: un solo formulario para el mismo
   * dato, y no dos que validan distinto.
   *
   * `previa` trae lo que la cuenta ya tenía escrito, para que corregir una
   * solicitud rechazada no obligue a escribirla entera otra vez.
   */
  soloOrganizacion = false,
  previa = null,
}) => {
  // Quién eres.
  const [nombre, setNombre] = useState('')
  const [apellido, setApellido] = useState('')
  const [usuario, setUsuario] = useState('')
  const [correo, setCorreo] = useState('')
  const [clave, setClave] = useState('')
  const [verClave, setVerClave] = useState(false)
  const [terminos, setTerminos] = useState(false)
  const [quiereOrganizar, setQuiereOrganizar] = useState(false)

  /*
   * Si el usuario ya se escribió a mano, la sugerencia deja de pisarlo.
   *
   * Sin esta bandera, corregir una letra del apellido después de haber elegido tu
   * usuario te lo reescribe: escribiste «dwiz» y al arreglar «Urrutía» vuelve a
   * poner «daniel.urrutia». La sugerencia ayuda hasta que estorba.
   */
  const [usuarioTocado, setUsuarioTocado] = useState(false)

  // Tu organización, si has marcado que quieres publicar.
  const [orgNombre, setOrgNombre] = useState(previa?.organization_name ?? '')
  const [orgTipo, setOrgTipo] = useState(previa?.organization_type ?? '')
  const [rut, setRut] = useState(previa?.rut ?? '')
  const [telefono, setTelefono] = useState(previa?.phone ?? '')
  const [orgQue, setOrgQue] = useState(previa?.organization_description ?? '')
  const [orgWeb, setOrgWeb] = useState(previa?.organization_website ?? '')

  /*
   * Con qué se está entrando. En el prototipo era `correo` o la clave de un
   * proveedor, porque el paso 2 se alcanzaba desde los dos sitios; sin
   * proveedores portados hoy siempre es `correo`.
   *
   * Se conserva en vez de borrarse porque es el parámetro por el que el padre
   * sabría distinguirlos, y el día que exista OAuth el hueco ya está hecho.
   */
  const [via, setVia] = useState('correo')

  /*
   * Si ya se pulsó el botón. Es lo que cambia el formulario de callado a marcado:
   * hasta el primer intento no hay nada en rojo, y desde el primer intento cada
   * campo que falta dice lo suyo.
   */
  const [intentado, setIntentado] = useState(false)

  // El desplegable de los términos. Empieza cerrado: es algo a lo que se recurre,
  // no algo que haya que leer para pasar. La «i» de la contraseña no lleva estado
  // — es un globo de CSS que va con el puntero. Ver más abajo.
  const [verTerminos, setVerTerminos] = useState(false)

  /* El globo de la «i» necesita un `id` para colgarlo del botón con
     `aria-describedby`: es como un lector de pantalla lo lee, ya que «pasar el
     puntero por encima» ahí no existe. */
  const idDelGlobo = useId()

  // Recuperar la cuenta y avisar de que no puedes entrar.
  const [correoDeContacto, setCorreoDeContacto] = useState('')
  const [queTePasa, setQueTePasa] = useState('')

  const creando = paso === 'crear'
  const enFormulario = paso === 'entrar' || creando
  const enOrganizacion = paso === 'organizacion'

  /*
   * Lo que le falta a cada campo, o `null` si está bien.
   *
   * Uno por campo y no un booleano por formulario, que es lo que había: con un
   * booleano solo se puede apagar el botón, y apagar el botón no dice cuál de los
   * seis campos es. Así el aviso de arriba puede nombrarlos y cada campo puede
   * escribir debajo lo suyo.
   *
   * **Entrar no puede exigir la contraseña fuerte.** Quien tenga una cuenta
   * anterior a esta regla no podría ni intentarlo; ahí solo se comprueba que haya
   * escrito algo. Las reglas nuevas se aplican al crearla, que es cuando se decide.
   *
   * En el paso de organización **no hay campos opcionales**, y es una decisión de
   * Daniel del 06-08-2026: esto es una solicitud que alguien del equipo tiene que
   * aprobar, y no se puede aprobar lo que no está. Las columnas siguen siendo
   * `nullable=True` en la base de datos, y está bien: un asistente no tiene
   * organización. Lo obligatorio es el formulario, no la columna.
   */
  const fallos = {
    nombre: nombre.trim().length >= 2 ? null : 'Escribe tu nombre.',
    apellido: apellido.trim().length >= 2 ? null : 'Escribe tu apellido.',
    usuario: usuarioValido(usuario)
      ? null
      : 'Entre 3 y 30 caracteres: minúsculas, números, punto, guion o guion bajo.',
    correo: correoValido(correo)
      ? null
      : 'Escribe un correo completo, con nombre, arroba y dominio.',
    clave: creando ? queLeFaltaALaClave(clave) : clave.length > 0 ? null : 'Escribe tu contraseña.',
    terminos: terminos ? null : 'Hay que aceptar los términos para crear la cuenta.',
    // Dos caracteres bastaban y `41231241254` los tenía. Ahora hacen falta letras.
    orgNombre:
      orgNombre.trim().length >= 2 && tieneNombre(orgNombre)
        ? null
        : 'Escribe el nombre de tu organización.',
    orgTipo: orgTipo !== '' ? null : 'Elige un tipo.',
    /*
     * El RUT es el de `rut.js`: largo, cuerpo y dígito verificador, el mismo
     * algoritmo que corre en el servidor. Vacío y mal escrito no dicen lo mismo: a
     * un campo en blanco no se le pide que revise el dígito verificador.
     */
    rut: rutValido(rut)
      ? null
      : rut.trim() === ''
        ? 'Escribe tu RUT.'
        : 'Revisa el RUT, incluido el dígito verificador.',
    // Nueve dígitos y un primer dígito que exista, no ocho dígitos cualesquiera.
    telefono: telefonoValido(telefono)
      ? null
      : 'Un teléfono chileno de nueve dígitos, con o sin +56.',
    /*
     * Veinte caracteres —el mismo mínimo que el de contar un incidente— y algo con
     * forma de frase. Lo que ninguna regla puede decir es si lo escrito **significa**
     * algo; eso lo lee quien aprueba la solicitud. Ver `pareceDescripcion`.
     */
    orgQue:
      orgQue.trim().length >= 20 && pareceDescripcion(orgQue)
        ? null
        : 'Describe en un par de líneas a qué se dedican.',
    // Con un punto y su extensión, o con arroba delante. Antes bastaban cuatro
    // caracteres sin espacios, y por ahí entró `ASDASDASDA`.
    orgWeb: enlaceValido(orgWeb)
      ? null
      : 'Una dirección como miorg.cl, o tu cuenta como @miorg.',
  }

  /*
   * Qué campos mira cada paso, y **con qué nombre se llaman en pantalla**. El
   * aviso de «revisa estos campos» tiene que decir «Correo», no «correo»: si no
   * coincide con la etiqueta que hay encima del recuadro, no se encuentra.
   */
  const CAMPOS = {
    entrar: [['correo', 'Correo'], ['clave', 'Contraseña']],
    crear: [
      ['nombre', 'Nombre'],
      ['apellido', 'Apellido'],
      ['usuario', 'Nombre de usuario'],
      ['correo', 'Correo'],
      ['clave', 'Contraseña'],
      ['terminos', 'Términos y privacidad'],
    ],
    organizacion: [
      ['orgNombre', 'Nombre de la organización'],
      ['orgTipo', 'Tipo'],
      ['rut', 'RUT'],
      ['telefono', 'Teléfono'],
      ['orgQue', 'Descripción de la organización'],
      ['orgWeb', 'Web o Instagram'],
    ],
  }
  const camposDelPaso = CAMPOS[enOrganizacion ? 'organizacion' : creando ? 'crear' : 'entrar']
  const faltan = camposDelPaso.filter(([campo]) => fallos[campo])

  /** Marcado solo después del primer intento. Ver la nota de cabecera. */
  const marcado = (campo) => intentado && Boolean(fallos[campo])
  const claseCampo = (campo) => `ev-punto__campo${marcado(campo) ? ' ev-punto__campo--mal' : ''}`

  /**
   * El pie de un campo: el ejemplo mientras va bien, lo que falta cuando no.
   *
   * **En esta pantalla no queda ni un `placeholder`.** Es la decisión de Daniel del
   * 28-08-2026 y cierra lo que se venía arreglando campo a campo: el texto de
   * dentro del recuadro desaparece con la primera letra —justo cuando se empieza a
   * poder escribir mal—, y un campo con texto gris dentro se lee de lejos como un
   * campo ya rellenado. Los dos problemas son del sitio, no del texto.
   *
   * Así que lo que decía cada `placeholder` está aquí abajo, donde se queda. Y
   * cuando hay algo que corregir, el ejemplo se cambia por el motivo en vez de
   * sumar una línea más: un campo nunca tiene dos pies.
   *
   * El ejemplo va solo, sin «por ejemplo:» delante. Debajo de un recuadro de
   * correo, `nombre@correo.cl` ya no puede ser otra cosa, y dos palabras de
   * presentación por campo suman una línea de ruido por campo.
   */
  const pieDe = (campo, ejemplo) =>
    marcado(campo) ? (
      <span className="ev-entrar__ayuda-campo ev-entrar__ayuda-campo--mal">{fallos[campo]}</span>
    ) : ejemplo ? (
      <span className="ev-entrar__ayuda-campo">{ejemplo}</span>
    ) : null

  /** El aviso de arriba, con los campos por su nombre. Uno por paso. */
  const avisoDeLoQueFalta = intentado && faltan.length > 0 && (
    <p className="ev-resenas__aviso ev-entrar__falta" role="alert">
      <i className="bi bi-exclamation-triangle-fill" aria-hidden="true" />
      <span>
        {faltan.length === 1 ? 'Falta un campo por revisar' : 'Faltan campos por revisar'}:{' '}
        {faltan.map(([, nombre]) => nombre).join(', ')}.
      </span>
    </p>
  )

  /** Cambiar de paso limpia las marcas: lo del paso anterior ya no está a la vista. */
  const irA = (siguiente) => {
    setIntentado(false)
    onPaso(siguiente)
  }

  /*
   * El título es el nombre de la tarjeta, no la acción del botón. «Entrar» es lo
   * que dice el botón de abajo; arriba va «Inicio de sesión», que es dónde estás.
   * Lo mismo con «Registrarse».
   *
   * Y la bajada solo cuando **dice algo que no se ve**: cuántos pasos quedan. Las
   * dos que había —«para guardar eventos, seguir a quien organiza y reseñar» y «es
   * gratis, y solo hace falta para lo tuyo»— vendían la pantalla a alguien que ya
   * decidió entrar en ella. `null` se salta el párrafo entero, no deja el hueco.
   */
  const titulos = {
    entrar: ['Inicio de sesión', null],
    crear: ['Registrarse', quiereOrganizar ? 'Tus datos · paso 1 de 2' : null],
    organizacion: [
      'Tu organización',
      soloOrganizacion ? 'Para poder publicar tus eventos' : 'Para poder publicar · paso 2 de 2',
    ],
    // `recuperar` y `enviado` se fueron con el correo que no existe; ver la nota
    // de más abajo. «¿No puedes entrar?» pasa a ser el título de este paso, que
    // es a donde va ahora ese enlace.
    acceso: ['¿No puedes entrar?', 'Cuéntanos qué pasa. Esto sí llega a una persona del equipo'],
    'acceso-enviado': ['Ya está', 'Te contestamos por correo'],
  }
  const [titulo, bajada] = titulos[paso] ?? titulos.entrar

  /**
   * El nombre y el apellido van juntos a un sitio más: la sugerencia de usuario.
   * Se escriben así, con una función por campo, y no con un `useEffect` que mire
   * los dos: el efecto se dispararía también al volver del paso 2 y reescribiría
   * un usuario que la persona ya había dejado como quería.
   */
  const escribirNombre = (valor) => {
    setNombre(valor)
    if (!usuarioTocado) setUsuario(sugerirUsuario(valor, apellido))
  }

  const escribirApellido = (valor) => {
    setApellido(valor)
    if (!usuarioTocado) setUsuario(sugerirUsuario(nombre, valor))
  }

  /**
   * Terminar. Es el único sitio que decide en qué estado queda la cuenta, y por
   * eso lo dice explícito en vez de dejarlo a quien llame: `comoOrganizador`
   * significa «en revisión», no «organizador» — no publica nada hasta que el
   * equipo lo apruebe.
   */
  /*
   * Todo lo escrito, junto, para quien tenga que mandarlo.
   *
   * Los nombres son los de la API y no los del formulario: `first_name` y no
   * `nombre`. Traducir aquí, en un solo sitio, es lo mismo que hace el adaptador
   * del mapa — y así el padre reenvía sin tener que saber cómo se llaman los
   * campos por dentro de esta pantalla.
   */
  const datos = () => ({
    // Paso 1
    first_name: nombre.trim(),
    last_name: apellido.trim(),
    username: usuario.trim(),
    email: correo.trim(),
    password: clave,
    terms_accepted: terminos,
    // Paso 2. Van sueltos y no en un objeto anidado porque así los espera
    // `BecomeOrganizer`.
    organization_name: orgNombre.trim(),
    organization_type: orgTipo,
    organization_description: orgQue.trim(),
    organization_website: orgWeb.trim(),
    rut: formatearRut(rut),
    phone: telefono.trim(),
  })

  const terminar = () => {
    if (faltan.length > 0) {
      setIntentado(true)
      return
    }
    setIntentado(false)
    onEntrar?.(via, { comoOrganizador: quiereOrganizar, ...datos() })
  }

  /** Con el correo: o se acaba aquí, o se sigue al paso 2. */
  const conCorreo = () => {
    /*
     * Aquí se para lo incompleto, y **no en el `disabled` del botón**. La
     * diferencia está en lo que se ve: un botón apagado no dice qué falta, y este
     * camino levanta el aviso con los campos por su nombre. Ver la nota de
     * cabecera.
     */
    if (faltan.length > 0) {
      setIntentado(true)
      return
    }
    setIntentado(false)
    setVia('correo')
    if (creando && quiereOrganizar) {
      onPaso('organizacion')
      return
    }
    onEntrar?.('correo', { comoOrganizador: false, ...datos() })
  }

  /**
   * Lo que se mandará al backend cuando exista, con la forma del ticket.
   *
   * Se construye aunque aquí no haya dónde guardarlo, por lo mismo que en el resto
   * del prototipo: **la forma es la del backend**, no una parecida. Y deja a la
   * vista lo que el modelo de hoy no permite — `user_id` es `nullable=False` y aquí
   * no hay usuario, así que el ticket viaja con `contacto` y sin `user_id`. Es un
   * cambio de migración, está anotado en el checklist.
   */
  const enviarAcceso = () => {
    onReportarAcceso?.({
      ticket_type: ACCESO.clave,
      priority: ACCESO.prioridad,
      subject: 'No puedo entrar en mi cuenta',
      description: queTePasa.trim(),
      user_id: null,
      // Sin cuenta, la única forma de contestar. Es el campo que hace que el
      // ticket sirva para algo.
      contacto: correoDeContacto.trim(),
      resolved: false,
      created_at: new Date().toISOString(),
    })
    onPaso('acceso-enviado')
  }

  return (
    <>
      <div className="va__ficha-cabecera">
        <div>
          <h2 className="va__ficha-titulo">{titulo}</h2>
          {bajada && <p className="va__ficha-lugar">{bajada}</p>}
        </div>
        <button
          type="button"
          className="va__ficha-cerrar"
          onClick={onCerrar}
          aria-label="Cerrar"
        >
          <i className="bi bi-x-lg" aria-hidden="true" />
        </button>
      </div>

      <div className="va__ficha-cuerpo ev-entrar">
        {/* ------------------------------------------------- entrar / crear */}

        {enFormulario && (
          <>
            {/*
              Aquí iban Google, Facebook y X, y **no se portan**.

              No hay backend de OAuth: ni cliente registrado en ninguno de los tres,
              ni endpoint que canjee su token por el nuestro. Los tres botones
              existirían y no harían nada, que es justo lo que este proyecto evita
              en todas las demás pantallas — el mismo criterio que dejó fuera
              «Notificaciones» del menú y el andamio de «ver el menú como».

              Con ellos se va también la fila del «o con tu correo», que separaba
              dos caminos, y el aviso de «acepta los términos y estos tres se
              activan». Los términos siguen haciendo falta para crear la cuenta;
              lo que se va es la nota que hablaba de los proveedores.

              Vuelven el día que haya con qué: `proveedores.js` se queda en el
              repositorio con su razonamiento —incluida la nota de que X es el más
              flojo de los tres y de que Apple hará falta si algún día hay app de
              iOS—, porque esa decisión no hay que volver a tomarla.
            */}

            {/* Nombre y apellido, y son dos campos porque en la base de datos son
                dos: `first_name` y `last_name`, los dos obligatorios. Partir
                «Daniel Urrutia Muñoz» por el primer espacio adivina mal en cuanto
                aparece un nombre compuesto, y aquí el apellido se usa para dirigirse
                a alguien y para la sugerencia de usuario. */}
            {creando && (
              <>
                {/* Y sin pie tampoco: un ejemplo debajo de «Nombre» no enseña nada
                    que la etiqueta no diga ya. El pie está para lo que tiene forma
                    —un correo, un RUT, un enlace—, no para todos los campos. */}
                <div className="ev-crear__dos">
                  {/* 50 es el largo de `first_name` y `last_name`. */}
                  <label className={claseCampo('nombre')}>
                    <span>Nombre</span>
                    <input
                      type="text"
                      value={nombre}
                      autoComplete="given-name"
                      maxLength={50}
                      onChange={(e) => escribirNombre(e.target.value)}
                    />
                    {pieDe('nombre')}
                  </label>

                  <label className={claseCampo('apellido')}>
                    <span>Apellido</span>
                    <input
                      type="text"
                      value={apellido}
                      autoComplete="family-name"
                      maxLength={50}
                      onChange={(e) => escribirApellido(e.target.value)}
                    />
                    {pieDe('apellido')}
                  </label>
                </div>

                <label className={claseCampo('usuario')}>
                  <span>Nombre de usuario</span>
                  <input
                    type="text"
                    value={usuario}
                    autoComplete="username"
                    /* 30, no los 150 de la columna: es el nombre con el que te ven
                       los demás, y 150 caracteres no es un nombre. Ver `usuario.js`. */
                    maxLength={30}
                    onChange={(e) => {
                      setUsuarioTocado(true)
                      // A minúsculas al escribir y no al enviar: si el campo acepta
                      // «Daniel» y luego el usuario resulta ser «daniel», nadie
                      // sabe con cuál de los dos se registró.
                      setUsuario(e.target.value.toLowerCase())
                    }}
                  />
                  {/* Un ejemplo y no la regla escrita: «minúsculas, números, punto y
                      guion» obliga a montar el nombre en la cabeza, y `nombre.apellido`
                      se copia. La regla sigue estando y sale aquí mismo, pero solo
                      cuando lo escrito no la cumple.

                      El ejemplo es genérico y no un nombre real —estaba puesto el de
                      Daniel—: un campo que se rellena solo desde el nombre y el
                      apellido no necesita enseñar los de otra persona. */}
                  {pieDe('usuario', 'nombre.apellido')}
                </label>
              </>
            )}

            <label className={claseCampo('correo')}>
              <span>Correo</span>
              <input
                type="email"
                value={correo}
                autoComplete="email"
                maxLength={254}
                onChange={(e) => setCorreo(e.target.value)}
              />
              {pieDe('correo', 'nombre@correo.cl')}
            </label>

            {/* La contraseña, con el ojo dentro del campo.
                No es adorno: es lo que permite tener un mínimo de 8 sin obligar a
                escribirla dos veces. Confirmar la contraseña —lo que hacía la app
                heredada— sirve para lo mismo (que no se te cuele una errata) y
                cuesta un campo entero, y quien copia y pega en los dos no
                comprueba nada. */}
            <label className={claseCampo('clave')}>
              <span className="ev-entrar__etiqueta">
                Contraseña
                {/*
                  La «i». Lo pidió Daniel el 27-08-2026 después de quedarse fuera sin
                  saber por qué, y resuelve un problema concreto: **las reglas de una
                  contraseña hay que poder consultarlas antes de escribirla**, no solo
                  descubrirlas al fallar.

                  Es un globo que aparece al pasar el puntero y se va al sacarlo, no
                  un desplegable que hay que abrir y volver a cerrar: lo que cuenta
                  son dos líneas, y para dos líneas un clic de ida y otro de vuelta
                  son dos clics de más. Lo enseña y lo esconde el CSS —`:hover` y
                  `:focus-visible`—, así que no hay estado que se pueda quedar abierto
                  al cambiar de paso.

                  Sigue siendo un `<button>` y no un `<span>`: con `tabIndex` a mano
                  se llega igual, pero solo un control de verdad sale en la lista de
                  elementos de un lector de pantalla y admite `aria-describedby`, que
                  es como se lee el globo sin puntero. No hace nada al pulsarlo, y por
                  eso lleva `preventDefault`: vive dentro de la etiqueta del campo, y
                  sin él un clic movería el foco al recuadro de la contraseña.
                */}
                {creando && (
                  <span className="ev-entrar__pista">
                    <button
                      type="button"
                      className="ev-entrar__info"
                      onClick={(e) => e.preventDefault()}
                      aria-describedby={idDelGlobo}
                      aria-label="Qué necesita una contraseña segura"
                    >
                      <i className="bi bi-info-circle" aria-hidden="true" />
                    </button>
                    <span className="ev-entrar__globo" id={idDelGlobo} role="tooltip">
                      Necesita {CONDICIONES_ENUMERADAS}.
                    </span>
                  </span>
                )}
              </span>
              <span className="ev-entrar__clave">
                <input
                  type={verClave ? 'text' : 'password'}
                  value={clave}
                  autoComplete={creando ? 'new-password' : 'current-password'}
                  onChange={(e) => setClave(e.target.value)}
                />
                <button
                  type="button"
                  className="ev-entrar__ojo"
                  onClick={() => setVerClave((v) => !v)}
                  aria-label={verClave ? 'Ocultar la contraseña' : 'Ver la contraseña'}
                  aria-pressed={verClave}
                >
                  <i className={`bi bi-eye${verClave ? '-slash' : ''}`} aria-hidden="true" />
                </button>
              </span>

              {/*
                Las cinco condiciones, marcándose mientras se escribe.

                Al crear la cuenta y no al entrar: en el paso de entrar no hay nada
                que cumplir, la contraseña ya es la que es. Y aparece sola en cuanto
                se teclea la primera letra —no hay que ir a buscar la «i»— porque el
                sitio donde importa saber la regla es mientras se está inventando la
                clave. Cinco líneas que se van poniendo en verde valen más que un
                «no cumple los requisitos» al final: se ve cuál falta.

                El globo de la «i» dice lo mismo en una frase, y es para antes de
                escribir nada. Los dos salen de `REQUISITOS_CLAVE`, así que no pueden
                contradecirse.
              */}
              {creando ? (
                (clave.length > 0 || marcado('clave')) && (
                  <ul className="ev-entrar__requisitos">
                    {REQUISITOS_CLAVE.map((requisito) => {
                      const cumple = requisito.cumple(clave)
                      return (
                        <li
                          key={requisito.clave}
                          className={`ev-entrar__requisito${cumple ? ' ev-entrar__requisito--ok' : ''}`}
                        >
                          <i
                            className={`bi bi-${cumple ? 'check-circle-fill' : 'circle'}`}
                            aria-hidden="true"
                          />
                          <span>{requisito.texto}</span>
                        </li>
                      )
                    })}
                  </ul>
                )
              ) : (
                pieDe('clave')
              )}
            </label>

            {/* -------------------------------------------- las dos casillas */}

            {creando && (
              <>
                {/*
                  El casillero que se lleva la vuelta de más. Marcado, el botón de
                  abajo cambia de nombre y la bajada de la cabecera empieza a contar
                  pasos: las dos cosas avisan de que después de esto hay otra
                  pantalla, antes de pulsar.
                */}
                <label className="ev-crear__casilla ev-entrar__casilla">
                  <input
                    type="checkbox"
                    checked={quiereOrganizar}
                    onChange={(e) => setQuiereOrganizar(e.target.checked)}
                  />
                  <span>Quiero organizar eventos</span>
                </label>

                {/*
                  La casilla decía «acepto los términos» y **no había términos**: ni
                  enlace, ni pantalla, ni texto. Aceptar lo que no se puede leer no
                  es un descuido de maquetación —`terms_accepted` se guarda en la
                  base de datos como si significara algo—.

                  El texto se despliega aquí mismo y no en otra capa: esta pantalla
                  ya es una capa sobre el mapa, y abrir una segunda encima obligaría
                  a cerrarla para volver a un formulario a medio llenar. Es
                  provisional y lo dice dentro; ver `terminos.js`.
                */}
                <div className="ev-entrar__terminos-bloque">
                  <label className="ev-crear__casilla ev-entrar__casilla">
                    <input
                      type="checkbox"
                      checked={terminos}
                      onChange={(e) => setTerminos(e.target.checked)}
                    />
                    <span>Acepto los términos y la privacidad</span>
                  </label>

                  <button
                    type="button"
                    className="ev-entrar__enlace"
                    onClick={() => setVerTerminos((v) => !v)}
                    aria-expanded={verTerminos}
                  >
                    {verTerminos ? 'Ocultar los términos' : 'Leer los términos y la privacidad'}
                  </button>

                  {verTerminos && (
                    /* Con `tabIndex` porque es una caja que se desplaza: sin él, quien
                       navega con teclado no puede llegar a moverla y solo ve el primer
                       apartado. */
                    <div
                      className="ev-entrar__terminos"
                      role="region"
                      aria-label="Términos y privacidad"
                      tabIndex={0}
                    >
                      <p className="ev-entrar__terminos-version">{TERMINOS_VERSION}</p>
                      {TERMINOS.map(({ titulo, cuerpo }) => (
                        <section key={titulo}>
                          <h3>{titulo}</h3>
                          <p>{cuerpo}</p>
                        </section>
                      ))}
                    </div>
                  )}

                  {marcado('terminos') && (
                    <span className="ev-entrar__ayuda-campo ev-entrar__ayuda-campo--mal">
                      {fallos.terminos}
                    </span>
                  )}
                </div>
              </>
            )}

            {avisoDeLoQueFalta}

            {error && (
              <p className="ev-resenas__aviso ev-entrar__falta" role="alert">
                <i className="bi bi-exclamation-triangle-fill" aria-hidden="true" />
                <span>{error}</span>
              </p>
            )}

            <Button
              variant="accent"
              icon={
                creando
                  ? quiereOrganizar
                    ? 'arrow-right'
                    : 'person-plus'
                  : 'box-arrow-in-right'
              }
              block
              loading={enviando}
              /* Solo se apaga mientras se envía. Lo incompleto lo para `conCorreo`,
                 que además puede decir qué falta. */
              disabled={enviando}
              onClick={conCorreo}
            >
              {creando ? (quiereOrganizar ? 'Continuar' : 'Crear mi cuenta') : 'Entrar'}
            </Button>

            {/*
              El enlace de recuperación **solo cuando se está entrando**. En «crear
              cuenta» no tiene sentido: todavía no hay contraseña que recuperar, y
              ofrecerlo ahí es una salida que devuelve a la misma pantalla.
            */}
            {!creando && (
              <button
                type="button"
                className="ev-entrar__enlace"
                onClick={() => irA('acceso')}
              >
                ¿No puedes entrar?
              </button>
            )}

            <p className="ev-entrar__cambiar">
              {creando ? '¿Ya tienes cuenta?' : '¿No tienes cuenta?'}{' '}
              <button
                type="button"
                className="ev-entrar__enlace"
                onClick={() => irA(creando ? 'entrar' : 'crear')}
              >
                {creando ? 'Entrar' : 'Crear una'}
              </button>
            </p>
          </>
        )}

        {/* ------------------------------------------------- organización */}

        {enOrganizacion && (
          <>
            {/*
              El aviso, dicho en una línea y sin explicar la política.

              Decía «publicar espera a que alguien del equipo revise esto: es lo que
              evita que cualquiera anuncie un evento en nombre de otro» — cierto, y
              es el argumento de por qué existe la revisión, que no es lo que
              necesita saber quien está rellenando el formulario. Lo que necesita
              saber es que queda en validación y que le vamos a avisar. Lo pidió así
              Daniel el 27-08-2026: mensajes genéricos, no cercanos, y que se
              entiendan de una pasada.

              Y **no dice «por correo»**. Decirlo compromete a montar el envío de
              correo, que no está presupuestado; «te notificaremos» lo cumple igual
              un aviso dentro de la propia aplicación, que es lo que hay. Prometer un
              canal concreto deja a alguien mirando su bandeja de entrada.

              El texto va dentro de un `<span>`, y no es adorno: este bloque es
              `display: flex`, así que cada elemento inline se vuelve una columna
              propia y un párrafo suelto se parte en tiras de dos palabras.
            */}
            <p className="ev-resenas__aviso">
              <i className="bi bi-hourglass-split" aria-hidden="true" />
              <span>
                Tu cuenta quedará en validación. Te notificaremos cuando esté
                aprobada.
              </span>
            </p>

            {/* Los `maxLength` son los de las columnas, no números elegidos: 100 en
                `organization_name`, 15 en `phone`, 200 en `organization_website`.
                Cortar aquí es preferible a que el servidor rechace un formulario
                entero por tres letras de más. */}
            <label className={claseCampo('orgNombre')}>
              <span>Nombre de la organización</span>
              <input
                type="text"
                value={orgNombre}
                autoComplete="organization"
                maxLength={100}
                onChange={(e) => setOrgNombre(e.target.value)}
              />
              {pieDe('orgNombre')}
            </label>

            <label className={claseCampo('orgTipo')}>
              <span>Tipo</span>
              <select value={orgTipo} onChange={(e) => setOrgTipo(e.target.value)}>
                <option value="">Elige uno…</option>
                {TIPOS_DE_ORGANIZACION.map((t) => (
                  <option key={t.clave} value={t.clave}>
                    {t.titulo}
                  </option>
                ))}
              </select>
              {pieDe('orgTipo')}
            </label>

            {/* El RUT y el teléfono, juntos porque los dos son «cómo dar contigo»
                y ninguno de los dos necesita el ancho entero. */}
            <div className="ev-crear__dos">
              {/* El RUT se comprueba con `rutValido`: largo, cuerpo y **dígito
                  verificador**, el mismo módulo 11 que corre en el servidor
                  (`UserCreate.validate_rut`). Aquí se avisa mientras se escribe y no
                  solo al enviar, porque un dígito mal puesto se corrige en el
                  momento y no dos pantallas después. */}
              <label className={claseCampo('rut')}>
                <span>RUT</span>
                <input
                  type="text"
                  value={rut}
                  inputMode="text"
                  onChange={(e) => setRut(e.target.value)}
                  // Los puntos y el guion se ponen al salir del campo, no en cada
                  // tecla: reformatear mientras se escribe manda el cursor al final
                  // y hace imposible corregir una cifra del medio.
                  onBlur={() => setRut(formatearRut(rut))}
                />
                {rut !== '' && !rutValido(rut) ? (
                  <span className="ev-entrar__ayuda-campo ev-entrar__ayuda-campo--mal">
                    Ese RUT no cuadra. Revisa el último dígito.
                  </span>
                ) : (
                  /* `12.345.678-5`, y el 5 importa: el ejemplo que había —
                     `12.345.678-9`— **no es un RUT válido**. Al 12.345.678 le toca un
                     5 por el módulo 11, así que copiarlo daba «ese RUT no cuadra». Un
                     ejemplo que el propio validador rechaza es peor que no poner
                     ninguno. */
                  pieDe('rut', '12.345.678-5')
                )}
              </label>

              <label className={claseCampo('telefono')}>
                <span>Teléfono</span>
                <input
                  type="tel"
                  value={telefono}
                  autoComplete="tel"
                  /* 15 es el largo de `User.phone`, y da la casualidad de que
                     «+56 9 1234 5678» mide exactamente 15. No sobra ni uno. */
                  maxLength={15}
                  onChange={(e) => setTelefono(e.target.value)}
                />
                {pieDe('telefono', '+56 9 1234 5678')}
              </label>
            </div>

            {/* «Qué organizan» sonaba a pregunta de conversación y dejaba dudando
                si se esperaba una categoría —que ya se eligió arriba, en «Tipo»— o un
                texto. «Descripción de la organización» dice qué se escribe. */}
            <label className={claseCampo('orgQue')}>
              <span>Descripción de la organización</span>
              <textarea rows={3} value={orgQue} onChange={(e) => setOrgQue(e.target.value)} />
              {pieDe('orgQue', 'Dos líneas. Es lo que lee quien aprueba la solicitud')}
            </label>

            {/* `type="text"` y no `url`: la etiqueta dice «o Instagram», y un
                `type="url"` rechaza «@tucuenta» con un mensaje del navegador que no
                explica nada. Se acepta lo uno o lo otro y se dice cuál abajo. */}
            <label className={claseCampo('orgWeb')}>
              <span>Web o Instagram</span>
              <input
                type="text"
                value={orgWeb}
                autoComplete="url"
                maxLength={200}
                onChange={(e) => setOrgWeb(e.target.value)}
              />
              {pieDe('orgWeb', 'miorg.cl, o tu cuenta como @miorg')}
            </label>

            {avisoDeLoQueFalta}

            {error && (
              <p className="ev-resenas__aviso ev-entrar__falta" role="alert">
                <i className="bi bi-exclamation-triangle-fill" aria-hidden="true" />
                <span>{error}</span>
              </p>
            )}

            {/* Aquí estaba la nota de «aquí no hay campos opcionales», que explicaba
                en general por qué el botón no respondía. La sustituye el aviso de
                arriba, que nombra los campos que faltan y los marca en el formulario:
                dice lo mismo y además dice cuáles. */}
            <Button
              variant="accent"
              icon="send"
              block
              loading={enviando}
              disabled={enviando}
              onClick={terminar}
            >
              Enviar a revisión
            </Button>

            {/* Volver es un enlace abajo y no una flecha en la cabecera, como en los
                otros tres pasos de esta misma pantalla. Lo escrito no se pierde: la
                capa es una sola y el componente no se desmonta al cambiar de paso. */}
            {!soloOrganizacion && (
              <button
                type="button"
                className="ev-entrar__enlace"
                onClick={() => irA('crear')}
              >
                Volver a tus datos
              </button>
            )}
          </>
        )}

        {/* ---------------------------------------------------- recuperar */}

        {/*
          El paso `recuperar` del prototipo **no se porta**, y esto es lo que más
          conviene tener claro de esta pantalla.

          Allí pedía el correo y decía «si hay una cuenta, el mensaje ya va en
          camino». Aquí eso sería mentira: no hay endpoint de recuperación, ni
          servidor de correo, ni tabla de enlaces de un solo uso. Y no es una
          mentira cualquiera — es la que deja a alguien esperando un mensaje que no
          va a llegar, mirando su correo no deseado, sin intentar nada más.

          Se pierde la decisión buena de ese paso, que era contestar lo mismo
          exista o no la cuenta para no convertir la pantalla en un comprobador de
          direcciones. Se conserva por escrito para cuando el endpoint exista.

          Así que «¿No puedes entrar?» va directo a `acceso`, que es el camino que
          **sí** llega a una persona: un ticket de soporte. Es un camino más lento
          y es de verdad, y el propio prototipo ya lo tenía puesto ahí abajo como
          la salida de quien no reconoce su correo o no recibe el mensaje.
        */}

        {/* ------------------------------------------------------- acceso */}

        {paso === 'acceso' && (
          <>
            {/* Mismo caso que el aviso del reloj de arena: el texto en un `<span>`
                para que el `<strong>` no lo parta en columnas. Este venía roto de
                antes; solo se veía menos porque el bloque no estaba centrado. */}
            <p className="ev-resenas__aviso">
              <i className="bi bi-key-fill" aria-hidden="true" />
              <span>
                Esto es lo único de soporte que <strong>no pide cuenta</strong>, y por
                una razón: no acusa a nadie. Reportar un evento sí la pide, porque un
                reporte anónimo se puede usar para molestar a quien organiza.
              </span>
            </p>

            {/* Estos dos `placeholder` no eran ejemplos sino instrucciones —«cualquiera
                al que tengas acceso», «con qué correo creaste la cuenta»—, y son las que
                peor aguantan estar dentro del recuadro: desaparecen al escribir la
                primera palabra, que es cuando todavía queda instrucción por seguir.
                Bajan al pie como todo lo demás. */}
            <label className="ev-punto__campo">
              <span>Un correo donde podamos contestarte</span>
              <input
                type="email"
                value={correoDeContacto}
                autoComplete="email"
                onChange={(e) => setCorreoDeContacto(e.target.value)}
              />
              <span className="ev-entrar__ayuda-campo">
                Cualquiera al que tengas acceso, no hace falta que sea el de la cuenta
              </span>
            </label>

            <label className="ev-punto__campo">
              <span>Qué pasa</span>
              <textarea
                rows={4}
                value={queTePasa}
                onChange={(e) => setQueTePasa(e.target.value)}
              />
              <span className="ev-entrar__ayuda-campo">
                Con qué correo o red social creaste la cuenta, si lo recuerdas, y qué
                ocurre al intentar entrar
              </span>
            </label>

            <Button
              variant="accent"
              icon="send"
              block
              disabled={
                !(correoDeContacto.includes('@') && queTePasa.trim().length >= 20)
              }
              onClick={enviarAcceso}
            >
              Enviar
            </Button>

            <button
              type="button"
              className="ev-entrar__enlace"
              onClick={() => onPaso('enviado')}
            >
              Volver
            </button>
          </>
        )}

        {/* ---------------------------------------------- acceso: enviado */}

        {paso === 'acceso-enviado' && (
          <>
            <p className="ev-soporte__enviado">
              <i className="bi bi-check-circle-fill" aria-hidden="true" />
              <span>
                <strong>Lo recibimos.</strong> Te contestamos a{' '}
                {correoDeContacto || 'tu correo'}. Como no hay cuenta con la que
                seguirlo desde aquí, la conversación sigue por correo.
              </span>
            </p>
            <button
              type="button"
              className="ev-entrar__enlace"
              onClick={() => irA('entrar')}
            >
              Volver a entrar
            </button>
          </>
        )}

        {/*
          Aquí iba la nota de los límites del prototipo —«en el prototipo no hay
          backend… cualquiera de estos botones te deja dentro»—, y se va por dos
          motivos. El primero es que **ya no es verdad**: esta pantalla habla con la
          API de verdad desde que se portó, no hay botones de proveedor que dejen
          entrar a nadie, y la solicitud de organizador sí llega a la cola del
          equipo. El segundo es que un párrafo de seis líneas debajo del botón es lo
          último que se lee en una pantalla donde lo último que se lee tendría que
          ser el botón.
        */}
      </div>
    </>
  )
}

export default Entrar
