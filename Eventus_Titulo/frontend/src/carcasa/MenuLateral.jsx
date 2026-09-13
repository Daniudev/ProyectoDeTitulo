import Badge from '../ui/Badge'
import Button from '../ui/Button'
import { Logo } from '../marca'

/**
 * El menú lateral del prototipo.
 *
 * ------------------------------------------------------------------------
 * De dónde sale y por qué no estaba portado antes
 * ------------------------------------------------------------------------
 * Vivía **dentro de `prototipo/VistaApp.jsx`**, que es la carcasa de la app del
 * prototipo, no en `ui/` ni en `eventos/`. Por eso las primeras rondas del port
 * dejaron el menú viejo con botones nuevos: se estaban trayendo los ladrillos y
 * las pantallas, no la carcasa.
 *
 * Aquí está extraído como componente propio, con sus clases `va__` y sus
 * tamaños intactos —viven en `carcasa/carcasa.css`, que es el `vista-app.css`
 * del prototipo verbatim—.
 *
 * ------------------------------------------------------------------------
 * Los tres estados de la cuenta, que ya estaban pensados
 * ------------------------------------------------------------------------
 * El menú del prototipo distingue **tres** situaciones y las pone en el mismo
 * sitio, al final: la invitación a organizar, el acuse de que la solicitud está
 * en marcha, y las funciones de organizador. Su comentario original lo explica:
 * «así la parte de organizar nace donde va a vivir, y no aparece un día en un
 * rincón distinto del que la anunciaba».
 *
 * Y son **exactamente** los tres estados que implementa nuestro guard de
 * acreditación, decidido sin haber visto este archivo:
 *
 *     ninguno       no es organizador          → la invitación
 *     enRevision    is_organizer sin acreditar → «Solicitud en revisión»
 *     esOrganizador acreditado                 → las funciones
 *
 * `enRevision` es literalmente nuestro usuario `pendiente`. Que las dos líneas
 * de trabajo llegaran a la misma división por separado es la mejor señal de que
 * la división es la correcta.
 *
 * ------------------------------------------------------------------------
 * Lo que NO se porta
 * ------------------------------------------------------------------------
 * El bloque «Prototipo · ver el menú como», con sus cuatro botones para
 * simular estados de sesión. Su propio comentario dice que existe porque «la
 * aprobación la da un administrador y aquí no hay backend que la dé», y que «se
 * cae solo el día que exista el registro de verdad».
 *
 * Ese día es hoy: la acreditación existe, la concede un administrador desde
 * `POST /api/users/{id}/acreditar`, y para ver los cuatro estados están los
 * cuatro usuarios que siembra el generador. El andamio ya no hace falta.
 *
 * Tampoco se porta «Notificaciones»: no hay ninguna tabla ni endpoint de
 * notificaciones en el backend, así que la fila solo sabría enseñar un cero. Es
 * el mismo criterio que el menú aplica consigo mismo al quitar «Soporte» cuando
 * no hay sesión — una fila que solo sabe decir «no» no se pone.
 */
const MenuLateral = ({
  abierto,
  onCerrar,
  // La persona, tal como la devuelve `/api/users/me`.
  usuario,
  registrado = false,
  // `is_organizer && documents_verified`. Los dos, no solo el primero.
  esOrganizador = false,
  // `is_organizer && !documents_verified`.
  enRevision = false,
  esAdmin = false,
  onPerfil,
  onListaDeEventos,
  onGuardados,
  onSoporte,
  onPanel,
  onDondePublicar,
  onPerfilOrganizador,
  onPlanes,
  onCrearEvento,
  onMisEventos,
  onPromocionar,
  onEntrar,
  onRegistrarse,
  onSalir,
  onQuieroOrganizar,
}) => {
  /*
   * El distintivo del nombre. Tres estados, tres respuestas, y `null` cuando no
   * hay nada que decir — no un distintivo gris que diga «Asistente», porque eso
   * no es una condición que nadie haya ganado.
   */
  // El motivo del rechazo, si la solicitud fue rechazada. Es lo que convierte
  // la tarjeta de abajo en el aviso: ver su nota.
  const rechazo = usuario?.acreditacion_motivo_rechazo

  const distintivo = esOrganizador
    ? { texto: 'Organizador', variante: 'brand', icono: 'patch-check-fill' }
    : enRevision
      ? rechazo
        ? { texto: 'No aprobada', variante: 'danger', icono: 'x-octagon-fill' }
        : { texto: 'En revisión', variante: 'warning', icono: 'hourglass-split' }
      : null

  const nombre =
    usuario?.full_name ||
    `${usuario?.first_name ?? ''} ${usuario?.last_name ?? ''}`.trim() ||
    usuario?.username ||
    ''

  const iniciales =
    nombre
      .split(' ')
      .filter((p) => p.length > 2)
      .slice(0, 2)
      .map((p) => p[0])
      .join('')
      .toUpperCase() || (nombre.slice(0, 1) || '?').toUpperCase()

  const opciones = registrado
    ? [
        ['person', 'Perfil', onPerfil],
        // «Lista de eventos» va aquí, entre el perfil y los guardados, en el
        // mismo sitio que en el prototipo. Es lo que abre la hoja inferior: el
        // índice de lo que hay en el mapa, no una pantalla aparte.
        ['list-ul', 'Lista de eventos', onListaDeEventos],
        ['bookmark', 'Eventos guardados', onGuardados],
        ['headset', 'Soporte', onSoporte],
      ]
    : [
        // Sin «Soporte»: reportar pide cuenta, así que aquí la fila solo sabría
        // decir «no». Es la regla del propio menú y se conserva.
        ['box-arrow-in-right', 'Iniciar sesión', onEntrar],
        ['person-plus', 'Registrarse', onRegistrarse],
      ]

  // Lo de organizar va en su propio grupo y no mezclado con lo de arriba: son
  // dos oficios distintos con la misma cuenta.
  const opcionesOrganizador = [
    /*
     * El panel va **primero**, y eso cambió al portarlo.
     *
     * Es el escritorio: lo que se abre para ver cómo va lo tuyo antes de decidir
     * qué hacer. Ponerlo debajo de «Crear evento» daría por hecho que quien entra
     * ya sabe qué quiere hacer, y la mitad de las veces viene justamente a
     * averiguarlo.
     */
    ['speedometer2', 'Panel', onPanel],
    /*
     * El perfil público, pegado al panel y no al final.
     *
     * Estaba escondido dentro del panel, en una tarjeta del escaparate, y desde
     * ahí no se descubre: hay que entrar a otra cosa para encontrarlo. Y es la
     * pantalla que contesta «¿cómo me ven?», que va junto a «¿cómo me va?» —
     * las dos son de mirar, y las tres de abajo son de hacer.
     */
    ['person-badge', 'Perfil de organizador', onPerfilOrganizador],
    /*
     * «Dónde publicar» va **antes** de «Crear evento», que es el orden en que se
     * decide: primero se mira dónde conviene y después se rellena el formulario.
     * Al revés obligaría a elegir un lugar antes de tener con qué compararlo, y
     * es justo la decisión que el recomendador viene a ayudar a tomar.
     */
    ['geo-alt', 'Dónde publicar', onDondePublicar],
    ['plus-circle', 'Crear evento', onCrearEvento],
    ['calendar-check', 'Mis eventos', onMisEventos],
    /*
     * «Promocionar» va aquí, dentro del grupo de organización y **después** de
     * «Mis eventos», que es el orden en que ocurren las cosas: primero se
     * publica, después se decide si se paga por que se vea más. Al revés
     * ofrecería comprar visibilidad para algo que todavía no existe.
     *
     * En el prototipo se llegaba a esto desde el panel del organizador, en su
     * sección «Crecer». Ese panel no está portado —es una pantalla de 374
     * líneas con métricas que aún no tenemos— así que la puerta es el menú, que
     * es de donde sale todo lo demás de organizar.
     */
    ['megaphone', 'Promocionar', onPromocionar],
    /*
     * «Planes» va el último del grupo y detrás de «Promocionar», que es el orden
     * en que se pregunta: primero se quiere hacer algo con un evento concreto y
     * solo entonces se mira cuánto cuesta. Al revés se lee como una tarifa antes
     * de saber para qué.
     */
    ['tags', 'Planes', onPlanes],
  ]

  return (
    <>
      <div
        className={`va__velo${abierto ? ' va__velo--visible' : ''}`}
        onClick={onCerrar}
        aria-hidden="true"
      />
      <nav
        className={`va__menu${abierto ? ' va__menu--abierto' : ''}`}
        aria-label="Menú principal"
        aria-hidden={!abierto}
      >
        <div className="va__menu-cabecera">
          {/*
            `completo` y no `horizontal`, y esto lo tuve mal.

            Me pareció que `completo` no existía —porque `ENCAJE` en `trazos.js`
            solo tiene `horizontal` y `apilado`— y lo «corregí». Pero son dos
            espacios de nombres distintos: `ENCAJE` es la métrica del encaje, y
            la variante es el **nombre de la clase CSS**. Y `marca.css` solo
            conoce `--completo`, `--apilado`, `--texto` y `--sobre`.

            Con `--horizontal` la clase no existe, así que el `display:
            inline-flex` no se aplica y el isotipo y la palabra se apilan en dos
            líneas. Es exactamente lo que Daniel vio.
          */}
          <Logo variante="completo" size={26} titulo="Eventus" />
          <button
            type="button"
            className="va__menu-cerrar"
            onClick={onCerrar}
            aria-label="Cerrar el menú"
          >
            <i className="bi bi-x-lg" aria-hidden="true" />
          </button>
        </div>

        {registrado && (
          <div className="va__menu-usuario">
            <span className="va__menu-avatar" aria-hidden="true">
              {iniciales}
            </span>
            <span className="va__menu-usuario-cuerpo">
              <span className="va__menu-usuario-nombre">
                <strong>{nombre}</strong>
                {distintivo && (
                  <Badge variant={distintivo.variante} icon={distintivo.icono}>
                    {distintivo.texto}
                  </Badge>
                )}
              </span>
              {/* Con `title` porque un correo largo se corta con puntos
                  suspensivos, y quien quiera comprobar en qué cuenta está tiene
                  que poder leerlo entero. */}
              <small title={usuario?.email}>{usuario?.email}</small>
            </span>
          </div>
        )}

        <div className="va__menu-cuerpo">
          {opciones.map(([icono, texto, accion]) => (
            <button
              type="button"
              className="va__menu-item"
              key={texto}
              tabIndex={abierto ? 0 : -1}
              onClick={accion}
            >
              <i className={`bi bi-${icono}`} aria-hidden="true" />
              {texto}
            </button>
          ))}

          {esAdmin && (
            <>
              <p className="va__menu-titulo">Administración</p>
              {/*
                Un enlace y no un botón, porque **lleva a otra página**: el panel del
                equipo es una entrada de Vite aparte (`admin.html`), que es lo que hace
                que su código no viaje en la aplicación de todos los visitantes. Ver la
                cabecera de `admin/Admin.jsx`.

                Marcarlo como enlace no es una formalidad: un `<button>` que navega le
                niega a quien lo usa todo lo que un enlace trae de serie —abrir en otra
                pestaña, copiar la dirección, el menú del botón derecho— y le miente al
                lector de pantalla sobre lo que va a pasar al pulsarlo.

                Y va en pestaña nueva: revisar una cola es otra tarea, y sacar a alguien
                del mapa —perdiendo dónde estaba mirando— para volver después es peor
                que abrir al lado. `noopener` porque la página de destino no tiene
                ninguna razón para poder tocar esta.
              */}
              <a
                className="va__menu-item"
                href="/admin.html"
                target="_blank"
                rel="noopener noreferrer"
                tabIndex={abierto ? 0 : -1}
              >
                <i className="bi bi-shield-check" aria-hidden="true" />
                Panel del equipo
                <i className="bi bi-box-arrow-up-right va__menu-item-fuera" aria-hidden="true" />
              </a>
            </>
          )}

          {/*
            Los tres estados de la cuenta ocupan **el mismo sitio**, al final del
            menú: primero la invitación, después el acuse de que la solicitud está
            en marcha, y al final las funciones. Es el comentario original del
            prototipo y la razón por la que se respeta el orden.
          */}
          {esOrganizador && (
            <>
              <p className="va__menu-titulo">Organización</p>
              {opcionesOrganizador.map(([icono, texto, accion]) => (
                <button
                  type="button"
                  className="va__menu-item"
                  key={texto}
                  tabIndex={abierto ? 0 : -1}
                  onClick={accion}
                >
                  <i className={`bi bi-${icono}`} aria-hidden="true" />
                  {texto}
                </button>
              ))}
            </>
          )}

          {enRevision && (
            <>
              <p className="va__menu-titulo">Organización</p>
              {/* Se dice el estado en vez de enseñar «Crear evento» apagado: es
                  el mismo criterio que en la ficha sin cuenta, donde tampoco se
                  ponen botones que se ven y no responden. Lo único que quiere
                  saber quien espera es que su solicitud no se perdió. */}
              {/*
                Esta tarjeta es **el canal**, y por eso tiene dos caras.

                Rechazar una solicitud no existía en el servidor, y el argumento
                para no construirlo era que avisar necesitaría correo y una
                bandeja de notificaciones dentro de la app. La salida es de Daniel
                (11 sep 2026): quien espera ya mira aquí, así que aquí es donde
                tiene que enterarse de que no fue aprobada. Un buzón para un solo
                mensaje no necesita ser un buzón.

                El motivo se enseña entero y sin recortar: es lo que hay que
                corregir para volver a intentarlo, y resumirlo obliga a adivinar.
              */}
              {rechazo ? (
                <div className="va__menu-aviso va__menu-aviso--mal">
                  <p className="va__menu-aviso-titulo">
                    <i className="bi bi-x-octagon-fill" aria-hidden="true" />
                    Tu solicitud no fue aprobada
                  </p>
                  <p className="va__menu-aviso-texto">{rechazo}</p>
                  {onQuieroOrganizar && (
                    <button
                      type="button"
                      className="va__menu-aviso-accion"
                      tabIndex={abierto ? 0 : -1}
                      onClick={onQuieroOrganizar}
                    >
                      Corregir y volver a enviarla
                    </button>
                  )}
                </div>
              ) : (
                <div className="va__menu-aviso">
                  <p className="va__menu-aviso-titulo">
                    <i className="bi bi-hourglass-split" aria-hidden="true" />
                    Solicitud en revisión
                  </p>
                  {/* El plazo, y no «te avisamos» a secas. Quien espera sin saber
                      cuánto no sabe si tiene que preocuparse; con una cifra sí.
                      Son los mismos 2 a 5 días hábiles que el panel del equipo
                      usa para marcar una solicitud fuera de plazo. */}
                  <p className="va__menu-aviso-texto">
                    Te respondemos entre <strong>2 y 5 días hábiles</strong>. Te avisamos
                    aquí en cuanto esté aprobada y puedas publicar.
                  </p>
                </div>
              )}
            </>
          )}

          {registrado && !esOrganizador && !enRevision && (
            /* Al pie y como tarjeta, no como una fila más: entre seis opciones
               iguales nadie la vería, y es la puerta al lado del negocio. */
            <div className="va__menu-aviso va__menu-aviso--invita">
              <p className="va__menu-aviso-titulo">¿Organizas eventos?</p>
              <p className="va__menu-aviso-texto">
                Publícalos en el mapa y llega a quien está cerca.
              </p>
              <Button
                variant="outline"
                size="sm"
                icon="stars"
                onClick={onQuieroOrganizar}
                tabIndex={abierto ? 0 : -1}
              >
                Quiero saber más
              </Button>
            </div>
          )}

          {registrado && (
            <button
              type="button"
              className="va__menu-item va__menu-item--salir"
              tabIndex={abierto ? 0 : -1}
              onClick={onSalir}
            >
              <i className="bi bi-box-arrow-right" aria-hidden="true" />
              Salir
            </button>
          )}
        </div>
      </nav>
    </>
  )
}

export default MenuLateral
