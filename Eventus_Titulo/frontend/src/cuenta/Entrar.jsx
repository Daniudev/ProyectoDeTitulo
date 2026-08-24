import { useState } from 'react'

import Button from '../ui/Button'
import { TIPOS_DE_ORGANIZACION } from './organizacion'
import { formatearRut, rutValido } from './rut'
import { sugerirUsuario, usuarioValido } from './usuario'
import { ACCESO } from '../soporte/soporte'

/**
 * El largo mínimo de la contraseña, **8 y no 6**.
 *
 * Estaba en 6 aquí y en 8 en el backend (`UserCreate.validate_password`), así que
 * el formulario dejaba pulsar «crear cuenta» con una clave que el servidor iba a
 * rechazar. Se alinea con el que manda, que es el que valida de verdad.
 */
const CLAVE_MINIMA = 8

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
  const [orgNombre, setOrgNombre] = useState('')
  const [orgTipo, setOrgTipo] = useState('')
  const [rut, setRut] = useState('')
  const [telefono, setTelefono] = useState('')
  const [orgQue, setOrgQue] = useState('')
  const [orgWeb, setOrgWeb] = useState('')

  /*
   * Con qué se está entrando. En el prototipo era `correo` o la clave de un
   * proveedor, porque el paso 2 se alcanzaba desde los dos sitios; sin
   * proveedores portados hoy siempre es `correo`.
   *
   * Se conserva en vez de borrarse porque es el parámetro por el que el padre
   * sabría distinguirlos, y el día que exista OAuth el hueco ya está hecho.
   */
  const [via, setVia] = useState('correo')

  // Recuperar la cuenta y avisar de que no puedes entrar.
  const [correoDeContacto, setCorreoDeContacto] = useState('')
  const [queTePasa, setQueTePasa] = useState('')

  const creando = paso === 'crear'
  const enFormulario = paso === 'entrar' || creando
  const enOrganizacion = paso === 'organizacion'

  // Nada de validar el formato del correo a mano: el navegador ya sabe, y una
  // expresión regular escrita a ojo rechaza direcciones válidas de verdad.
  const correoParece = correo.includes('@') && correo.trim().length > 4

  /*
   * Entrar y crear no piden lo mismo, y **entrar no puede exigir 8 caracteres**:
   * quien tenga una cuenta más antigua con una clave de 6 no podría ni intentarlo.
   * Al crear sí, que es cuando se decide.
   */
  const puedeEntrar = correoParece && clave.length > 0
  const puedeCrear =
    nombre.trim().length >= 2 &&
    apellido.trim().length >= 2 &&
    usuarioValido(usuario) &&
    correoParece &&
    clave.length >= CLAVE_MINIMA &&
    terminos

  /*
   * En el paso de organización **no hay campos opcionales**, y es una decisión de
   * Daniel del 06-08-2026: esto es una solicitud que alguien del equipo tiene que
   * aprobar, y no se puede aprobar lo que no está. Un «(opcional)» aquí significa
   * «llega a la cola sin lo que hace falta para decidir».
   *
   * Las columnas siguen siendo `nullable=True` en la base de datos, y está bien:
   * un asistente no tiene organización. Lo obligatorio es el formulario, no la
   * columna. Lo que sí hay que cambiar es el schema `BecomeOrganizer`, donde
   * `organization_description` y `organization_website` son `Optional` y el
   * teléfono no aparece — anotado en el checklist.
   */
  const telefonoOk = telefono.replace(/\D/g, '').length >= 8
  // Un enlace que alguien pueda abrir, o un @ de Instagram. No se comprueba que
  // exista —eso es una petición a internet— pero sí que no sea una palabra sola.
  const webOk = orgWeb.trim().length >= 4 && !/\s/.test(orgWeb.trim())
  const puedeEnviarOrganizacion =
    orgNombre.trim().length >= 2 &&
    orgTipo !== '' &&
    rutValido(rut) &&
    telefonoOk &&
    // El mismo mínimo que el de contar un incidente, unas líneas más abajo: por
    // debajo de eso no hay nada que leer.
    orgQue.trim().length >= 20 &&
    webOk

  const titulos = {
    entrar: ['Entrar', 'Para guardar eventos, seguir a quien organiza y reseñar'],
    crear: [
      'Crear cuenta',
      quiereOrganizar ? 'Tus datos · paso 1 de 2' : 'Es gratis, y solo hace falta para lo tuyo',
    ],
    organizacion: ['Tu organización', 'Para poder publicar · paso 2 de 2'],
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

  const terminar = () => onEntrar?.(via, { comoOrganizador: quiereOrganizar, ...datos() })

  /** Con el correo: o se acaba aquí, o se sigue al paso 2. */
  const conCorreo = () => {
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
          <p className="va__ficha-lugar">{bajada}</p>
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
                <div className="ev-crear__dos">
                  {/* 50 es el largo de `first_name` y `last_name`. */}
                  <label className="ev-punto__campo">
                    <span>Nombre</span>
                    <input
                      type="text"
                      value={nombre}
                      autoComplete="given-name"
                      maxLength={50}
                      onChange={(e) => escribirNombre(e.target.value)}
                      placeholder="Daniel"
                    />
                  </label>

                  <label className="ev-punto__campo">
                    <span>Apellido</span>
                    <input
                      type="text"
                      value={apellido}
                      autoComplete="family-name"
                      maxLength={50}
                      onChange={(e) => escribirApellido(e.target.value)}
                      placeholder="Urrutia"
                    />
                  </label>
                </div>

                <label className="ev-punto__campo">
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
                    placeholder="como te van a ver"
                  />
                  <span className="ev-entrar__ayuda-campo">
                    Minúsculas, números, punto y guion. Es lo que se ve en tu perfil.
                  </span>
                </label>
              </>
            )}

            <label className="ev-punto__campo">
              <span>Correo</span>
              <input
                type="email"
                value={correo}
                autoComplete="email"
                maxLength={254}
                onChange={(e) => setCorreo(e.target.value)}
                placeholder="tu@correo.cl"
              />
            </label>

            {/* La contraseña, con el ojo dentro del campo.
                No es adorno: es lo que permite tener un mínimo de 8 sin obligar a
                escribirla dos veces. Confirmar la contraseña —lo que hacía la app
                heredada— sirve para lo mismo (que no se te cuele una errata) y
                cuesta un campo entero, y quien copia y pega en los dos no
                comprueba nada. */}
            <label className="ev-punto__campo">
              <span>Contraseña</span>
              <span className="ev-entrar__clave">
                <input
                  type={verClave ? 'text' : 'password'}
                  value={clave}
                  autoComplete={creando ? 'new-password' : 'current-password'}
                  onChange={(e) => setClave(e.target.value)}
                  placeholder={creando ? `Al menos ${CLAVE_MINIMA} caracteres` : 'Tu contraseña'}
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

                <label className="ev-crear__casilla ev-entrar__casilla">
                  <input
                    type="checkbox"
                    checked={terminos}
                    onChange={(e) => setTerminos(e.target.checked)}
                  />
                  <span>Acepto los términos y la privacidad</span>
                </label>
              </>
            )}

            {error && (
              <p className="ev-resenas__aviso" role="alert">
                <i className="bi bi-exclamation-triangle" aria-hidden="true" />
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
              disabled={enviando || (creando ? !puedeCrear : !puedeEntrar)}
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
                onClick={() => onPaso('acceso')}
              >
                ¿No puedes entrar?
              </button>
            )}

            <p className="ev-entrar__cambiar">
              {creando ? '¿Ya tienes cuenta?' : '¿No tienes cuenta?'}{' '}
              <button
                type="button"
                className="ev-entrar__enlace"
                onClick={() => onPaso(creando ? 'entrar' : 'crear')}
              >
                {creando ? 'Entrar' : 'Crear una'}
              </button>
            </p>
          </>
        )}

        {/* ------------------------------------------------- organización */}

        {enOrganizacion && (
          <>
            {/* El texto va dentro de un `<span>`, y no es adorno: este bloque es
                `display: flex`, así que **cada elemento inline se vuelve una columna
                propia**. Sin el span, el `<strong>` partía el párrafo en tres
                columnas más la del icono —cuatro tiras de texto de dos palabras de
                ancho, sin envolverse—. Es el mismo remedio que ya usa
                `.ev-soporte__enviado`. */}
            <p className="ev-resenas__aviso">
              <i className="bi bi-hourglass-split" aria-hidden="true" />
              <span>
                Tu cuenta queda funcionando desde ya. <strong>Publicar espera</strong>{' '}
                a que alguien del equipo revise esto: es lo que evita que cualquiera
                anuncie un evento en nombre de otro.
              </span>
            </p>

            {/* Los `maxLength` son los de las columnas, no números elegidos: 100 en
                `organization_name`, 15 en `phone`, 200 en `organization_website`.
                Cortar aquí es preferible a que el servidor rechace un formulario
                entero por tres letras de más. */}
            <label className="ev-punto__campo">
              <span>Nombre de la organización</span>
              <input
                type="text"
                value={orgNombre}
                autoComplete="organization"
                maxLength={100}
                onChange={(e) => setOrgNombre(e.target.value)}
                placeholder="Como quieres que aparezca en tus eventos"
              />
            </label>

            <label className="ev-punto__campo">
              <span>Tipo</span>
              <select value={orgTipo} onChange={(e) => setOrgTipo(e.target.value)}>
                <option value="">Elige uno…</option>
                {TIPOS_DE_ORGANIZACION.map((t) => (
                  <option key={t.clave} value={t.clave}>
                    {t.titulo}
                  </option>
                ))}
              </select>
            </label>

            {/* El RUT y el teléfono, juntos porque los dos son «cómo dar contigo»
                y ninguno de los dos necesita el ancho entero. */}
            <div className="ev-crear__dos">
              <label className="ev-punto__campo">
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
                  placeholder="12.345.678-9"
                />
                {rut !== '' && !rutValido(rut) && (
                  <span className="ev-entrar__ayuda-campo ev-entrar__ayuda-campo--mal">
                    Ese RUT no cuadra. Revisa el último dígito.
                  </span>
                )}
              </label>

              <label className="ev-punto__campo">
                <span>Teléfono</span>
                <input
                  type="tel"
                  value={telefono}
                  autoComplete="tel"
                  /* 15 es el largo de `User.phone`, y da la casualidad de que
                     «+56 9 1234 5678» mide exactamente 15. No sobra ni uno. */
                  maxLength={15}
                  onChange={(e) => setTelefono(e.target.value)}
                  placeholder="+56 9 1234 5678"
                />
              </label>
            </div>

            <label className="ev-punto__campo">
              <span>Qué organizan</span>
              <textarea
                rows={3}
                value={orgQue}
                onChange={(e) => setOrgQue(e.target.value)}
                placeholder="Dos líneas bastan. Esto es lo que lee quien decide si va a tu evento."
              />
            </label>

            {/* `type="text"` y no `url`: la etiqueta dice «o Instagram», y un
                `type="url"` rechaza «@tucuenta» con un mensaje del navegador que no
                explica nada. Se acepta lo uno o lo otro y se dice cuál abajo. */}
            <label className="ev-punto__campo">
              <span>Web o Instagram</span>
              <input
                type="text"
                value={orgWeb}
                autoComplete="url"
                maxLength={200}
                onChange={(e) => setOrgWeb(e.target.value)}
                placeholder="https://… o @tucuenta"
              />
              <span className="ev-entrar__ayuda-campo">
                Algo que el equipo pueda abrir para comprobar quién eres.
              </span>
            </label>

            {error && (
              <p className="ev-resenas__aviso" role="alert">
                <i className="bi bi-exclamation-triangle" aria-hidden="true" />
                <span>{error}</span>
              </p>
            )}

            <Button
              variant="accent"
              icon="send"
              block
              loading={enviando}
              disabled={enviando || !puedeEnviarOrganizacion}
              onClick={terminar}
            >
              Enviar a revisión
            </Button>

            {/* Por qué el botón está apagado. Con seis campos obligatorios y sin
                esto, quien deja uno a medias solo ve un botón que no responde. */}
            {!puedeEnviarOrganizacion && (
              <p className="ev-entrar__nota">
                Aquí no hay campos opcionales: el equipo necesita todo esto para
                poder aprobarte.
              </p>
            )}

            {/* Volver es un enlace abajo y no una flecha en la cabecera, como en los
                otros tres pasos de esta misma pantalla. Lo escrito no se pierde: la
                capa es una sola y el componente no se desmonta al cambiar de paso. */}
            <button
              type="button"
              className="ev-entrar__enlace"
              onClick={() => onPaso('crear')}
            >
              Volver a tus datos
            </button>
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

            <label className="ev-punto__campo">
              <span>Un correo donde podamos contestarte</span>
              <input
                type="email"
                value={correoDeContacto}
                autoComplete="email"
                onChange={(e) => setCorreoDeContacto(e.target.value)}
                placeholder="cualquiera al que tengas acceso"
              />
            </label>

            <label className="ev-punto__campo">
              <span>Qué pasa</span>
              <textarea
                rows={4}
                value={queTePasa}
                onChange={(e) => setQueTePasa(e.target.value)}
                placeholder="Con qué correo o red social creaste la cuenta, si lo recuerdas, y qué ocurre al intentar entrar."
              />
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
              onClick={() => onPaso('entrar')}
            >
              Volver a entrar
            </button>
          </>
        )}

        {/* Dónde acaba el prototipo, dicho aparte y no escondido. */}
        <p className="ev-eval__limite">
          En el prototipo no hay backend ni se negocia nada con Google, Facebook ni
          X: cualquiera de estos botones te deja dentro. Los campos, los pasos y las
          validaciones son los de verdad —el RUT se comprueba con su dígito, igual
          que en el servidor—, pero <strong>nadie puede decir si tu nombre de
          usuario está libre</strong> ni mandar un correo, y la solicitud de
          organizador no llega a ninguna cola: la del equipo vive en la otra
          entrada, <code>admin.html</code>.
        </p>
      </div>
    </>
  )
}

export default Entrar
