import { useCallback, useEffect, useMemo, useState } from 'react'

import { Badge, Button, ThemeToggle, useTheme } from '../ui'
import { Logo, Cargando } from '../marca'
import { useAuth } from '../context/AuthContext'
import { cuando, haceCuanto } from '../eventos/formato'
import { conOrigen, enUtc } from '../mapa/adaptador'
import { diasEsperando, estadoDe, ordenarBandeja, PRIORIDADES, tipoDe } from '../soporte/soporte'
import * as api from './api'
import './admin.css'

/**
 * El panel del equipo: pulso, revisión de eventos, solicitudes y soporte.
 *
 * Portado de `admin/Admin.jsx` del prototipo (544 líneas) y **cableado contra la API
 * de verdad**. Lo que allí eran tres arrays sembrados aquí son cuatro colas reales;
 * el detalle de qué ruta alimenta cada una está en `api.js`.
 *
 * ------------------------------------------------------------------------
 * **Aquí no hay mapa, y es la única excepción del proyecto**
 * ------------------------------------------------------------------------
 * La regla más innegociable de Eventus es que el mapa **es** la aplicación. Esto no
 * la rompe: queda fuera de su alcance. Esa regla habla del producto —la herramienta
 * con la que alguien busca qué hacer el sábado— y esto es la herramienta con la que
 * se mantiene ese producto. Otra audiencia (el equipo), otra pregunta («¿qué está
 * pasando?» y no «¿qué hago?») y otro sitio (un escritorio, no un teléfono en la
 * calle).
 *
 * Y no es una promesa: **este paquete no importa el mapa.** `admin.html` es una
 * entrada de Vite aparte, así que aquí no entra ni MapLibre ni una tesela. Los tres
 * módulos que sí se importan del resto de la app —`eventos/formato`, `soporte/soporte`
 * y `mapa/adaptador`— se comprobaron uno por uno: los dos primeros no importan nada y
 * el tercero solo `config`. Si algún día alguien mete el mapa aquí, tendrá que añadir
 * la dependencia a mano y se verá en el diff.
 *
 * ------------------------------------------------------------------------
 * Sobre la «seguridad» de tener el panel en otra dirección
 * ------------------------------------------------------------------------
 * **No lo protege.** Una ruta que no se anuncia sigue siendo pública: basta que
 * alguien la comparta o que un enlace la filtre por el `Referer`. Lo que protege es
 * el login y `is_admin` comprobado **en el servidor** en cada petición — que es lo
 * que hacen `require_admin` en las rutas de eventos y usuarios, y la comprobación
 * explícita de `current_user.is_admin` en las de soporte.
 *
 * La comprobación de esta pantalla es una cortesía para no enseñar una interfaz que
 * no va a funcionar. **No es la cerradura**, y por eso el panel se prueba también con
 * una cuenta normal: tiene que dar 403 en cada llamada aunque alguien fuerce la vista.
 *
 * Lo que sí aporta la entrada aparte es lo otro: el paquete del panel no viaja en la
 * aplicación de todos los visitantes, la puerta no estorba a quien usa Eventus, y el
 * `noindex` de su HTML lo mantiene fuera de los buscadores. Eso es higiene, no
 * cerradura, y conviene decirlo con esas palabras.
 *
 * ------------------------------------------------------------------------
 * Las cuatro colas no son inventadas
 * ------------------------------------------------------------------------
 * Cada una viene de una decisión ya tomada en otra pantalla:
 *
 *  - **Eventos en revisión** ← la regla de que un evento no se publica por estar
 *    creado. Alguien tiene que mirar el permiso del recinto; aquí trabaja.
 *  - **Solicitudes de organizador** ← la acreditación de la cuenta, que es la **otra**
 *    validación legal y se pregunta una sola vez.
 *  - **Soporte** ← el modelo y las rutas de tickets, con su reapertura.
 *  - **Pulso** ← lo que se puede contar hoy, y solo eso.
 */

const SECCIONES = [
  { clave: 'pulso', titulo: 'Pulso', icono: 'activity' },
  { clave: 'eventos', titulo: 'Eventos', icono: 'calendar-check' },
  { clave: 'solicitudes', titulo: 'Solicitudes', icono: 'person-plus' },
  { clave: 'soporte', titulo: 'Soporte', icono: 'life-preserver' },
  { clave: 'pagos', titulo: 'Pagos', icono: 'credit-card' },
]

/**
 * Lo que se dice cuando la cuenta existe pero no manda aquí.
 *
 * Va como un fallo más del formulario y **no como una pantalla aparte**. Una
 * pantalla intermedia de «no tienes permiso» obliga a leerla, entenderla y buscar el
 * camino de vuelta, cuando lo único que hay que hacer es probar con otra cuenta — que
 * es justo lo que el formulario ya está ofreciendo.
 *
 * No dice *qué* cuenta es ni si existe: al que se equivocó de cuenta no le aporta, y
 * al que está probando cuentas ajenas le confirmaría cuál es válida.
 */
const SIN_PERMISO = 'Estas credenciales no tienen permiso de administración.'

/** El plazo prometido al organizador. Si se pasa, la pantalla lo dice. */
const PLAZO_MAXIMO = 5
const PLAZO_MINIMO = 2

/* ------------------------------------------------------------------ entrada */

/**
 * «¿No puedes entrar?», debajo del formulario.
 *
 * Ocupa el sitio donde el prototipo tenía una advertencia de seguridad. Esa
 * advertencia era cierta pero estaba mal dirigida: «no hay segundo factor» y «estar
 * en otra dirección no protege» son cosas que le importan al equipo y a la defensa, y
 * quien está intentando entrar no puede hacer nada con ellas. El razonamiento sigue
 * completo en la cabecera de este archivo, que es donde se va a buscar.
 *
 * Lo que sí puede hacer quien no consigue entrar es avisar, y para eso está la única
 * ruta de soporte que no pide cuenta. Es además la salida que el proyecto eligió en
 * lugar del correo de recuperación: no hay servidor de correo, y decir «si existe una
 * cuenta, el mensaje ya va en camino» sería la mentira que deja a alguien esperando
 * algo que no llega. Esto llega a una persona.
 */
const NoPuedoEntrar = () => {
  const [abierto, setAbierto] = useState(false)
  const [contacto, setContacto] = useState('')
  const [descripcion, setDescripcion] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [enviado, setEnviado] = useState(false)
  const [error, setError] = useState(null)

  const limpia = descripcion.trim()
  const puede = contacto.includes('@') && limpia.length >= 20 && !enviando

  if (enviado) {
    return (
      <p className="ad-entrada__hecho" role="status">
        <i className="bi bi-check2-circle" aria-hidden="true" /> Recibido. Te
        contestamos a <strong>{contacto}</strong>.
        {/*
          Y no se dice si ese correo tiene cuenta o no, ni aquí ni en el servidor. La
          respuesta es la misma siempre a propósito: contestar «ese correo no está
          registrado» convertiría esta pantalla en un comprobador de direcciones, que
          es enumerar cuentas por la puerta de atrás.
        */}
      </p>
    )
  }

  if (!abierto) {
    return (
      <p className="ad-entrada__pie">
        ¿No puedes entrar?{' '}
        <button type="button" className="ad-entrada__enlace" onClick={() => setAbierto(true)}>
          Escríbenos
        </button>{' '}
        y te contestamos al correo.
      </p>
    )
  }

  return (
    <div className="ad-entrada__pie">
      <label className="ad-campo">
        <span>Tu correo</span>
        <input
          type="email"
          value={contacto}
          autoFocus
          onChange={(e) => setContacto(e.target.value)}
        />
        <span className="ad-campo__pie">Es donde te contestamos, así que revísalo.</span>
      </label>

      <label className="ad-campo">
        <span>Qué pasa</span>
        <textarea
          rows={3}
          value={descripcion}
          maxLength={2000}
          onChange={(e) => setDescripcion(e.target.value)}
        />
        <span className="ad-campo__pie">
          {limpia.length < 20
            ? `Cuéntanos con algo de detalle: faltan ${20 - limpia.length} caracteres.`
            : 'Cuanto más concreto, antes se resuelve.'}
        </span>
      </label>

      {error && (
        <p className="ad-fila__doc ad-fila__doc--falta">
          <i className="bi bi-exclamation-triangle" aria-hidden="true" />
          {error}
        </p>
      )}

      <div className="ad-fila__acciones">
        <Button variant="ghost" size="sm" type="button" onClick={() => setAbierto(false)}>
          Cancelar
        </Button>
        <Button
          variant="primary"
          size="sm"
          icon="send"
          disabled={!puede}
          type="button"
          onClick={async () => {
            setEnviando(true)
            setError(null)
            try {
              await api.abrirTicketDeAcceso(contacto, limpia)
              setEnviado(true)
            } catch (e) {
              setError(e.message)
            } finally {
              setEnviando(false)
            }
          }}
        >
          {enviando ? 'Enviando…' : 'Enviar'}
        </Button>
      </div>
    </div>
  )
}

/**
 * El acceso del equipo, **con el login de verdad**.
 *
 * El prototipo tenía aquí un formulario que no validaba nada, y lo decía en su propio
 * texto: «un login de mentira que parece de verdad es lo más fácil de confundir con
 * seguridad». Ese andamio existía porque no había backend. Ahora lo hay, así que esta
 * pantalla llama a `POST /api/users/login` igual que la de la aplicación y comparte el
 * mismo `AuthContext` — y por tanto el mismo token en `localStorage`: si ya entraste
 * en Eventus con la cuenta de administración, el panel te reconoce sin volver a pedir
 * nada.
 */
const Entrada = ({ onEntrar, error, entrando }) => {
  const [correo, setCorreo] = useState('')
  const [clave, setClave] = useState('')
  const puede = correo.includes('@') && clave.length >= 4 && !entrando

  return (
    <div className="ad-entrada">
      {/*
        La caja es un `div` y el formulario va dentro, no al revés.

        Es por «¿no puedes entrar?»: sus campos tienen que quedar **fuera** del
        formulario del login. Dentro, pulsar Enter mientras se escribe el correo de
        contacto enviaría el login —con la contraseña vacía— en vez de hacer lo que
        la persona esperaba. Y anidar un formulario dentro de otro no es una salida:
        el HTML no lo permite y el navegador se queda con el de fuera.
      */}
      <div className="ad-entrada__caja">
        {/* Logo, título y mensaje van juntos y centrados. Separados —el logo por su
            cuenta y el texto alineado a la izquierda— la cabecera se lee como dos
            bloques que no se saben si van juntos. */}
        <div className="ad-entrada__encabezado">
          <Logo variante="apilado" size={44} />
          <h1 className="ad-entrada__titulo">Panel del equipo</h1>
          <p className="ad-entrada__ayuda">
            Acceso de la organización. Hace falta una cuenta con permiso de
            administración.
          </p>
        </div>

        <form
          className="ad-entrada__form"
          onSubmit={(e) => {
            e.preventDefault()
            if (puede) onEntrar(correo, clave)
          }}
        >
          <label className="ad-campo">
            <span>Correo</span>
            <input
              type="email"
              value={correo}
              onChange={(e) => setCorreo(e.target.value)}
              autoComplete="username"
            />
            {/*
              El ejemplo va **debajo del campo y no dentro**.
              Un `placeholder` desaparece en cuanto se escribe la primera letra, o sea
              justo cuando uno querría comprobar si lo está escribiendo bien; y
              mientras está, se confunde con un campo ya rellenado. Aquí se queda.
            */}
            <span className="ad-campo__pie">Por ejemplo, nombre@eventus.cl</span>
          </label>

          <label className="ad-campo">
            <span>Contraseña</span>
            <input
              type="password"
              value={clave}
              onChange={(e) => setClave(e.target.value)}
              autoComplete="current-password"
            />
          </label>

          <Button variant="primary" icon="box-arrow-in-right" block disabled={!puede} type="submit">
            {entrando ? 'Entrando…' : 'Entrar'}
          </Button>

          {/*
            El fallo va **debajo del botón** y no encima: es donde se mira después de
            pulsar. Puesto arriba, el botón lo empuja fuera del recorrido de la vista
            justo cuando aparece.

            Y es un `role="alert"`, para que un lector de pantalla lo anuncie al
            aparecer. Sin eso, quien no ve la pantalla pulsa Entrar y no pasa nada
            perceptible.
          */}
          {error && (
            <p className="ad-entrada__error" role="alert">
              <i className="bi bi-exclamation-circle" aria-hidden="true" /> {error}
            </p>
          )}
        </form>

        <NoPuedoEntrar />
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------- pulso */

const Pulso = ({ pulso }) => (
  <>
    <p className="ad-seccion__intro">
      Lo que se puede contar hoy, y de dónde sale cada cifra.{' '}
      <strong>No hay usuarios activos, ni sesiones, ni tiempos de respuesta</strong>:
      eso necesita telemetría y Eventus no la registra. En un panel que existe para
      saber qué pasa, una cifra inventada es peor que en cualquier otro sitio.
    </p>

    <div className="ad-pulso">
      {pulso.map((p) => {
        // `null` es «no lo contamos», que no es lo mismo que cero. La caja lo
        // distingue, y el aviso solo se enciende con una cifra de verdad.
        const noContado = p.valor === null || p.valor === undefined
        const enciende = p.aviso && !noContado && p.valor > 0
        return (
          <div
            className={`ad-pulso__caja${enciende ? ' ad-pulso__caja--aviso' : ''}`}
            key={p.clave}
            /* La procedencia técnica, para quien programa y solo si la busca.
               Ver la nota de `cargarPulso`: lo que se lee en la caja es `de`. */
            title={p.fuente}
          >
            <strong>{noContado ? '—' : p.valor.toLocaleString('es-CL')}</strong>
            <span className="ad-pulso__titulo">{p.titulo}</span>
            {/* La procedencia pegada a la cifra. Aquí importa más que en ningún
                otro sitio: sin ella nadie puede auditar el número el día que algo
                vaya mal. */}
            <span className="ad-pulso__de">{noContado ? `sin contar — ${p.de}` : p.de}</span>
          </div>
        )
      })}
    </div>
  </>
)

/* ------------------------------------------------------- eventos en revisión */

/**
 * El motivo del rechazo, **escrito aquí y no en un `window.prompt`**.
 *
 * El prompt del navegador fue lo que se puso el 24 de agosto para no bloquear el
 * ciclo, y quedó anotado como deuda el mismo día. Es feo, pero sobre todo es malo
 * para lo que tiene que hacer: no se puede leer el evento mientras se escribe, no
 * admite más de una línea cómoda, no se puede corregir después de abrirlo y en un
 * móvil tapa la pantalla entera.
 *
 * Y el motivo importa más que la mayoría de los textos de la aplicación: es lo único
 * que le dice al organizador qué corregir. Lo que se corrige a ciegas se vuelve a
 * entregar igual, y entonces la cola recibe dos veces el mismo evento.
 */
const MotivoDeRechazo = ({
  onCancelar,
  onConfirmar,
  ocupado,
  // Los tres son para reusarlo en las solicitudes de organizador, que piden lo
  // mismo con otro mínimo y otras palabras. Los valores por defecto son los del
  // rechazo de un evento, que es de donde salió.
  etiqueta = 'Motivo del rechazo',
  ayuda = 'Qué falta o qué no corresponde, para que se pueda corregir y volver a entregar.',
  minimo = 10,
}) => {
  const [motivo, setMotivo] = useState('')
  const limpio = motivo.trim()
  // El mismo mínimo que pide el servicio. Un «no» de tres letras no es un motivo.
  const puede = limpio.length >= minimo && !ocupado

  return (
    <form
      className="ad-fila__motivo"
      onSubmit={(e) => {
        e.preventDefault()
        if (puede) onConfirmar(limpio)
      }}
    >
      <label className="ad-campo">
        <span>{etiqueta}</span>
        <textarea
          rows={3}
          value={motivo}
          maxLength={500}
          autoFocus
          placeholder={ayuda}
          onChange={(e) => setMotivo(e.target.value)}
        />
      </label>
      <p className="ad-fila__meta">
        Lo lee el organizador tal cual. {limpio.length}/500
        {limpio.length > 0 &&
          limpio.length < minimo &&
          ` · hacen falta al menos ${minimo} caracteres`}
      </p>
      <div className="ad-fila__acciones">
        <Button variant="ghost" size="sm" onClick={onCancelar} type="button">
          Cancelar
        </Button>
        <Button variant="danger" size="sm" icon="x-lg" disabled={!puede} type="submit">
          {ocupado ? 'Rechazando…' : 'Rechazar con este motivo'}
        </Button>
      </div>
    </form>
  )
}

const EventosEnRevision = ({ cola, onPublicar, onRechazar, ocupado }) => {
  const [rechazando, setRechazando] = useState(null)

  return (
    <>
      <p className="ad-seccion__intro">
        Cada evento espera{' '}
        <strong>
          {PLAZO_MINIMO} a {PLAZO_MAXIMO} días hábiles
        </strong>{' '}
        por una respuesta: es lo que se le prometió a quien lo publicó. Lo que se revisa
        es <strong>el permiso del lugar</strong> — que el documento corresponda a ese
        recinto y a esa fecha. El RUT del organizador ya se comprobó al acreditarlo, y
        son dos preguntas distintas.
      </p>

      {cola.length === 0 ? (
        <p className="ad-vacio">
          <i className="bi bi-check2-circle" aria-hidden="true" />
          Nada esperando. La cola está limpia.
        </p>
      ) : (
        <div className="ad-lista">
          {cola.map((ev) => {
            /*
             * Cuánto lleva esperando, medido desde que **se entregó**.
             *
             * `enviado_a_revision_at` existe desde el 25 de agosto de 2026 y es lo
             * que hace medible el plazo de 2 a 5 días hábiles que se le prometió a
             * quien lo publicó. Antes solo estaba `created_at` —cuándo se creó el
             * borrador— y con eso un evento creado hace un mes y entregado ayer
             * habría dicho «30 días en cola» y saltado el aviso de plazo vencido sin
             * que nadie hubiera tardado nada. Una alarma que salta cuando no toca
             * deja de mirarse, que es peor que no tenerla.
             *
             * El `??` es para las filas anteriores a la columna: caen a la creación,
             * que es lo que había. Después de un `--reset` no queda ninguna.
             */
            const entregado = enUtc(ev.enviado_a_revision_at ?? ev.created_at ?? ev.date)
            const dias = Math.floor((Date.now() - new Date(entregado)) / 86400000)
            const pasado = dias > PLAZO_MAXIMO
            const alBorde = !pasado && dias >= PLAZO_MAXIMO - 1
            const documentos = ev.documentos ?? []
            const enCurso = ocupado === ev.id

            return (
              <article className={`ad-fila${pasado ? ' ad-fila--pasada' : ''}`} key={ev.id}>
                <div className="ad-fila__cuerpo">
                  <p className="ad-fila__titulo">
                    {ev.name}
                    {pasado && (
                      <Badge variant="danger" icon="exclamation-triangle">
                        Fuera de plazo
                      </Badge>
                    )}
                    {alBorde && (
                      <Badge variant="warning" icon="clock">
                        Se cumple hoy
                      </Badge>
                    )}
                  </p>
                  <p className="ad-fila__meta">
                    {ev.organizer?.organization_name || ev.organizer?.username || 'sin organizador'}{' '}
                    · {cuando({ ...ev, date: enUtc(ev.date) })} · {ev.location}
                  </p>
                  <p className="ad-fila__meta">
                    Entregado {haceCuanto(entregado)} · {dias} {dias === 1 ? 'día' : 'días'} en cola
                  </p>

                  {/* El documento es lo que se viene a revisar, así que va primero y
                      **se puede abrir**. En el prototipo no había almacenamiento y la
                      línea decía que no se podía; aquí sí, y aprobar sin poder abrirlo
                      sería firmar a ciegas. */}
                  {documentos.length > 0 ? (
                    <p className="ad-fila__doc">
                      <i className="bi bi-file-earmark-check" aria-hidden="true" />
                      {documentos.map((d) => (
                        <a
                          key={d.id}
                          href={conOrigen(d.url)}
                          target="_blank"
                          rel="noreferrer"
                          className="ad-fila__doc-enlace"
                        >
                          {d.nombre_original}
                        </a>
                      ))}
                    </p>
                  ) : (
                    <p className="ad-fila__doc ad-fila__doc--falta">
                      <i className="bi bi-file-earmark-x" aria-hidden="true" />
                      Sin permiso adjunto — no debería estar en esta cola
                    </p>
                  )}

                  {rechazando === ev.id && (
                    <MotivoDeRechazo
                      ocupado={enCurso}
                      onCancelar={() => setRechazando(null)}
                      onConfirmar={(motivo) =>
                        onRechazar(ev.id, motivo).then(() => setRechazando(null))
                      }
                    />
                  )}
                </div>

                {rechazando !== ev.id && (
                  <div className="ad-fila__acciones">
                    <Button
                      variant="ghost"
                      size="sm"
                      icon="x-lg"
                      disabled={enCurso}
                      onClick={() => setRechazando(ev.id)}
                    >
                      Rechazar
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      icon="check-lg"
                      // Sin permiso no se puede publicar: es el motivo de que el
                      // documento sea obligatorio al enviar a revisión, y aquí se
                      // sostiene. El servicio lo comprueba también.
                      disabled={documentos.length === 0 || enCurso}
                      onClick={() => onPublicar(ev.id)}
                    >
                      {enCurso ? 'Publicando…' : 'Publicar'}
                    </Button>
                  </div>
                )}
              </article>
            )
          })}
        </div>
      )}
    </>
  )
}

/* -------------------------------------------------------------- solicitudes */

/**
 * Una solicitud de organizador, con sus dos salidas.
 *
 * Rechazar existe desde el 11 de septiembre de 2026. Lo que lo desbloqueó no fue
 * el backend sino una decisión de producto de Daniel: **la tarjeta que ya dice
 * «Solicitud en revisión» en el menú de esa persona es el canal por el que se
 * entera**. Sin eso hacía falta correo y una bandeja de avisos, y ninguna de las
 * dos está en el alcance; con eso, rechazar es escribir el motivo.
 */
const FilaDeSolicitud = ({ u, onAcreditar, onRechazar, ocupado }) => {
  const [rechazando, setRechazando] = useState(false)

  return (
    <article className="ad-fila">
      <div className="ad-fila__cuerpo">
        <p className="ad-fila__titulo">
          {u.organization_name || u.full_name || u.username}
          {u.organization_type && <Badge variant="neutral">{u.organization_type}</Badge>}
        </p>
        <p className="ad-fila__meta">
          {u.email} · cuenta creada {haceCuanto(enUtc(u.created_at))}
        </p>
        {u.organization_description && (
          <p className="ad-fila__texto">«{u.organization_description}»</p>
        )}
        {u.organization_website && (
          <p className="ad-fila__meta">
            <a href={u.organization_website} target="_blank" rel="noreferrer">
              {u.organization_website}
            </a>
          </p>
        )}
      </div>
      {rechazando ? (
        <MotivoDeRechazo
          ocupado={ocupado === u.id}
          etiqueta="Por qué no se aprueba"
          ayuda="Qué falta o qué no se pudo comprobar. Lo lee tal cual en su menú, y es lo que va a corregir."
          minimo={15}
          onCancelar={() => setRechazando(false)}
          onConfirmar={(motivo) => onRechazar(u.id, motivo).then(() => setRechazando(false))}
        />
      ) : (
        <div className="ad-fila__acciones">
          <Button
            variant="ghost"
            size="sm"
            icon="x-lg"
            disabled={ocupado === u.id}
            onClick={() => setRechazando(true)}
          >
            Rechazar
          </Button>
          <Button
            variant="primary"
            size="sm"
            icon="patch-check"
            disabled={ocupado === u.id}
            onClick={() => onAcreditar(u.id)}
          >
            {ocupado === u.id ? 'Acreditando…' : 'Acreditar'}
          </Button>
        </div>
      )}
    </article>
  )
}

const Solicitudes = ({ cola, onAcreditar, onRechazar, ocupado }) => (
  <>
    <p className="ad-seccion__intro">
      Cuentas que pidieron ser organizador. Ser organizador es{' '}
      <strong>un permiso encima</strong> de la cuenta de asistente, no otra cuenta:
      quien organiza también asiste y conserva su perfil. Lo que se comprueba aquí es
      que <strong>la persona o la empresa existe</strong> —RUT y antecedentes—, y se
      comprueba <strong>una sola vez</strong>. Que pueda hacer un evento concreto en un
      lugar concreto es la otra cola.
    </p>

    {cola.length === 0 ? (
      <p className="ad-vacio">
        <i className="bi bi-check2-circle" aria-hidden="true" />
        Ninguna solicitud pendiente.
      </p>
    ) : (
      <div className="ad-lista">
        {cola.map((u) => (
          <FilaDeSolicitud
            key={u.id}
            u={u}
            onAcreditar={onAcreditar}
            onRechazar={onRechazar}
            ocupado={ocupado}
          />
        ))}
      </div>
    )}

    {/*
      Rechazar dejó de ser una promesa vacía el 11 de septiembre de 2026. Antes
      aquí había una nota diciendo por qué no existía el botón: el servidor sabía
      acreditar y revocar, no registrar un rechazo, así que un botón habría hecho
      creer que la persona fue avisada sin avisarla.

      Lo que faltaba no era el endpoint, era **dónde se entera**. La tarjeta del
      menú resolvió eso, y con ella las dos preguntas de producto que esta nota
      dejaba abiertas quedan contestadas: se le dice el motivo tal cual, y sí
      puede volver a solicitarlo — al reenviar el formulario, la solicitud vuelve
      a esta cola.
    */}
    <p className="ad__limite">
      <strong>Un rechazo se le dice a la persona.</strong> El motivo aparece en su
      menú, donde antes leía «Solicitud en revisión», y desde ahí puede corregir y
      volver a enviarla: entonces reaparece en esta cola. Retirar una acreditación
      que ya se dio es otra cosa y se hace con revocar.
    </p>
  </>
)

/* -------------------------------------------------------------------- pagos */

const ESTADOS_DE_PAGO = {
  aprobado: { titulo: 'Aprobado', variante: 'success', icono: 'check-circle' },
  rechazado: { titulo: 'Rechazado', variante: 'danger', icono: 'x-circle' },
  anulado: { titulo: 'Anulado', variante: 'neutral', icono: 'slash-circle' },
  vencido: { titulo: 'Vencido', variante: 'warning', icono: 'hourglass-bottom' },
  iniciado: { titulo: 'En Webpay', variante: 'brand', icono: 'arrow-repeat' },
}

const pesos = (n) => `$${(n ?? 0).toLocaleString('es-CL')}`

/**
 * El libro de pagos: cada orden con cómo terminó.
 *
 * Están **todas**, no solo las cobradas. Es la diferencia entre un flujo de pago y
 * una maqueta: la orden rechazada, la anulada y la vencida quedan con su motivo,
 * y aquí se ve que no se entregó nada por ellas.
 */
const Pagos = ({ pagos }) => {
  const aprobados = pagos.filter((p) => p.estado === 'aprobado')
  const total = aprobados.reduce((suma, p) => suma + p.monto, 0)
  return (
    <>
      <p className="ad-seccion__intro">
        Las órdenes de compra de Eventus, pagadas con <strong>Webpay Plus</strong>{' '}
        (simulado: no hay cobros reales). Una orden solo entrega lo comprado cuando
        Webpay confirma el pago; las rechazadas, anuladas y vencidas quedan aquí con su
        motivo y <strong>sin entregar nada</strong>.
      </p>

      {pagos.length === 0 ? (
        <p className="ad-vacio">
          <i className="bi bi-receipt" aria-hidden="true" />
          Todavía no hay pagos.
        </p>
      ) : (
        <>
          <p className="ad-fila__meta">
            {aprobados.length} aprobado{aprobados.length === 1 ? '' : 's'} por{' '}
            <strong>{pesos(total)}</strong> · {pagos.length - aprobados.length} sin cobrar
          </p>
          <div className="ad-lista">
            {pagos.map((p) => {
              const estado = ESTADOS_DE_PAGO[p.estado] ?? ESTADOS_DE_PAGO.iniciado
              return (
                <article
                  className={`ad-fila${p.estado === 'aprobado' ? '' : ' ad-fila--hecha'}`}
                  key={p.orden_compra}
                >
                  <div className="ad-fila__cuerpo">
                    <p className="ad-fila__titulo">
                      {p.descripcion}
                      <Badge variant={estado.variante} icon={estado.icono}>
                        {estado.titulo}
                      </Badge>
                    </p>
                    <p className="ad-fila__meta">
                      {p.usuario} · orden {p.orden_compra} · {haceCuanto(enUtc(p.fecha))}
                    </p>
                    <p className="ad-fila__texto">
                      <strong>{p.monto_texto}</strong>
                      {p.tarjeta && ` · tarjeta •••• ${p.tarjeta}`}
                      {p.tipo_pago && ` · ${p.tipo_pago}`}
                      {p.cuotas > 1 && `, ${p.cuotas} cuotas`}
                      {p.estado === 'aprobado' && p.codigo_autorizacion
                        ? ` · autorización ${p.codigo_autorizacion}`
                        : p.motivo
                          ? ` · ${p.motivo}`
                          : ''}
                    </p>
                  </div>
                </article>
              )
            })}
          </div>
        </>
      )}
    </>
  )
}

/* ------------------------------------------------------------------ soporte */

/** Una fila de la bandeja. Sirve para las dos colas, que se pintan igual. */
const FilaDeTicket = ({ t, evento, onResolver, onReabrir, ocupado }) => {
  // Escribir cómo se resolvió antes de cerrarlo. Va desplegado en la fila y no
  // en un diálogo por lo mismo que el motivo del rechazo: hay que poder leer el
  // ticket mientras se escribe la respuesta.
  const [resolviendo, setResolviendo] = useState(false)
  const [nota, setNota] = useState('')
  const tipo = tipoDe(t.ticket_type)
  const estado = estadoDe(t)
  const dias = diasEsperando(t)
  const enCurso = ocupado === t.id

  return (
    <article
      className={`ad-fila${t.resolved ? ' ad-fila--hecha' : ''}${
        !t.resolved && dias >= 3 ? ' ad-fila--pasada' : ''
      }`}
    >
      <div className="ad-fila__cuerpo">
        <p className="ad-fila__titulo">
          {t.subject}
          <Badge variant={PRIORIDADES[t.priority]?.variante} icon="flag-fill">
            {PRIORIDADES[t.priority]?.titulo}
          </Badge>
          <Badge variant={estado.variante} icon={estado.icono}>
            {estado.titulo}
          </Badge>
        </p>
        {/*
          Quién lo manda. Un ticket de acceso **no tiene cuenta** —es de quien no puede
          entrar—, así que ahí no hay ni autor ni `user_id`: lo que hay es el correo por
          el que se puede contestar, y es lo que se enseña, porque es lo único con lo
          que se puede trabajar. Sin este caso la línea decía «usuario undefined».
        */}
        <p className="ad-fila__meta">
          {tipo.titulo} · {t.user_username ?? t.user_email ?? t.contacto ?? 'sin cuenta'} ·{' '}
          {haceCuanto(enUtc(t.created_at))}
          {!t.resolved && dias >= 3 && ` · ${dias} días sin tocar`}
        </p>
        <p className="ad-fila__texto">{t.description}</p>
        {/*
          De qué evento habla, cuando el reporte vino desde uno. Es lo que hace
          localizable un reporte: sin esta línea la bandeja recibe «hay un evento raro»
          y alguien tiene que adivinar cuál, y a veces el asunto no basta porque hay dos
          parecidos.
        */}
        {t.event_id && (
          <p className="ad-fila__sobre">
            <i className="bi bi-flag-fill" aria-hidden="true" />
            {evento ? (
              <>
                Sobre <strong>{evento.name}</strong> · {evento.location} ·{' '}
                {cuando({ ...evento, date: enUtc(evento.date) })}
              </>
            ) : (
              <>
                Sobre el evento <strong>#{t.event_id}</strong> — no se pudo cargar su
                ficha
              </>
            )}
          </p>
        )}
      </div>

      {/*
        Cómo se resolvió, cuando ya está cerrado. Es la traza: seis meses después
        nadie recuerda qué se hizo con esto, y «resuelto» a secas no lo dice.
        Los cerrados antes de que esto existiera no la tienen y no pasa nada — se
        omite la línea en vez de escribir un hueco.
      */}
      {t.resolved && t.resolucion && (
        <p className="ad-fila__resolucion">
          <i className="bi bi-check2-circle" aria-hidden="true" />
          <span>{t.resolucion}</span>
        </p>
      )}

      {resolviendo ? (
        <form
          className="ad-fila__motivo"
          onSubmit={(e) => {
            e.preventDefault()
            if (!enCurso) {
              onResolver(t.id, nota.trim() || null).then(() => {
                setResolviendo(false)
                setNota('')
              })
            }
          }}
        >
          <label className="ad-campo">
            <span>Cómo se resolvió</span>
            <textarea
              rows={2}
              value={nota}
              maxLength={2000}
              autoFocus
              placeholder="Qué se hizo. Es la traza que queda, no un mensaje para quien lo escribió."
              onChange={(e) => setNota(e.target.value)}
            />
          </label>
          <div className="ad-fila__acciones">
            <Button
              variant="ghost"
              size="sm"
              type="button"
              onClick={() => setResolviendo(false)}
            >
              Cancelar
            </Button>
            <Button variant="primary" size="sm" icon="check-lg" disabled={enCurso} type="submit">
              {enCurso ? 'Resolviendo…' : 'Cerrar el ticket'}
            </Button>
          </div>
        </form>
      ) : (
      <div className="ad-fila__acciones">
        {t.resolved ? (
          /*
            Reabrir. Existe porque cerrar un ticket antes de tiempo es un error común y
            sin esto la única salida es que la persona abra otro, y entonces se pierde
            el hilo de lo que ya se habló. La fecha de cierre original **se conserva**:
            un ticket reabierto no es un ticket que nunca se cerró, y la diferencia dice
            si soporte está cerrando cosas antes de tiempo.
          */
          <Button
            variant="ghost"
            size="sm"
            icon="arrow-counterclockwise"
            disabled={enCurso}
            onClick={() => onReabrir(t.id)}
          >
            {enCurso ? 'Reabriendo…' : 'Reabrir'}
          </Button>
        ) : (
          <Button
            variant="primary"
            size="sm"
            icon="check-lg"
            disabled={enCurso}
            onClick={() => setResolviendo(true)}
          >
            Resolver
          </Button>
        )}
      </div>
      )}
    </article>
  )
}

/**
 * La bandeja, en **dos colas y no una**.
 *
 * Los reportes y los problemas de acceso no los resuelve la misma persona: uno es
 * moderación —mirar un evento, decidir si se retira— y el otro es cuentas. Y en una
 * sola lista ordenada por prioridad, «no puedo entrar» compite con «me están
 * estafando», que es una comparación que no significa nada.
 *
 * La de acceso va **segunda** a propósito, aunque sea la que bloquea del todo a quien
 * la manda: un fraude sin tocar le cuesta dinero a un tercero y empeora cada hora.
 */
const Bandeja = ({ tickets, eventos, onResolver, onReabrir, ocupado }) => {
  const deAcceso = ordenarBandeja(tickets.filter((t) => t.ticket_type === 'acceso'))
  const ordenados = ordenarBandeja(tickets.filter((t) => t.ticket_type !== 'acceso'))
  const abiertos = [...ordenados, ...deAcceso].filter((t) => !t.resolved)

  const fila = (t) => (
    <FilaDeTicket
      t={t}
      key={t.id}
      evento={t.event_id ? eventos[t.event_id] : null}
      onResolver={onResolver}
      onReabrir={onReabrir}
      ocupado={ocupado}
    />
  )

  return (
    <>
      <p className="ad-seccion__intro">
        Ordenada por prioridad y, dentro de la misma, <strong>por antigüedad</strong>: lo
        más viejo primero. Una bandeja ordenada por novedad deja el fondo sin tocar para
        siempre, y quien lleva cinco días esperando es el que peor lo está pasando.
      </p>

      {abiertos.length === 0 && tickets.length > 0 && (
        <p className="ad-vacio">
          <i className="bi bi-check2-circle" aria-hidden="true" />
          Nada abierto. Abajo quedan los resueltos, por si hay que reabrir alguno.
        </p>
      )}

      {tickets.length === 0 && (
        <p className="ad-vacio">
          <i className="bi bi-inbox" aria-hidden="true" />
          La bandeja está vacía.
        </p>
      )}

      {ordenados.length > 0 && <p className="ad-cola">Reportes</p>}
      <div className="ad-lista">{ordenados.map(fila)}</div>

      {deAcceso.length > 0 && (
        <>
          <p className="ad-cola">
            No pueden entrar
            <span className="ad-cola__nota">
              sin cuenta — se contesta al correo, no hay perfil que abrir
            </span>
          </p>
          <div className="ad-lista">{deAcceso.map(fila)}</div>
        </>
      )}
    </>
  )
}

/* ------------------------------------------------------------------- shell */

const Admin = () => {
  const { preferencia, cambiar } = useTheme()
  const { user, loading, isAuthenticated, login, logout, authenticatedFetch } = useAuth()

  const [seccion, setSeccion] = useState('pulso')
  const [errorDeEntrada, setErrorDeEntrada] = useState(null)
  const [entrando, setEntrando] = useState(false)

  const [enRevision, setEnRevision] = useState([])
  const [solicitudes, setSolicitudes] = useState([])
  const [tickets, setTickets] = useState([])
  const [eventosDeTickets, setEventosDeTickets] = useState({})
  const [pulso, setPulso] = useState([])
  const [pagos, setPagos] = useState([])

  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState(null)
  // El id de la fila en la que se está trabajando, para bloquear solo esa y no la
  // pantalla entera: en una cola, congelar todo por una acción sobre una fila es lo
  // que hace que la gente pulse dos veces.
  const [ocupado, setOcupado] = useState(null)

  const esAdmin = Boolean(user?.is_admin)

  const recargar = useCallback(async () => {
    setCargando(true)
    setError(null)
    try {
      const [revision, solis, bandeja, libro] = await Promise.all([
        api.cargarEnRevision(authenticatedFetch),
        api.cargarSolicitudes(authenticatedFetch),
        api.cargarTickets(authenticatedFetch),
        api.cargarPagos(authenticatedFetch),
      ])
      setEnRevision(revision)
      setSolicitudes(solis)
      setTickets(bandeja.tickets)
      setPagos(libro)

      // Estas dos dependen de lo anterior, así que van después y no en el grupo.
      const [eventos, cifras] = await Promise.all([
        api.cargarEventosDeTickets(authenticatedFetch, bandeja.tickets),
        api.cargarPulso(authenticatedFetch, {
          enRevision: revision.length,
          solicitudes: solis.length,
        }),
      ])
      setEventosDeTickets(eventos)
      setPulso(cifras)
    } catch (e) {
      setError(e.message)
    } finally {
      setCargando(false)
    }
  }, [authenticatedFetch])

  useEffect(() => {
    if (esAdmin) recargar()
  }, [esAdmin, recargar])

  /*
   * Lo pendiente, por sección. Va en la navegación porque **es la razón de entrar**:
   * un panel de mantenimiento que no dice dónde hay trabajo obliga a recorrerlo entero
   * cada vez.
   */
  const pendientes = useMemo(
    () => ({
      eventos: enRevision.length,
      solicitudes: solicitudes.length,
      soporte: tickets.filter((t) => !t.resolved).length,
    }),
    [enRevision, solicitudes, tickets],
  )

  /**
   * Una acción sobre una fila: bloquea esa fila, llama, y **recarga desde el
   * servidor** en vez de tocar el estado local.
   *
   * Es más lento y es lo correcto: aprobar un evento cambia el pulso, la cola y —si el
   * organizador tenía un límite de plan— lo que puede hacer después. Quitar la fila a
   * mano dejaría el resto de la pantalla contando otra cosa, y en un panel donde se
   * decide sobre cifras eso es peor que esperar medio segundo.
   */
  const conFila = async (id, accion) => {
    setOcupado(id)
    setError(null)
    try {
      await accion()
      await recargar()
    } catch (e) {
      setError(e.message)
    } finally {
      setOcupado(null)
    }
  }

  const entrar = async (correo, clave) => {
    setEntrando(true)
    setErrorDeEntrada(null)
    const r = await login(correo, clave)
    setEntrando(false)
    if (!r.success) setErrorDeEntrada(r.error)
  }

  if (loading) return <Cargando />

  /*
   * Sin sesión y con sesión-sin-permiso llevan **a la misma pantalla**: el formulario.
   *
   * El segundo caso es real y no un rincón: el token vive en el mismo `localStorage`
   * que la aplicación, así que cualquiera que esté usando Eventus y abra esta
   * dirección llega aquí con sesión. Lo que necesita es entrar con otra cuenta, y eso
   * es exactamente el formulario, con el motivo escrito debajo del botón.
   *
   * No se cierra su sesión al pasar por aquí, y es deliberado: la compartimos con la
   * aplicación, así que hacerlo echaría de Eventus a alguien por el solo hecho de
   * haber abierto una dirección que no le tocaba. Entrar con la cuenta correcta
   * reemplaza el token, que es lo que hay que conseguir.
   */
  if (!esAdmin) {
    return (
      <Entrada
        onEntrar={entrar}
        error={errorDeEntrada ?? (isAuthenticated ? SIN_PERMISO : null)}
        entrando={entrando}
      />
    )
  }

  return (
    <div className="ad">
      <header className="ad__barra">
        <div className="ad__marca">
          {/* El logo vuelve a la app, como en cualquier sitio. El panel se abre en
              otra pestaña, pero no tiene por qué ser un callejón sin salida. */}
          <a href="/" className="ad__marca-enlace" title="Volver a Eventus">
            <Logo variante="completo" size={26} />
          </a>
          <span className="ad__etiqueta">Panel del equipo</span>
        </div>
        <div className="ad__barra-derecha">
          {/* Quién está dentro, siempre a la vista: en una herramienta donde se aprueba
              y se rechaza, saber con qué cuenta se está actuando no es un adorno. */}
          <span className="ad__quien">{user.email ?? user.username}</span>
          <a href="/" className="ev-btn ev-btn--ghost ev-btn--sm">
            <i className="bi bi-map" aria-hidden="true" />
            Ver la app
          </a>
          <Button
            variant="ghost"
            size="sm"
            icon="arrow-clockwise"
            disabled={cargando}
            onClick={recargar}
          >
            {cargando ? 'Cargando…' : 'Recargar'}
          </Button>
          <ThemeToggle preferencia={preferencia} onChange={cambiar} variante="ciclo" />
          <Button variant="ghost" size="sm" icon="box-arrow-right" onClick={logout}>
            Salir
          </Button>
        </div>
      </header>

      <div className="ad__cuerpo">
        <nav className="ad__nav" aria-label="Secciones del panel">
          {SECCIONES.map((s) => (
            <button
              type="button"
              key={s.clave}
              className={`ad__nav-item${seccion === s.clave ? ' ad__nav-item--puesta' : ''}`}
              onClick={() => setSeccion(s.clave)}
            >
              <i className={`bi bi-${s.icono}`} aria-hidden="true" />
              {s.titulo}
              {pendientes[s.clave] > 0 && (
                <span className="ad__nav-cuenta">{pendientes[s.clave]}</span>
              )}
            </button>
          ))}
        </nav>

        <main className="ad__panel">
          <h2 className="ad__titulo">{SECCIONES.find((s) => s.clave === seccion)?.titulo}</h2>

          {/* El fallo, en la pantalla y no en la consola. Es la misma decisión que la
              frontera de error que se puso el 24 de agosto: el próximo diagnóstico es
              mirar la app, no pedir que alguien abra las herramientas del navegador. */}
          {error && (
            <p className="ad-fila__doc ad-fila__doc--falta">
              <i className="bi bi-exclamation-triangle" aria-hidden="true" />
              {error}
            </p>
          )}

          {cargando && enRevision.length === 0 && tickets.length === 0 ? (
            <Cargando />
          ) : (
            <>
              {seccion === 'pulso' && <Pulso pulso={pulso} />}
              {seccion === 'eventos' && (
                <EventosEnRevision
                  cola={enRevision}
                  ocupado={ocupado}
                  onPublicar={(id) =>
                    conFila(id, () => api.resolverEvento(authenticatedFetch, id, true))
                  }
                  onRechazar={(id, motivo) =>
                    conFila(id, () => api.resolverEvento(authenticatedFetch, id, false, motivo))
                  }
                />
              )}
              {seccion === 'solicitudes' && (
                <Solicitudes
                  cola={solicitudes}
                  ocupado={ocupado}
                  onAcreditar={(id) => conFila(id, () => api.acreditar(authenticatedFetch, id))}
                  onRechazar={(id, motivo) =>
                    conFila(id, () => api.rechazarAcreditacion(authenticatedFetch, id, motivo))
                  }
                />
              )}
              {seccion === 'pagos' && <Pagos pagos={pagos} />}
              {seccion === 'soporte' && (
                <Bandeja
                  tickets={tickets}
                  eventos={eventosDeTickets}
                  ocupado={ocupado}
                  onResolver={(id, resolucion) =>
                    conFila(id, () => api.resolverTicket(authenticatedFetch, id, resolucion))
                  }
                  onReabrir={(id) => conFila(id, () => api.reabrirTicket(authenticatedFetch, id))}
                />
              )}
            </>
          )}

          {/*
            Lo que este panel todavía no puede hacer. Va a la vista y no en un archivo
            de pendientes, porque es la lista que hay que contestar cuando alguien
            pregunta «¿y esto está terminado?».
          */}
          {/* Rechazar una solicitud dejó de faltar el 11 de septiembre de 2026, y
              esta lista lo siguió diciendo hasta el 9 de noviembre. Lo que queda es
              lo que sigue siendo cierto. */}
          <p className="ad__limite">
            <strong>Lo que falta.</strong> La nota con que se resuelve un ticket se
            queda en este panel: la persona solo ve que se resolvió. La{' '}
            <strong>gestión de categorías</strong> todavía no está aquí, solo en la API.
            Tampoco hay segundo factor.
          </p>
        </main>
      </div>
    </div>
  )
}

export default Admin
