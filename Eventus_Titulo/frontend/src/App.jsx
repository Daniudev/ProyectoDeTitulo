import { useState, useEffect, useMemo } from 'react'
import axios from 'axios'
import 'bootstrap/dist/css/bootstrap.min.css'
import 'bootstrap-icons/font/bootstrap-icons.css'
import 'maplibre-gl/dist/maplibre-gl.css'
// Sistema de diseño portado del prototipo.
//
// Va DESPUÉS de Bootstrap y no antes: `tokens.css` redefine las variables de
// Bootstrap (`--bs-body-bg: var(--ev-bg)`, etc.), y para pisar las suyas tiene
// que cargarse después. Al revés, Bootstrap ganaría y los tokens no harían nada.
//
// Y va aquí, global, en vez de dentro del chunk del mapa portado, que es donde
// estaba mientras el port se evaluaba: el aislamiento cumplió su función el 24
// de agosto, cuando el punto de control salió en positivo.
import './styles/tokens.css'
import './ui/ui.css'
import './marca/marca.css'
import './App.css'

/*
 * ------------------------------------------------------------------------
 * Sobre los z-index: hay UNA escala, y está en `styles/tokens.css`
 * ------------------------------------------------------------------------
 * Hasta el 24 de agosto de 2026 convivían dos. La de la aplicación era ad-hoc
 * —1999, 2000, 2100, 3000, 3500, 9999— y la del sistema de diseño llega hasta
 * 1090. El resultado fue un error concreto y grave: el menú lateral estaba en
 * 2000 y `ui/Modal` en 1050, así que **la confirmación de cerrar sesión quedaba
 * detrás del menú y no se podía cerrar sesión**.
 *
 * No era un problema de ese botón: afectaba a cualquier modal abierto desde el
 * menú lateral, y a cualquiera que se abriera después.
 *
 * Ahora todo usa los tokens, que están ordenados por lo que tiene que tapar a
 * qué:
 *
 *     --ev-z-map            1     el mapa
 *     --ev-z-map-overlay    400   lo que flota sobre el mapa (barra, botones)
 *     --ev-z-dropdown      1000   sugerencias de un campo
 *     --ev-z-drawer-backdrop 1040 el fondo del menú lateral
 *     --ev-z-drawer        1045   el menú lateral
 *     --ev-z-modal-backdrop 1050  el fondo de un modal   ← por encima del menú
 *     --ev-z-modal         1055   el modal
 *     --ev-z-toast         1090   avisos: por encima de todo, incluido un modal
 *
 * La regla, si hay que añadir algo: **no se escribe un número**. Si ninguna
 * capa sirve, se añade un token a `tokens.css` en su lugar del orden. Un 9999
 * suelto es la forma de ganar esta discusión hoy y perderla la próxima vez.
 */

// Componentes
import MapComponent from './components/MapComponent'
import MapaPortado from './mapa/MapaPortado'
import { Guardados, haceCuanto } from './eventos'
import { BarraDeControles, Ficha, Hoja, MenuLateral, VENTANAS } from './carcasa'
import { useEsCompacta } from './carcasa/ayudantes'
import Entrar from './cuenta/Entrar'
import Soporte from './soporte/Soporte'
import ConfirmModal from './components/ConfirmModal'
import { comentariosParaElPrototipo, paraElMapa, resenasParaElPrototipo } from './mapa/adaptador'
import { registrarIconos } from './mapa/categorias'
import EventCard from './components/EventCard'
import SavedEvents from './components/SavedEvents'
import ProfileModal from './components/ProfileModal'
import CreateEventModal from './components/CreateEventModal'
import MyEventsPage from './components/MyEventsPage'
import AdminPanel from './components/AdminPanel'

// Contexto
import { useAuth } from './context/AuthContext'
import { useTheme } from './ui/useTheme'
import { useSalida } from './ui/useSalida'
import { API_BASE } from './config'
import { Cargando, Logo } from './marca'

function App() {
  // Contexto de autenticación
  const {
    user, isAuthenticated, sesionCaducada, limpiarSesionCaducada, logout,
    authenticatedFetch, login, register, becomeOrganizer,
  } = useAuth()
  // Contexto de tema
  /*
   * El tema del prototipo: tres estados y no dos.
   *
   * `useTheme` de `ui/` devuelve `preferencia` ('light' | 'dark' | 'system') y
   * `tema`, que es el realmente aplicado. La distinción importa: el mapa carga
   * un estilo distinto por tema y necesita el aplicado, no la preferencia — con
   * 'system' no sabría cuál cargar.
   *
   * Sustituye a nuestro `ThemeContext`, que solo tenía claro y oscuro. Respetar
   * la preferencia del sistema operativo es del prototipo, y es mejor.
   */
  const { preferencia: preferenciaTema, tema: theme, cambiar: cambiarTema } = useTheme()

  /*
   * Los dos mapas conviven, y el interruptor es deliberado.
   *
   * La semana 4 es el punto de no retorno del plan, y su punto de control
   * pregunta si el mapa portado renderiza contra la API con datos sembrados.
   * Con los dos montados, esa pregunta se responde **comparando** los mismos
   * 372 eventos en uno y en otro, en vez de con una impresión. Y si la
   * respuesta es no, retirar el nuevo es cambiar un booleano y no revertir un
   * commit.
   *
   * El viejo (`MapComponent`) se retira cuando el nuevo gane, no antes.
   *
   * La preferencia se recuerda en `localStorage` para no perderla al recargar
   * mientras se compara; se envuelve en try/catch porque en una ventana privada
   * el acceso puede lanzar.
   */
  const [mapaPortado, setMapaPortado] = useState(() => {
    try {
      return localStorage.getItem('eventus.mapaPortado') === 'true'
    } catch {
      return false
    }
  })

  const alternarMapa = () => {
    setMapaPortado((valor) => {
      const nuevo = !valor
      try {
        localStorage.setItem('eventus.mapaPortado', String(nuevo))
      } catch {
        /* sin persistencia, pero el interruptor sigue funcionando en la sesión */
      }
      return nuevo
    })
  }

  
  // Estados principales
  const [events, setEvents] = useState([])
  const [categories, setCategories] = useState([])

  // El adaptador une cada evento con su categoría por id. Es el único sitio donde
  // se traduce entre nuestra API y el componente portado: ver `mapa/adaptador.js`.
  //
  // Va DESPUÉS de `events` y `categories`, y no antes: `const` vive en una zona
  // muerta temporal hasta su declaración, así que leerlos arriba lanza
  // «Cannot access 'events' before initialization» y React desmonta el árbol
  // entero. El síntoma es una página en blanco **sin** error de compilación ni
  // aviso del servidor de desarrollo, que es de los más molestos de diagnosticar.
  const eventosParaMapa = useMemo(
    () => paraElMapa(events, categories),
    [events, categories],
  )
  const [selectedEvent, setSelectedEvent] = useState(null)
  const [loading, setLoading] = useState(true)

  /*
   * La portada se va en dos tiempos: `mapaListo` arranca el desvanecido y
   * `portadaFuera` la saca del DOM cuando termina. Son dos y no uno porque un
   * elemento a `opacity: 0` **sigue estando ahí**, y este ocupa la pantalla
   * entera: dejarlo puesto haría el mapa inalcanzable.
   */
  const [mapaListo, setMapaListo] = useState(false)
  const [portadaFuera, setPortadaFuera] = useState(false)



  // Estados de búsqueda
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('')
  /*
   * La ventana temporal del mapa, en días.
   *
   * Arranca en 14 porque es el valor por defecto de la API
   * (`routes/events.py`): si aquí pusiera otro, la primera carga —que no manda
   * el parámetro— enseñaría una cosa y el chip marcado diría otra.
   *
   * 0 significa sin ventana, o sea el histórico completo.
   */
  const [ventanaDias, setVentanaDias] = useState(14)
  // Los guardados, para la tira del pie del mapa.
  const [guardados, setGuardados] = useState([])
  const [confirmandoSalida, setConfirmandoSalida] = useState(false)

  /*
   * La lista y la ficha del prototipo.
   *
   * `listaAbierta` no arranca en true a propósito: en el prototipo «la pantalla
   * de entrada es el mapa y nada más», y la lista se pide desde el menú.
   *
   * `enFicha` es el evento abierto. Va aparte de `selectedEvent` —que alimenta
   * al `EventCard` viejo— mientras los dos conviven.
   */
  const [listaAbierta, setListaAbierta] = useState(false)
  const [enFicha, setEnFicha] = useState(null)

  /*
   * La posición de la hoja vive aquí y no dentro de `Hoja`, igual que en el
   * prototipo. Ver la nota de `Hoja.jsx`: quien la mueve casi nunca es el asa.
   */
  const [posicionHoja, setPosicionHoja] = useState('maxima')
  const esCompacta = useEsCompacta()

  /*
   * Las dos superficies del borde inferior se retienen mientras se van.
   *
   * Sin esto, cerrar no es cerrar: la hoja desaparece de golpe en el fotograma
   * siguiente y se lee como un fallo de pintado. `useSalida` la mantiene montada
   * los 200 ms que dura la transición y le pone la clase `--saliendo`.
   */
  const { valor: hojaVisible, saliendo: hojaSaliendo } = useSalida(listaAbierta)
  const { valor: fichaVisible, saliendo: fichaSaliendo } = useSalida(Boolean(enFicha))

  /**
   * Colocar la hoja.
   *
   * En celular la hoja desplegada ocupa el 86 % de la pantalla, así que
   * desplegarla **releva** a lo que hubiera encima del mapa en vez de apilarse:
   * son dos superficies que quieren la misma pantalla, y eso no se arregla
   * subiendo un z-index. En pantalla ancha no aplica, porque ahí son paneles a
   * los lados y caben las dos.
   */
  const moverHoja = (nueva) => {
    setPosicionHoja(nueva)
    if (!esCompacta || nueva === 'minima') return
    setEnFicha(null)
    closeOverlay()
  }

  /** Abrir la lista desde el menú: entera, que es a lo que se ha ido. */
  const abrirLista = () => {
    closeOverlay()
    setListaAbierta(true)
    // Del todo y no a media altura: es un destino al que se ha ido a propósito,
    // y así entra una tarjeta entera — que es lo que hace que el encaje se
    // sienta bien en vez de dejar media tarjeta asomando.
    moverHoja('maxima')
  }

  // Las interacciones del evento en ficha, que alimentan su pie.
  const [fichaDatos, setFichaDatos] = useState({
    guardado: false, meGusta: false, voyAIr: false,
    cupos: null, dijeronQueIran: 0, comentarios: [],
  })
  const [textoComentario, setTextoComentario] = useState('')
  const [enviandoComentario, setEnviandoComentario] = useState(false)

  // Las reseñas del evento en ficha: la lista, las dos cifras y la propia.
  const [resenas, setResenas] = useState({ nota: null, resenas: [] })
  const [avisoResena, setAvisoResena] = useState(null)
  const [buscando, setBuscando] = useState(false)

  /*
   * El prototipo filtra por NOMBRE de categoría y nuestra API por id. La
   * traducción vive aquí, en un solo sitio, en vez de cambiar el componente
   * portado — la misma regla que con el adaptador del mapa.
   *
   * 'Todos' es el estado sin filtro y no una categoría: se traduce a cadena
   * vacía, que es lo que la API entiende como «no filtres».
   */
  const nombreDeCategoria =
    categories.find((c) => String(c.id) === String(selectedCategory))?.name ?? 'Todos'

  const filtrarPorNombre = (nombre) => {
    const id = nombre === 'Todos' ? '' : (categories.find((c) => c.name === nombre)?.id ?? '')
    setSelectedCategory(id)
    handleSearch(searchQuery, id, ventanaDias)
  }
  // A qué evento enfocar el mapa cuando se pulsa «ver en el mapa» de la tira.
  const [enfoqueMapa, setEnfoqueMapa] = useState(null)

  /*
   * La pantalla de entrar del prototipo: en qué paso está, qué dijo el servidor
   * cuando dijo no, y si hay algo en vuelo.
   *
   * El paso vive **aquí y no dentro de `Entrar`** porque el componente no se
   * desmonta al cambiar de paso, y eso es lo que hace que lo escrito en el paso 1
   * siga estando al volver del paso 2. Con el estado dentro, «volver a tus datos»
   * sería «rellenarlo otra vez».
   */
  // Los tickets de quien mira, para la segunda mitad de la pantalla de soporte.
  const [misTickets, setMisTickets] = useState([])

  const [pasoDeEntrar, setPasoDeEntrar] = useState('entrar')
  const [errorDeEntrar, setErrorDeEntrar] = useState(null)
  const [entrando, setEntrando] = useState(false)

  // Overlay activo: solo uno puede estar abierto a la vez (menú, tarjeta de
  // evento o cualquiera de los modales). Abrir uno cierra automáticamente
  // cualquier otro que estuviera abierto.
  const [activeOverlay, setActiveOverlay] = useState(null)
  const openOverlay = (name) => setActiveOverlay(name)
  const closeOverlay = () => setActiveOverlay(null)

  // Cargar datos iniciales
  useEffect(() => {
    loadInitialData()
  }, [])

  const loadInitialData = async () => {
    try {
      setLoading(true)
      
      // Cargar categorías y eventos en paralelo
      const [categoriesResponse, eventsResponse] = await Promise.all([
        axios.get(`${API_BASE}/categories/`),
        axios.get(`${API_BASE}/events/`)
      ])

      setCategories(categoriesResponse.data)
      /*
       * Los iconos de las categorías salen de la base, no de una tabla escrita
       * a mano en el frontend. Ver `registrarIconos` en `mapa/categorias.js`:
       * así una categoría nueva añadida por desarrollo aparece con su icono sin
       * tocar ningún archivo del frontend.
       */
      registrarIconos(categoriesResponse.data)
      setEvents(eventsResponse.data)
      
      
    } catch (error) {
      console.error('❌ Error cargando datos iniciales:', error)
    } finally {
      setLoading(false)
    }
  }

  // Buscar eventos
  const handleSearch = async (
    query = searchQuery,
    categoryId = selectedCategory,
    dias = ventanaDias,
  ) => {
    try {
      const params = new URLSearchParams()
      if (query) params.append('search', query)
      if (categoryId) params.append('category_id', categoryId)
      // Siempre explícito, incluido el 0: sin el parámetro la API aplicaría su
      // ventana por defecto, así que «Todo» no traería el histórico.
      params.append('ventana_dias', String(dias))
      // Sin ventana pueden ser cientos de eventos; con ella son decenas. El
      // techo de la API es 500.
      params.append('limit', dias === 0 ? '500' : '100')

      // `buscando` es lo que convierte el logo de la barra en el indicador de
      // carga. Sin ponerlo, esa decisión del prototipo —una sola señal de carga
      // y no dos— no se vería nunca.
      setBuscando(true)
      const response = await axios.get(`${API_BASE}/events/?${params}`)
      setEvents(response.data)
    } catch (error) {
      console.error('❌ Error en búsqueda:', error)
    } finally {
      setBuscando(false)
    }
  }

  // Cambiar la ventana rebusca inmediatamente: es un filtro, no un formulario
  // que haya que enviar.
  const cambiarVentana = (dias) => {
    setVentanaDias(dias)
    handleSearch(searchQuery, selectedCategory, dias)
  }

  /*
   * Los guardados de quien mira, para la tira del pie del mapa.
   *
   * Se piden al abrir la tira y no al arrancar: son de quien tiene sesión, y la
   * mayoría de las visitas no la abren.
   */
  const cargarGuardados = async () => {
    if (!isAuthenticated) return
    try {
      const r = await authenticatedFetch(`${API_BASE}/saved/my/events`)
      if (r.ok) {
        const datos = await r.json()
        // `GET /api/saved/my/events` devuelve el guardado con su evento anidado;
        // la tira solo necesita el evento.
        setGuardados(paraElMapa(datos.map((g) => g.event).filter(Boolean), categories))
      }
    } catch (error) {
      console.error('Error cargando guardados:', error)
    }
  }

  useEffect(() => {
    if (activeOverlay === 'savedEvents') cargarGuardados()
    if (activeOverlay === 'reportIncident') cargarMisTickets()
  }, [activeOverlay, isAuthenticated, categories])

  /*
   * Abrir la ficha de un evento y cargar todo lo que su pie necesita.
   *
   * Cuatro peticiones en paralelo y no en serie: son independientes entre sí, y
   * en serie la ficha tardaría la suma en vez del máximo.
   *
   * El conteo de asistencia va sin token si no hay sesión, porque ese endpoint
   * es público: así un visitante ve cuánta gente dijo que irá, que es
   * información del evento y no del usuario.
   */
  const abrirFicha = async (evento) => {
    setEnFicha(evento)
    setResenas({ nota: null, resenas: [] })
    // La ficha flota por encima de la hoja, así que con la hoja desplegada en un
    // celular la taparía entera. Se recoge, no se cierra: la lista sigue ahí,
    // asomando, para volver a ella sin tener que pedirla otra vez.
    if (esCompacta && listaAbierta) setPosicionHoja('minima')
    setTextoComentario('')
    setFichaDatos({ guardado: false, meGusta: false, voyAIr: false, cupos: null, dijeronQueIran: 0, comentarios: [] })

    /*
     * El conteo de asistencia con sesión y sin ella.
     *
     * El endpoint es público —así un visitante ve cuánta gente dijo que irá, que
     * es información del evento y no del usuario—, pero con token añade
     * `usuario_dijo_que_iba`, que es lo que decide el estado del botón. De ahí
     * las dos formas de pedirlo: `authenticatedFetch` pone el token, y el `fetch`
     * pelado es el camino del invitado.
     */
    try {
      const [asis, coment, rese, like, guard] = await Promise.all([
        isAuthenticated
          ? authenticatedFetch(`${API_BASE}/attendance/event/${evento.id}`)
          : fetch(`${API_BASE}/attendance/event/${evento.id}`),
        fetch(`${API_BASE}/comments/event/${evento.id}`),
        // Público, como los comentarios: la nota de un evento es información del
        // evento. Y viene con su resumen en la misma respuesta, para no pedir dos
        // veces lo que el backend ya calculó junto.
        fetch(`${API_BASE}/reviews/event/${evento.id}`),
        isAuthenticated ? authenticatedFetch(`${API_BASE}/likes/check/${evento.id}`) : null,
        isAuthenticated ? authenticatedFetch(`${API_BASE}/saved/check/${evento.id}`) : null,
      ])
      const a = asis?.ok ? await asis.json() : {}
      const c = coment?.ok ? await coment.json() : []
      const l = like?.ok ? await like.json() : {}
      const g = guard?.ok ? await guard.json() : {}
      setResenas(rese?.ok ? resenasParaElPrototipo(await rese.json()) : { nota: null, resenas: [] })
      setFichaDatos({
        guardado: Boolean(g.user_saved),
        meGusta: Boolean(l.user_liked),
        voyAIr: Boolean(a.usuario_dijo_que_iba),
        cupos: a.cupos_disponibles ?? null,
        dijeronQueIran: a.dijeron_que_iran ?? 0,
        comentarios: comentariosParaElPrototipo(c, haceCuanto),
      })
    } catch (error) {
      console.error('Error cargando la ficha:', error)
    }
  }

  /** Alternar algo del pie de la ficha y refrescar sus cifras. */
  const alternarEnFicha = async (ruta, aplicar) => {
    if (!isAuthenticated) { openOverlay('login'); return }
    try {
      const r = await authenticatedFetch(`${API_BASE}/${ruta}`, {
        method: 'POST',
        body: JSON.stringify({ event_id: enFicha.id }),
      })
      const d = await r.json()
      if (r.status === 409) {
        // El aforo se llenó mientras se miraba la ficha.
        setFichaDatos((prev) => ({ ...prev, cupos: 0 }))
        return
      }
      if (r.ok) setFichaDatos((prev) => ({ ...prev, ...aplicar(d) }))
    } catch (error) {
      console.error('Error en la acción de la ficha:', error)
    }
  }

  const enviarComentarioDeFicha = async (texto) => {
    setEnviandoComentario(true)
    try {
      const r = await authenticatedFetch(`${API_BASE}/comments/`, {
        method: 'POST',
        body: JSON.stringify({ event_id: enFicha.id, content: texto }),
      })
      if (r.ok) {
        setTextoComentario('')
        // El `await` va fuera del actualizador: el callback de `setState` es
        // síncrono, y dentro de él `await` ni siquiera compila.
        const c = await fetch(`${API_BASE}/comments/event/${enFicha.id}`)
        if (c.ok) {
          const lista = comentariosParaElPrototipo(await c.json(), haceCuanto)
          setFichaDatos((prev) => ({ ...prev, comentarios: lista }))
        }
      }
    } finally {
      setEnviandoComentario(false)
    }
  }

  /**
   * Dejar una reseña.
   *
   * El rechazo del servidor se escribe en la pantalla y no en consola. Hoy el
   * 409 solo salta con un evento que aún no ha empezado —la misma puerta que
   * `resenar.js`, ver su nota—, o sea que el formulario ni siquiera se ofrece;
   * pero es un 409 de estado del mundo, y esos pueden llegar aunque la pantalla
   * crea que no toca: entre abrir la ficha y pulsar enviar pasa tiempo.
   */
  const enviarResena = async ({ nota, texto }) => {
    if (!isAuthenticated) { openOverlay('login'); return }
    try {
      const r = await authenticatedFetch(`${API_BASE}/reviews/`, {
        method: 'POST',
        body: JSON.stringify({ event_id: enFicha.id, rating: nota, texto: texto || null }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) {
        setAvisoResena(d.detail || 'No se pudo guardar la reseña.')
        return
      }
      setAvisoResena(null)
      const lista = await fetch(`${API_BASE}/reviews/event/${enFicha.id}`)
      if (lista.ok) setResenas(resenasParaElPrototipo(await lista.json()))
    } catch (error) {
      console.error('Error enviando la reseña:', error)
      setAvisoResena('No se pudo guardar la reseña.')
    }
  }

  /**
   * Entrar o crear la cuenta, según el paso.
   *
   * Tres caminos y uno de ellos son dos peticiones:
   *
   *   entrar        → POST /users/login
   *   crear         → POST /users/register, y después login para dejar la sesión
   *                   hecha: registrarse y quedarse fuera no tiene sentido
   *   organizacion  → los dos de arriba, y luego POST /users/become-organizer
   *
   * El orden del tercero importa. `become-organizer` pide token, así que **no se
   * puede pedir la acreditación antes de tener sesión**: primero se crea la
   * cuenta, luego se entra, y solo entonces se manda el formulario de la
   * organización. Si esto último falla, la cuenta ya existe y la sesión está
   * hecha — que es la forma correcta de fallar aquí, porque la persona puede
   * volver a pedirlo desde el menú en vez de haber perdido el registro.
   */
  const entrarOCrear = async (via, datos) => {
    setErrorDeEntrar(null)
    setEntrando(true)
    try {
      if (pasoDeEntrar === 'entrar') {
        const r = await login(datos.email, datos.password)
        if (!r.success) { setErrorDeEntrar(r.error); return }
        closeOverlay()
        return
      }

      // Crear. El RUT y el teléfono **no van aquí**: se piden en el paso 2, que
      // es cuando hacen falta. Ver la nota de `UserCreate` en el backend.
      const creado = await register({
        username: datos.username,
        email: datos.email,
        first_name: datos.first_name,
        last_name: datos.last_name,
        password: datos.password,
        terms_accepted: datos.terms_accepted,
      })
      if (!creado.success) { setErrorDeEntrar(creado.error); return }

      const sesion = await login(datos.email, datos.password)
      if (!sesion.success) {
        // Raro pero posible, y hay que decirlo distinto: la cuenta sí se creó.
        setErrorDeEntrar('Tu cuenta se creó, pero no pudimos iniciar sesión. Prueba a entrar.')
        setPasoDeEntrar('entrar')
        return
      }

      if (!datos.comoOrganizador) { closeOverlay(); return }

      const org = await becomeOrganizer({
        organization_name: datos.organization_name,
        organization_type: datos.organization_type,
        organization_description: datos.organization_description,
        organization_website: datos.organization_website,
        rut: datos.rut,
        phone: datos.phone,
      })
      if (!org.success) {
        setErrorDeEntrar(
          `Tu cuenta ya está creada y tienes sesión. La solicitud de organizador no se pudo enviar: ${org.error}. Puedes volver a pedirla desde el menú.`,
        )
        return
      }
      closeOverlay()
    } finally {
      setEntrando(false)
    }
  }

  /** Lo que esta persona ha reportado. */
  const cargarMisTickets = async () => {
    if (!isAuthenticated) { setMisTickets([]); return }
    try {
      const r = await authenticatedFetch(`${API_BASE}/support/my/`)
      if (r.ok) {
        const d = await r.json()
        setMisTickets(d.tickets ?? [])
      }
    } catch (error) {
      console.error('Error cargando tus tickets:', error)
    }
  }

  /**
   * Abrir un ticket.
   *
   * `Soporte` construye el ticket con la forma de la API —fue escrito así en el
   * prototipo, «la forma es la del backend, no una parecida»—, así que aquí solo
   * se traduce lo único que no coincide: su campo `evento` es el objeto entero y
   * la tabla guarda un `event_id`.
   */
  const enviarTicket = async (ticket) => {
    try {
      const r = await authenticatedFetch(`${API_BASE}/support/`, {
        method: 'POST',
        body: JSON.stringify({
          ticket_type: ticket.ticket_type,
          priority: ticket.priority,
          subject: ticket.subject,
          description: ticket.description,
          event_id: ticket.evento?.id ?? null,
        }),
      })
      if (r.ok) cargarMisTickets()
    } catch (error) {
      console.error('Error enviando el ticket:', error)
    }
  }

  /** El ticket de «no puedo entrar»: la única ruta de soporte sin sesión. */
  const reportarAcceso = async (ticket) => {
    try {
      await fetch(`${API_BASE}/support/acceso`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contacto: ticket.contacto, descripcion: ticket.description }),
      })
    } catch (error) {
      console.error('Error abriendo el ticket de acceso:', error)
    }
  }

  // Manejar selección de evento en el mapa
  const handleEventSelect = (event) => {
    setSelectedEvent(event)
    openOverlay('eventCard')
  }


  /*
   * El retorno temprano de `loading` se quitó, y no es solo estética.
   *
   * Era `if (loading) return <pantalla de carga/>`, así que el árbol principal
   * no existía hasta que llegaba la API. Eso hacía que `comprobar-montaje.mjs`
   * diera VERDE con la app rota: `renderToString` se quedaba en la pantalla de
   * carga y nunca tocaba el mapa, la barra ni los modales. Pasó dos veces.
   *
   * Ahora la carga es la **portada del prototipo**: una capa por encima, con el
   * árbol montado debajo. Se comprueba de verdad y además es lo que hace el
   * prototipo, que cubre la espera con la marca en vez de con un rectángulo.
   */

  return (
    /*
     * `va` es la raíz de la carcasa del prototipo, y sin ella nada se coloca:
     * `va__mapa`, `va__controles`, `va__menu` y la hoja son `position: absolute`
     * respecto a este contenedor. Es literalmente lo que hace que los tamaños y
     * las posiciones sean los del prototipo y no los de la app vieja.
     *
     * `va--sin-filtros` baja el alto de la barra cuando no hay fila de chips, y
     * con él suben los paneles de tablet — si no, quedaría un hueco muerto.
     * Aquí los chips de fecha están siempre, así que la clase no aplica.
     *
     * `app-container` se conserva al lado mientras queden pantallas de la app
     * vieja colgando de sus estilos. Se va cuando no quede ninguna.
     */
    <div className="va app-container">
      {/*
        La barra de controles del prototipo: menú, buscador, tema y las dos filas
        de chips. Sustituye a `SearchBar.jsx`, que era la de la app vieja.

        La categoría se maneja por NOMBRE y no por id, porque así lo hace el
        prototipo. La traducción a `category_id` para la API se hace aquí abajo,
        en `filtrarPorNombre`.
      */}
      <BarraDeControles
        registrado={isAuthenticated}
        busqueda={searchQuery}
        onBusqueda={setSearchQuery}
        onBuscar={() => handleSearch(searchQuery, selectedCategory, ventanaDias)}
        buscando={buscando}
        categorias={categories}
        categoria={nombreDeCategoria}
        onCategoria={filtrarPorNombre}
        ventanas={VENTANAS}
        ventanaDias={ventanaDias}
        onVentana={cambiarVentana}
        onAbrirMenu={() => openOverlay('sideMenu')}
        preferenciaTema={preferenciaTema}
        onTema={cambiarTema}
      />

      {/*
        Aquí había dos botones flotantes de la app vieja: la hamburguesa
        (`menu-button`) y el conmutador de tema (`theme-toggle-button`).

        Los dos están ahora **dentro** de la barra del prototipo — el
        `va__redondo` y el `ThemeToggle`—, así que estaban duplicados. Y el de
        tema además estaba roto: llamaba a `toggleTheme`, que dejó de existir al
        pasar al tema de tres estados, y tumbaba la app entera con un
        «toggleTheme is not defined».

        Sus reglas de posición en `App.css` (el `top` calculado con
        `--eventus-barra-alto`) quedan sin uso y se retiran cuando se limpie ese
        archivo.
      */}

      {/* Menú lateral */}
      {/*
        El menú lateral del prototipo, con sus tamaños y posiciones.

        Sustituye a `SideMenu.jsx`, que era el de la app vieja con los botones
        del sistema de diseño puestos encima — y por eso «iba a medias»: el menú
        del prototipo no estaba en `ui/` ni en `eventos/`, vivía dentro de su
        carcasa (`prototipo/VistaApp.jsx`).

        Los tres estados de la cuenta que distingue son exactamente los de
        nuestro guard de acreditación. Ver la nota de `MenuLateral`.
      */}
      <MenuLateral
        abierto={activeOverlay === 'sideMenu'}
        onCerrar={closeOverlay}
        usuario={user}
        registrado={isAuthenticated}
        esOrganizador={Boolean(user?.is_organizer && user?.documents_verified)}
        enRevision={Boolean(user?.is_organizer && !user?.documents_verified)}
        esAdmin={Boolean(user?.is_admin)}
        onPerfil={() => openOverlay('profile')}
        onListaDeEventos={abrirLista}
        onGuardados={() => {
          // La tira de guardados vive en el mismo borde inferior que la hoja, así
          // que las dos no pueden estar a la vez: abrir una recoge la otra.
          setListaAbierta(false)
          openOverlay('savedEvents')
        }}
        onSoporte={() => openOverlay('reportIncident')}
        onCrearEvento={() => openOverlay('createEvent')}
        onMisEventos={() => openOverlay('myEvents')}
        onPanelAdmin={() => openOverlay('adminPanel')}
        onEntrar={() => openOverlay('login')}
        onRegistrarse={() => openOverlay('register')}
        onQuieroOrganizar={() => openOverlay('profile')}
        onSalir={() => setConfirmandoSalida(true)}
      />

      {/* La confirmación de salir sube aquí desde el menú: el menú del prototipo
          solo avisa (`setConfirmandoSalida`), y quien monta decide qué preguntar.
          Es la misma división que usa para el mapa con `onFondo`. */}
      {confirmandoSalida && (
        <ConfirmModal
          message="¿Cerrar tu sesión? Tendrás que volver a iniciarla para guardar eventos o comentar."
          confirmText="Cerrar sesión"
          variant="danger"
          onConfirm={() => {
            setConfirmandoSalida(false)
            closeOverlay()
            logout()
          }}
          onCancel={() => setConfirmandoSalida(false)}
        />
      )}

      {/* Aviso de sesión caducada.
          Un 401 en cualquier petición cierra la sesión (ver `AuthContext`), y sin
          este aviso la persona solo veía que de pronto no estaba identificada. */}
      {sesionCaducada && (
        <div
          className="alert alert-warning d-flex align-items-center gap-2 shadow"
          style={{ position: 'fixed', top: 12, left: '50%', transform: 'translateX(-50%)', zIndex: 'var(--ev-z-toast)', maxWidth: 460 }}
          role="alert"
        >
          <i className="bi bi-exclamation-triangle-fill" aria-hidden="true" />
          <span className="flex-fill">Tu sesión caducó. Vuelve a iniciar sesión para continuar.</span>
          <button type="button" className="btn-close" aria-label="Cerrar aviso" onClick={limpiarSesionCaducada} />
        </div>
      )}

      {/* Mapa principal. Ver la nota del interruptor arriba. */}
      <div className="va__mapa">
        {mapaPortado ? (
        <MapaPortado
          eventos={eventosParaMapa}
          tema={theme}
          enfoque={enfoqueMapa}
          onSeleccionar={abrirFicha}
          onListo={() => setMapaListo(true)}
        />
      ) : (
        <MapComponent
          events={events}
          categories={categories}
          onEventSelect={handleEventSelect}
        />
      )}

      </div>{/* fin va__mapa */}

      {/*
        La portada. Se retira cuando hay mapa de verdad detrás y no a los tantos
        milisegundos: si la conexión va lenta dura más, y si el mapa ya estaba en
        caché apenas se ve. Es una espera que existe, cubierta con la marca.

        Espera las dos cosas —los datos (`loading`) y el mapa (`onListo`)—,
        porque irse con una sola dejaría ver un mapa sin pines o unos pines sin
        mapa. Con `MapComponent` no hay señal de listo, así que ahí basta con los
        datos: es el camino de comparación y se retira con él.
      */}
      {!portadaFuera && (
        <div
          className={`va__portada${
            // Con el mapa de comparación no hay `onListo`, así que ahí la
            // portada se va solo con los datos.
            (mapaPortado ? mapaListo && !loading : !loading) ? ' va__portada--saliendo' : ''
          }`}
          onTransitionEnd={() => setPortadaFuera(true)}
          aria-hidden={!loading}
        >
          <Logo variante="apilado" size={64} titulo="Eventus" />
          <Cargando size={28} etiqueta="Cargando el mapa" />
        </div>
      )}

      {/*
        La lista como HOJA del prototipo, no como modal.

        Y esto es lo que arregla el tamaño de las tarjetas: `.ev-card` no tiene
        ancho propio, lo toma de su contenedor. Aquí ese contenedor es
        `va__hoja-lista`, una columna con `gap` donde van a ancho completo.
        Estaban en la rejilla de Bootstrap, o sea en tres columnas.
      */}
      {hojaVisible && (
        <Hoja
          eventos={eventosParaMapa}
          categoria={nombreDeCategoria}
          registrado={isAuthenticated}
          saliendo={hojaSaliendo}
          posicion={posicionHoja}
          onPosicion={moverHoja}
          onAbrirEvento={abrirFicha}
          onVerEnElMapa={(e) => setEnfoqueMapa({ evento: e })}
          onCerrar={() => setListaAbierta(false)}
          onReportar={() => openOverlay('reportIncident')}
        />
      )}

      {/*
        La ficha del evento: un panel que flota sobre el mapa y NO lo bloquea.
        Es la diferencia de fondo con `EventCard`, que era un modal — con la
        ficha abierta se puede seguir arrastrando el mapa, que es justo lo que
        quiere quien está mirando dónde cae un evento.
      */}
      {fichaVisible && enFicha && (
      <Ficha
        evento={enFicha}
        registrado={isAuthenticated}
        saliendo={fichaSaliendo}
        hojaAbierta={listaAbierta}
        guardado={fichaDatos.guardado}
        meGusta={fichaDatos.meGusta}
        voyAIr={fichaDatos.voyAIr}
        cuposDisponibles={fichaDatos.cupos}
        dijeronQueIran={fichaDatos.dijeronQueIran}
        resenas={resenas.resenas}
        notaDeResenas={resenas.nota}
        /*
         * La propia reseña se resuelve aquí y no en el componente: `Resenas`
         * «no sabe quién es nadie» —lo dice su comentario— y la recibe resuelta.
         * Con la lista ya en mano no hace falta pedir `/reviews/my`.
         */
        miResena={resenas.resenas.find((x) => x.user_id === user?.id) ?? null}
        onEnviarResena={enviarResena}
        avisoResena={avisoResena}
        comentarios={fichaDatos.comentarios}
        textoComentario={textoComentario}
        onTextoComentario={setTextoComentario}
        enviandoComentario={enviandoComentario}
        onEnviarComentario={enviarComentarioDeFicha}
        onGuardar={() => alternarEnFicha('saved/toggle', (d) => ({ guardado: d.user_saved }))}
        onMeGusta={() => alternarEnFicha('likes/toggle', (d) => ({ meGusta: d.action === 'liked' }))}
        onRsvp={() =>
          alternarEnFicha('attendance/toggle', (d) => ({
            voyAIr: d.usuario_dijo_que_iba,
            dijeronQueIran: d.dijeron_que_iran,
            cupos: d.cupos_disponibles,
          }))
        }
        onCentrarEnElMapa={() => setEnfoqueMapa({ evento: enFicha })}
        onReportar={() => openOverlay('reportIncident')}
        onCerrar={() => setEnFicha(null)}
        onEntrar={() => openOverlay('login')}
      />
      )}

      {/* Interruptor de comparación. Provisional: se va con el mapa viejo. */}
      <button
        type="button"
        onClick={alternarMapa}
        title="Alternar entre el mapa actual y el portado del prototipo"
        style={{
          position: 'fixed', bottom: 12, left: 12, zIndex: 'var(--ev-z-map-overlay)',
          padding: '6px 10px', borderRadius: 8, border: '1px solid #8888',
          background: mapaPortado ? '#1E3A8A' : '#fff',
          color: mapaPortado ? '#fff' : '#333',
          font: '500 12px/1 system-ui, sans-serif', cursor: 'pointer',
        }}
      >
        {mapaPortado ? 'mapa portado' : 'mapa actual'}
      </button>

      {/* Card de evento seleccionado */}
      <EventCard
        isOpen={activeOverlay === 'eventCard'}
        event={selectedEvent}
        onClose={closeOverlay}
        onRequireLogin={() => openOverlay('login')}
      />

      {/*
        Entrar y crear cuenta, en la pantalla del prototipo.

        Sustituye a `LoginModal` (107 líneas) y `RegisterModal` (363). No es un
        cambio de aspecto: el registro de antes levantaba la bandera de
        organizador y pedía los datos de la organización **después**, en otro
        modal y en otro momento — una vuelta de más para quien entró justamente a
        publicar. Aquí el casillero abre el paso 2 en el sitio.

        Va dentro del `aside` de la ficha porque en el prototipo entrar es **una
        capa más sobre el mapa**: es algo que se hace mientras miras Eventus, no un
        sitio al que te lleva. Y por eso mismo no puede coexistir con la ficha, así
        que comparte el mismo embudo de `activeOverlay`.
      */}
      {(activeOverlay === 'login' || activeOverlay === 'register') && (
        <aside className="va__ficha va__ficha--sola" aria-label="Entrar en Eventus">
          <Entrar
            paso={activeOverlay === 'register' && pasoDeEntrar === 'entrar' ? 'crear' : pasoDeEntrar}
            onPaso={(p) => {
              setErrorDeEntrar(null)
              setPasoDeEntrar(p)
              // El menú tiene dos puertas —«Iniciar sesión» y «Registrarse»— y
              // las dos abren esta misma pantalla. Al cambiar de paso desde
              // dentro hay que mover también el overlay, o «¿Ya tienes cuenta?»
              // no haría nada al haber entrado por «Registrarse».
              if (p === 'entrar') openOverlay('login')
              if (p === 'crear') openOverlay('register')
            }}
            onEntrar={entrarOCrear}
            onReportarAcceso={reportarAcceso}
            onCerrar={closeOverlay}
            error={errorDeEntrar}
            enviando={entrando}
          />
        </aside>
      )}

      {/*
        Los guardados como TIRA al pie del mapa, no como modal.
        Es el diseño del prototipo y su razón está escrita en `Guardados.jsx`:
        «una hoja alta tapa el mapa, y estos ya los elegiste tú — lo que falta
        por decidir es a cuál vas, y eso se decide mirando dónde están».

        Se pierde el filtro por categoría que tenía el modal. Es la contrapartida
        de la tira: se recorre en horizontal y se ven todos, así que con pocos
        guardados el filtro no aporta. Si con muchos molesta, se le añade.

        `SavedEvents.jsx` se queda en el repositorio sin usar por si hay que
        volver, y se retira junto con `MapComponent`.
      */}
      {activeOverlay === 'savedEvents' && (
        /*
          El `<section className="va__guardados">` es del prototipo y no es
          decoración: **es lo que coloca la tira**. `Guardados.jsx` no tiene
          posición propia —igual que `.ev-card` no tiene ancho propio—, y sin
          este envoltorio la tira caía en el flujo normal del documento en vez
          de en el borde inferior sobre el mapa.

          Es el mismo error que tenían las tarjetas dentro de la rejilla de
          Bootstrap: el componente portado era el correcto y su contenedor no.
        */
        <section className="va__guardados" aria-label="Eventos guardados">
        <Guardados
          eventos={guardados}
          onAbrir={abrirFicha}
          onVerEnElMapa={(e) => {
            /*
             * `MapaEventos` espera `{ evento }`, no coordenadas: lee
             * `enfoque.evento.latitude/longitude` (línea 479) y hace un `easeTo`
             * que **nunca aleja** —«la orden es acércame a esto»—.
             *
             * Lo comprobé leyendo el componente porque mi primera versión pasaba
             * `{ lat, lng }` y habría sido un botón que no hace nada: el efecto
             * sale por `if (!evento) return` sin un solo error en consola.
             *
             * El objeto se recrea aunque sea el mismo evento, para que pulsar dos
             * veces vuelva a encuadrar: con la misma referencia, el efecto no se
             * dispararía la segunda vez.
             */
            setEnfoqueMapa({ evento: e })
            // Cerrar la tira: si no, tapa justo el punto al que se acaba de ir.
            closeOverlay()
          }}
          onCerrar={closeOverlay}
          onExplorar={closeOverlay}
        />
        </section>
      )}

      <ProfileModal
        isOpen={activeOverlay === 'profile'}
        onClose={closeOverlay}
      />

      <CreateEventModal
        isOpen={activeOverlay === 'createEvent'}
        onClose={closeOverlay}
        onEventCreated={loadInitialData}
        categories={categories}
      />

      <MyEventsPage
        isOpen={activeOverlay === 'myEvents'}
        onClose={closeOverlay}
        categories={categories}
        onEventsChanged={loadInitialData}
      />

      {/*
        Soporte, en la pantalla del prototipo. Sustituye a `ReportIncidentModal`.

        Es la misma pantalla para reportar y para consultar lo reportado, y eso es
        una decisión: quien vuelve a soporte casi siempre viene a ver qué pasó con
        lo de la otra vez, no a abrir otro. Con dos pantallas, la segunda pregunta
        no tenía dónde hacerse.

        `evento` sale de la ficha abierta. Es lo que hace el reporte localizable —
        sin él la bandeja recibe «hay un evento raro» y alguien tiene que adivinar
        cuál—, y por eso el `event_id` viaja hasta la tabla.
      */}
      {activeOverlay === 'reportIncident' && (
        <aside className="va__ficha va__ficha--sola" aria-label="Soporte">
          <Soporte
            tickets={misTickets}
            evento={enFicha}
            onEnviar={enviarTicket}
            onCerrar={closeOverlay}
          />
        </aside>
      )}

      <AdminPanel
        isOpen={activeOverlay === 'adminPanel'}
        onClose={closeOverlay}
      />
    </div>
  )
}

export default App
