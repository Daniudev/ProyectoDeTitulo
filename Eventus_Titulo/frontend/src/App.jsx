import { useState, useEffect, useMemo, useRef, useCallback } from 'react'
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
import MapaPortado from './mapa/MapaPortado'
import {
  aspectosDeResenas, CrearEvento, distanciaKm, EvaluacionEvento, Guardados, haceCuanto,
  CalendarioLugar, PanelOrganizador, ParaTi, paraTi, pedirResenasDeZona, pedirSpots, PerfilAsistente,
  PerfilOrganizador, preguntasRepetidas, Spots, yaPaso,
} from './eventos'
import { ASOMO, BarraDeControles, Ficha, Hoja, MenuLateral, VENTANAS } from './carcasa'
import { useEsCompacta } from './carcasa/ayudantes'
import { useUbicacion } from './ui/useUbicacion'
import Entrar from './cuenta/Entrar'
import Soporte from './soporte/Soporte'
import CambiarClave from './cuenta/CambiarClave'
import EditarDatos from './cuenta/EditarDatos'
import { CRECER_DE_PAGO, CRECER_GRATIS, Planes, Promocionar } from './crecer'
import { Comprobante, irAWebpay, leerRetorno, limpiarRetorno, urlDeRetorno } from './pagos'
import ConfirmModal from './components/ConfirmModal'
import {
  comentariosParaElPrototipo, conOrigen, paraElMapa, resenasParaElPrototipo,
  unoParaElPrototipo,
} from './mapa/adaptador'
import { registrarIconos } from './mapa/categorias'
import SavedEvents from './components/SavedEvents'
import MyEventsPage from './components/MyEventsPage'

// Contexto
import { useAuth } from './context/AuthContext'
import { useTheme } from './ui/useTheme'
import { useSalida } from './ui/useSalida'
import { API_BASE } from './config'
import { Cargando, Logo } from './marca'

/**
 * La tira de vuelta, encima de la cabecera de una capa.
 *
 * Es la misma pieza —y la misma clase— que la vuelta al punto compartido de la
 * ficha, con su razonamiento ya escrito allí: **la ✕ cierra, que es «ya está», no
 * «llévame un paso atrás»**, y para lo segundo está esto. Va arriba y no en el pie
 * porque es navegación, no una acción sobre lo que la capa contiene.
 *
 * Vive aquí, una vez, y no dentro de cada pantalla: las capas ya comparten
 * contenedor, así que ninguna necesita saber de dónde vino ni cambiar su firma.
 *
 * Y **fuera de `App`**, que es donde estaba primero y era un error: un componente
 * declarado dentro de otro es un tipo nuevo en cada render, así que React desmonta
 * y vuelve a montar el botón cada vez. Con un botón sin estado el daño es
 * pequeño pero real — quien lo tenga enfocado pierde el foco sin haber hecho nada.
 */
const VueltaAlMenu = ({ visible, onVolver }) =>
  visible ? (
    <button type="button" className="va__ficha-volver" onClick={onVolver}>
      <i className="bi bi-chevron-left" aria-hidden="true" />
      Volver al menú
    </button>
  ) : null

function App() {
  // Contexto de autenticación
  const {
    user, isAuthenticated, sesionCaducada, limpiarSesionCaducada, logout,
    authenticatedFetch, login, register, becomeOrganizer, actualizarMisDatos,
    recargarUsuario,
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
   * `enFicha` es el evento abierto. Sustituyó a `selectedEvent` y a `EventCard`,
   * que era el modal: con la ficha, el mapa sigue vivo detrás.
   */
  const [listaAbierta, setListaAbierta] = useState(false)
  const [enFicha, setEnFicha] = useState(null)

  /*
   * La posición de la hoja vive aquí y no dentro de `Hoja`, igual que en el
   * prototipo. Ver la nota de `Hoja.jsx`: quien la mueve casi nunca es el asa.
   */
  /*
   * El punto compartido que se está mirando, y si su panel está a la vista.
   *
   * Son **dos cosas distintas y hacen falta las dos**, y esto es del prototipo.
   * El grupo se recuerda mientras estás dentro de él aunque su panel no se vea:
   * es lo que permite volver en vez de tener que buscar el racimo otra vez. Y el
   * panel se esconde en dos situaciones que no son «ya no hay grupo»: cuando lo
   * releva la ficha de uno de sus eventos, y cuando has pedido ver el punto en el
   * mapa y taparlo sería contradecir lo que acabas de pedir.
   *
   * Derivarlo de `enFicha` no basta: al centrar un evento en un celular la ficha
   * se cierra, y el panel reaparecería encima del mapa justo entonces.
   */
  const [grupo, setGrupo] = useState(null)
  const [panelDeGrupo, setPanelDeGrupo] = useState(false)

  /*
   * El evento al que se centró el mapa con la ficha ya cerrada.
   *
   * Sin esto, en un celular, cerrar la ficha apagaría el marcador que se acaba de
   * señalar — o sea que «llévame ahí» dejaba de decir dónde era «ahí».
   */
  const [resaltado, setResaltado] = useState(null)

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

  /*
   * El **evento**, no un booleano.
   *
   * Con `Boolean(enFicha)` el gancho retenía un `true` mientras la ficha se iba,
   * pero el render de abajo pedía además `enFicha` para poder pasar `evento`, y
   * ese ya era nulo: la condición caía en el mismo fotograma y la ficha se
   * desmontaba antes de animarse. O sea que la salida estaba cableada
   * —`saliendo={fichaSaliendo}`— y no se veía nunca. Reteniendo el objeto hay
   * qué pintar durante esos 200 ms, que es lo que el gancho vino a resolver.
   */
  const { valor: fichaVisible, saliendo: fichaSaliendo } = useSalida(enFicha, {
    /*
     * Cerrar sí se anima; que te releven, no.
     *
     * Desplegar la hoja en un celular y abrir el panel de un punto **no cierran**
     * la ficha: la relevan. Las dos superficies quieren la misma pantalla, y
     * `moverHoja` y `abrirGrupo` sueltan `enFicha` en el mismo lote en que colocan
     * a quien toma el relevo.
     *
     * Con la salida animada, esos 200 ms se veían como la ficha desvaneciéndose
     * **por encima** de la hoja que subía —va un `z-index` por delante—, o sea dos
     * movimientos peleándose en los mismos píxeles. Lo cazó Daniel el 10 de
     * septiembre de 2026: «se ve raro cómo toma el protagonismo». Es la misma
     * razón por la que `paraTiPuesta` lleva su propio `animar`, unas líneas abajo.
     *
     * Soltándola de golpe, la hoja sube sola y limpia. La ✕ de la ficha sigue
     * animándose, que es cuando cerrar es cerrar de verdad.
     */
    animar: !panelDeGrupo && !(esCompacta && posicionHoja === 'maxima'),
  })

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

  /*
   * Un grupo deja de valer cuando sus eventos dejan de estar en el mapa: eso pasa
   * al cambiar de categoría o de ventana, **no al acercarse**.
   *
   * La diferencia importa y era el origen de un error en el prototipo. Centrar un
   * evento sube el zoom a 16.5 y `clusterMaxZoom` es 15, así que el racimo se
   * deshace; cuando el grupo se soltaba por eso, la vuelta al grupo desde la
   * ficha se quedaba sin destino y no hacía más que cerrar la ficha. Un grupo no
   * es un racimo dibujado, es la lista de lo que hay en un punto, y eso no cambia
   * con el zoom.
   */
  useEffect(() => {
    if (!grupo) return
    const enElMapa = new Set(eventosParaMapa.map((e) => e.id))
    if (grupo.eventos?.some((e) => enElMapa.has(e.id))) return
    setGrupo(null)
    setPanelDeGrupo(false)
  }, [eventosParaMapa, grupo])

  /**
   * Abrir el panel de un punto compartido.
   *
   * `conPanel` en falso es lo que usa el abanico de una pila: el punto queda
   * registrado —para que las fichas de sus eventos traigan la vuelta— pero sin
   * sacar el panel, porque los eventos ya están a la vista separados en el mapa.
   */
  const abrirGrupo = (g, { conPanel = true } = {}) => {
    setGrupo(g)
    setPanelDeGrupo(Boolean(g) && conPanel)
    if (!g || !conPanel) return
    setEnFicha(null)
    // Misma regla que en `moverHoja`: en un celular el panel del punto también
    // quedaría por detrás de la hoja desplegada, así que ésta se recoge.
    if (esCompacta) setPosicionHoja('minima')
  }

  /**
   * Volver del evento al punto compartido.
   *
   * Se cierra la ficha y vuelve el panel, con el evento que venías de ver
   * resaltado: el panel es el índice del punto, y decir «este ya lo miraste» es
   * la mitad de su utilidad.
   */
  const volverAlGrupo = () => {
    setResaltado(enFicha)
    setEnFicha(null)
    setPanelDeGrupo(true)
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
    // Con una búsqueda interpretada, la fila de categorías cambia **solo** la
    // categoría: la comuna, la fecha y el precio siguen puestos. Es donde se corrige
    // al clasificador cuando leyó mal, y corregirlo no debería borrar lo demás.
    if (interpretacion) {
      const otra = {
        ...interpretacion,
        categoria: id ? { id, nombre, confianza: null } : null,
      }
      setInterpretacion(otra)
      buscarInterpretado(otra)
      return
    }
    handleSearch(searchQuery, id, ventanaDias)
  }

  /*
   * El buscador: una sola búsqueda, que interpreta lo escrito.
   *
   * Hubo un botón ✨ aparte para «buscar con IA», y Daniel lo descartó: dos botones
   * que buscan distinto obligan a elegir entre dos cosas que quien busca no tiene
   * por qué distinguir. Ahora Enter y la lupa hacen lo mismo: se interpreta la frase
   * en el servidor —categoría por el clasificador; comuna, fecha y gratis por
   * reglas— y cada cosa reconocida se aplica como filtro de la búsqueda de siempre.
   *
   * Si no se reconoce nada, se busca el texto tal cual, como antes. Es lo que hace
   * que buscar un evento por su nombre siga funcionando: «Noche de Bandas
   * Emergentes» no tiene comuna ni fecha, y filtrar por la categoría que el modelo
   * adivine podría esconderlo.
   *
   * Los filtros se enseñan como chips que se quitan uno por uno: un modelo que
   * acierta dos de cada tres veces no puede filtrar a escondidas.
   */
  const [interpretacion, setInterpretacion] = useState(null)
  const [avisoSinResultados, setAvisoSinResultados] = useState(null)

  // El aviso se va solo: es información, no una pregunta que haya que contestar.
  useEffect(() => {
    if (!avisoSinResultados) return undefined
    const t = setTimeout(() => setAvisoSinResultados(null), 4500)
    return () => clearTimeout(t)
  }, [avisoSinResultados])

  /*
   * Las palabras que filtran: las que sobran de la frase, **solo si no hubo
   * categoría**. Con categoría sobran justo las palabras de las que salió
   * («conciertos» → Música), y buscarlas en el nombre escondería todo lo que no se
   * llame así. Sin categoría son lo único que dice qué se busca: sin ellas, «feria
   * de las pulgas el lunes» devolvía todo lo del lunes, que es peor que un «no hay».
   */
  const palabrasQueFiltran = (interp) =>
    interp.categoria || interp.sinPalabras ? [] : (interp.terminos_libres ?? [])

  const describir = (interp) =>
    [
      interp.categoria && `de ${interp.categoria.nombre}`,
      palabrasQueFiltran(interp).length > 0 && `con «${palabrasQueFiltran(interp).join(' ')}»`,
      interp.gratis && 'gratis',
      interp.precio_max && `hasta $${interp.precio_max.toLocaleString('es-CL')}`,
      interp.cuando,
      interp.comuna && `en ${interp.comuna}`,
    ]
      .filter(Boolean)
      .join(' ')

  const buscarInterpretado = async (interp) => {
    const params = new URLSearchParams()
    if (interp.categoria?.id) params.append('category_id', interp.categoria.id)
    if (interp.comuna) params.append('location', interp.comuna)
    if (interp.gratis) params.append('gratis', 'true')
    if (interp.precio_max) params.append('precio_max', String(interp.precio_max))
    const palabras = palabrasQueFiltran(interp)
    if (palabras.length > 0) params.append('terminos', palabras.join(' '))
    if (interp.desde && interp.hasta) {
      params.append('date_from', interp.desde)
      params.append('date_to', interp.hasta)
    } else {
      params.append('ventana_dias', String(ventanaDias))
    }
    params.append('limit', '500')
    setBuscando(true)
    try {
      const response = await axios.get(`${API_BASE}/events/?${params}`)
      /*
       * La red de seguridad de las palabras sueltas. Si con ellas no sale nada pero
       * sin ellas sí, se enseña lo demás y se avisa. Una palabra que no está en
       * ningún nombre —«pulgas», «polola»— no puede vaciar un mapa que tiene lo que
       * se pidió con todo lo demás.
       */
      if (response.data.length === 0 && palabras.length > 0) {
        const sinPalabras = { ...interp, sinPalabras: true }
        params.delete('terminos')
        const segunda = await axios.get(`${API_BASE}/events/?${params}`)
        if (segunda.data.length > 0) {
          setInterpretacion(sinPalabras)
          setEvents(segunda.data)
          setAvisoSinResultados({
            titulo: `Nada con «${palabras.join(' ')}»`,
            ayuda: describir(sinPalabras)
              ? `Te mostramos lo demás: eventos ${describir(sinPalabras)}.`
              : 'Te mostramos los demás eventos de la ventana.',
          })
          return
        }
      }
      setEvents(response.data)
      if (response.data.length === 0) {
        setAvisoSinResultados({
          titulo: `No hay eventos ${describir(interp)}`.trim(),
          ayuda: 'Quita un filtro para ver más.',
        })
      }
    } catch (error) {
      console.error('❌ Error en la búsqueda:', error)
    } finally {
      setBuscando(false)
    }
  }

  const buscar = async () => {
    const consulta = searchQuery.trim()
    setAvisoSinResultados(null)
    if (!consulta) {
      setInterpretacion(null)
      handleSearch('', selectedCategory, ventanaDias)
      return
    }
    /*
     * Primero, ¿es el nombre de un evento? Si la frase tiene dos palabras o más y
     * algún evento la lleva en el nombre, se enseña ese evento y no se interpreta.
     * Lo destapó probarlo: «Noche de Bandas Emergentes» se leía como «Música» y salían
     * los diecinueve conciertos en vez del que se buscaba. Un nombre exacto pesa más
     * que cualquier adivinanza. Con una sola palabra no se aplica: quien escribe
     * «teatro» pide un tipo de panorama, no el evento que se llama así.
     */
    const plano = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    if (consulta.split(/\s+/).length >= 2) {
      const literales = await handleSearch(consulta, '', ventanaDias)
      const porNombre = (literales ?? []).filter((e) => plano(e.name).includes(plano(consulta)))
      if (porNombre.length > 0) {
        setInterpretacion(null)
        setSelectedCategory('')
        setEvents(porNombre)
        return
      }
    }

    let interp = null
    try {
      const { data } = await axios.get(`${API_BASE}/search/interpretar`, { params: { q: consulta } })
      interp = data
    } catch (error) {
      // Sin interpretación se busca el texto: el buscador de siempre no depende de
      // que el modelo esté cargado ni de que la ruta conteste.
      console.error('❌ No se pudo interpretar la búsqueda:', error)
    }
    const reconocio =
      interp &&
      (interp.categoria ||
        interp.comuna ||
        interp.cuando ||
        interp.gratis ||
        interp.precio_max ||
        palabrasQueFiltran(interp).length > 0)
    if (reconocio) {
      setInterpretacion(interp)
      setSelectedCategory(interp.categoria?.id ?? '')
      await buscarInterpretado(interp)
      return
    }
    setInterpretacion(null)
    const encontrados = await handleSearch(consulta, selectedCategory, ventanaDias)
    if (encontrados && encontrados.length === 0) {
      setAvisoSinResultados({
        titulo: `No encontramos eventos para «${consulta}»`,
        ayuda: 'Prueba con otras palabras o con otra ventana de fechas.',
      })
    }
  }

  // Quitar un chip es rehacer la búsqueda sin esa parte de la interpretación.
  const quitarDeLaInterpretacion = (parte) => {
    const sin = { ...interpretacion }
    if (parte === 'categoria') {
      sin.categoria = null
      setSelectedCategory('')
    }
    if (parte === 'comuna') sin.comuna = null
    if (parte === 'gratis') sin.gratis = false
    if (parte === 'terminos') sin.sinPalabras = true
    if (parte === 'precio') sin.precio_max = null
    if (parte === 'cuando') {
      sin.cuando = null
      sin.desde = null
      sin.hasta = null
    }
    const queda =
      sin.categoria ||
      sin.comuna ||
      sin.gratis ||
      sin.precio_max ||
      sin.cuando ||
      palabrasQueFiltran(sin).length > 0
    setInterpretacion(queda ? sin : null)
    buscarInterpretado(sin)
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
  /*
   * El recomendador de la apertura.
   *
   * `intereses` son las categorías de lo que esta persona ha dado me gusta,
   * guardado o dicho que iría — las deduce el backend en
   * `GET /api/users/me/intereses`, no hay ninguna pantalla donde elegirlas.
   *
   * `paraTiCerrado` es lo que hace que salga **una vez por sesión**: es una de
   * las tres cosas que mantienen aceptable una tarjeta que es publicidad, junto
   * con que no bloquee el mapa y que exija coincidir.
   */
  const [intereses, setIntereses] = useState([])
  const [paraTiCerrado, setParaTiCerrado] = useState(false)
  const { ubicacion, pedir: pedirUbicacion } = useUbicacion()

  /*
   * La pantalla de promocionar: los eventos propios por delante, y qué está
   * pasando con cada uno.
   *
   * `estadosDePromo` y `avisosDePromo` van **por id de evento** y no como un
   * estado único, porque la pantalla enseña varios eventos a la vez: un
   * «guardando» global pondría todos los botones a girar por pulsar uno, y un
   * aviso global pegaría el 402 de un evento debajo de otro.
   */
  /*
   * El formulario de crear y editar. `editando` es el evento o `null`.
   *
   * **Es el mismo formulario para las dos cosas**, y eso es la corrección de
   * fondo: aquí había `CreateEventModal` y `EditEventModal` por separado, que es
   * cómo dos formularios del mismo dato acaban validando distinto — se arregla un
   * mínimo en uno, nadie se acuerda del otro, y el evento editado admite lo que
   * el creado rechaza. Ahora hay una sola composición y una sola descomposición.
   */
  const [editando, setEditando] = useState(null)
  const [avisoDeCrear, setAvisoDeCrear] = useState(null)
  const [guardandoEvento, setGuardandoEvento] = useState(false)
  // A qué lugar se pide llevar el mapa desde el paso «Dónde», y el pin propuesto.
  const [pinPropuesto, setPinPropuesto] = useState(null)

  /*
   * Las imágenes del evento que se está editando, con su cupo.
   *
   * El límite lo dice el backend y no se calcula aquí: depende del plan de la
   * cuenta y de si el evento está promocionado, y tener dos copias de esa regla
   * es tenerlas contradiciéndose el día que el precio cambie. Por eso
   * `GET /api/events/{id}/imagenes` devuelve `limite` junto con la lista.
   */
  const [imagenes, setImagenes] = useState({ imagenes: [], limite: 1 })
  // Los permisos del evento en edición, y qué pasa al entregarlo.
  const [documentos, setDocumentos] = useState([])
  const [subiendoDocumento, setSubiendoDocumento] = useState(false)
  const [avisoDeDocumento, setAvisoDeDocumento] = useState(null)
  const [avisoDeRevision, setAvisoDeRevision] = useState(null)
  // La cola de revisión del administrador.
  const [subiendoImagen, setSubiendoImagen] = useState(false)
  const [avisoDeImagen, setAvisoDeImagen] = useState(null)

  const [misEventos, setMisEventos] = useState([])
  // Las cifras del panel del organizador. `resumenOrg.detalle` trae una fila por
  // evento con sus crudos, así que la lista no pide una petición por fila.
  const [resumenOrg, setResumenOrg] = useState(null)
  const [brecha, setBrecha] = useState([])
  const [seccionDelPanel, setSeccionDelPanel] = useState('eventos')
  /*
   * El evento cuya evaluación se está mirando, con todo lo que hace falta para
   * pintarla. `null` cuando no hay ninguna abierta.
   *
   * Va en un estado propio y no en `activeOverlay` porque **se abre encima del
   * panel y vuelve a él**: es un nivel más abajo, no otra capa hermana.
   */
  const [evaluando, setEvaluando] = useState(null)
  // Los guardados y las asistencias que pinta el perfil de quien asiste.
  const [misGuardados, setMisGuardados] = useState([])
  const [misAsistencias, setMisAsistencias] = useState({ voyAIr: [], fui: [] })
  // Las reseñas del organizador, para su perfil público.
  const [resenasDelOrganizador, setResenasDelOrganizador] = useState([])
  // El cambio de contraseña, encima del perfil: se llega desde ahí y vuelve ahí.
  // El calendario de un recinto: qué más pasa ahí. `null` cuando no hay ninguno.
  // El catálogo de planes. Se pide una vez y se guarda: los precios no cambian
  // mientras alguien mira la pantalla.
  const [planes, setPlanes] = useState([])
  const [calendarioDe, setCalendarioDe] = useState(null)
  const [cambiandoClave, setCambiandoClave] = useState(false)
  const [avisoDeClave, setAvisoDeClave] = useState(null)
  const [cambiandoLaClave, setCambiandoLaClave] = useState(false)
  // Editar los datos de la cuenta, encima del perfil igual que la contraseña:
  // se llega desde ahí y cerrarlo tiene que devolver ahí, no al mapa.
  const [editandoDatos, setEditandoDatos] = useState(false)
  const [avisoDeDatos, setAvisoDeDatos] = useState(null)
  const [guardandoDatos, setGuardandoDatos] = useState(false)
  // Mis comentarios, para el bloque del perfil. Vacío sin sesión.
  const [misComentarios, setMisComentarios] = useState([])
  /*
   * Los archivos elegidos **antes de que el evento exista**.
   *
   * Se suben contra `POST /events/{id}/…`, así que hasta que hay `id` no pueden
   * viajar. Antes eso se resolvía haciendo esperar a la persona —crear, salir,
   * volver a entrar, adjuntar, ir a «Mis eventos» a enviar— y era el viaje de
   * más que Daniel señaló el 11 de septiembre de 2026. Ahora esperan aquí y
   * viajan todos al pulsar «Enviar a revisión».
   *
   * Si se abandona el formulario, esto se tira y **no se creó nada**: un
   * borrador dejó de ser un sitio donde viven eventos.
   */
  const [nuevasImagenes, setNuevasImagenes] = useState([])
  const [nuevoDocumento, setNuevoDocumento] = useState(null)
  // Si la capa abierta se abrió desde el menú. Ver `openOverlay`.
  const [vengoDelMenu, setVengoDelMenu] = useState(false)
  const [estadosDePromo, setEstadosDePromo] = useState({})
  const [avisosDePromo, setAvisosDePromo] = useState({})
  // Los eventos que recibieron el 402 al promocionar: ya se pueden pagar.
  const [porPagar, setPorPagar] = useState({})
  /*
   * La pasarela. `comprobante` es lo que se enseña al volver de Webpay —`{
   * cargando }` mientras se confirma, `{ error }` si no se pudo, o el comprobante
   * del servidor—; `cupo` es lo que el plan deja publicar, para avisarlo al
   * entrar a crear; los otros dos, lo que está en vuelo en Planes.
   */
  const [comprobante, setComprobante] = useState(null)
  const [cupo, setCupo] = useState(null)
  const [pagandoCupo, setPagandoCupo] = useState(false)
  const [contratandoPlan, setContratandoPlan] = useState(false)
  const [avisoDePlan, setAvisoDePlan] = useState(null)
  const retornoAtendido = useRef(false)

  // Los tickets de quien mira, para la segunda mitad de la pantalla de soporte.
  const [misTickets, setMisTickets] = useState([])

  const [pasoDeEntrar, setPasoDeEntrar] = useState('entrar')
  const [errorDeEntrar, setErrorDeEntrar] = useState(null)
  const [entrando, setEntrando] = useState(false)

  // Overlay activo: solo uno puede estar abierto a la vez (menú, tarjeta de
  // evento o cualquiera de los modales). Abrir uno cierra automáticamente
  // cualquier otro que estuviera abierto.
  const [activeOverlay, setActiveOverlay] = useState(null)

  /*
   * «Dónde publicar»: el modo del recomendador de zonas.
   *
   * No es un overlay sino un **modo del mapa**: el mapa deja de contestar «qué
   * puedo hacer» y pasa a contestar «dónde pongo esto», con las celdas al fondo
   * y los candidatos encima. Por eso tiene su propio estado y no entra por
   * `openOverlay`, que tapa el mapa.
   */
  const [spotsAbierto, setSpotsAbierto] = useState(false)
  const [franjaSpots, setFranjaSpots] = useState(null)
  const [fechaSpots, setFechaSpots] = useState(null)
  const [escalaSpots, setEscalaSpots] = useState('mediano')
  const [verElAnoSpots, setVerElAnoSpots] = useState(false)
  const [spotElegido, setSpotElegido] = useState(null)
  const [resultadoSpots, setResultadoSpots] = useState(null)
  const [cargandoSpots, setCargandoSpots] = useState(false)
  const [errorSpots, setErrorSpots] = useState(null)
  /*
   * «Dónde publicar» es del plan Productora (decisión de Daniel del 9 de
   * noviembre de 2026). Sin el plan, la tarjeta ofrece el plan en vez del
   * formulario.
   *
   * Quien decide es el servidor, por dos vías: el catálogo dice qué trae cada
   * plan —así la invitación sale al tiro, sin enseñar antes un formulario que va
   * a contestar que no— y, si aun así el recomendador contesta 402, manda el
   * 402. Ninguna de las dos escribe aquí el nombre de un plan.
   */
  const [spotsSinPlan, setSpotsSinPlan] = useState(false)
  const sinRecomendador =
    spotsSinPlan ||
    planes.find((p) => p.clave === (user?.plan ?? 'gratis'))?.recomendador === false
  /*
   * Cuánto mapa tapa la tarjeta de «dónde publicar», en píxeles y por qué lado.
   *
   * La tarjeta deja el mapa a la vista solo si el mapa sabe dónde está: sin
   * esta cifra encuadraba los candidatos en la pantalla entera y la zona 3
   * podía quedar justo debajo de la tarjeta que la explica. Se mide en vivo
   * porque cambia de alto entre la lista y el detalle, y de lado entre el
   * móvil (abajo) y el escritorio (a la izquierda).
   */
  const [tapadoPorSpots, setTapadoPorSpots] = useState(null)
  const observadorSpots = useRef(null)
  // Con `useCallback`: un ref que es función nueva en cada render se suelta y
  // se vuelve a poner cada vez, y como medir cambia el estado, no para nunca.
  const medirSpots = useCallback((nodo) => {
    observadorSpots.current?.disconnect()
    observadorSpots.current = null
    if (!nodo) {
      setTapadoPorSpots(null)
      return
    }
    const medir = () => {
      const caja = nodo.getBoundingClientRect()
      const padre = nodo.offsetParent?.getBoundingClientRect()
      if (!padre) return
      const alCostado = caja.width < padre.width * 0.6 && caja.left - padre.left < 40
      const nuevo = alCostado
        ? { abajo: 0, izquierda: Math.round(caja.right - padre.left) }
        : { abajo: Math.round(padre.bottom - caja.top), izquierda: 0 }
      setTapadoPorSpots((actual) =>
        actual?.abajo === nuevo.abajo && actual?.izquierda === nuevo.izquierda ? actual : nuevo,
      )
    }
    observadorSpots.current = new ResizeObserver(medir)
    observadorSpots.current.observe(nodo)
    medir()
  }, [])
  const [resenasDeLaZona, setResenasDeLaZona] = useState(null)
  const [cargandoResenas, setCargandoResenas] = useState(false)
  /*
   * Abrir una capa, recordando **si se llegó desde el menú**.
   *
   * La procedencia no es un capricho: es lo que decide si la capa enseña «Volver
   * al menú». Sin ella, soporte abierto desde la ficha de un evento ofrecería
   * volver a un sitio en el que nunca estuviste.
   */
  const openOverlay = (name, desdeMenu = false) => {
    setActiveOverlay(name)
    setVengoDelMenu(desdeMenu)
  }
  const closeOverlay = () => {
    setActiveOverlay(null)
    setVengoDelMenu(false)
  }

  /*
   * ==========================================================================
   * Una sola tarjeta en pantalla
   * ==========================================================================
   *
   * Cinco estados sueltos —`enFicha`, `activeOverlay`, `calendarioDe`,
   * `cambiandoClave` y `evaluando`— pintan cada uno un `.va__ficha`, todos en la
   * misma posición absoluta y con el mismo `z-index`. Ninguno sabía de los otros,
   * así que abrir un evento y luego ir al menú → Perfil dejaba las dos montadas,
   * una tapando a la otra. En un celular, donde la tarjeta ocupa el ancho entero,
   * se veían los bordes de la de abajo asomando y no había forma de saber cuántas
   * había abiertas. Lo cazó Daniel el 10 de septiembre de 2026 mirando la app en
   * el modo móvil de las herramientas del navegador.
   *
   * La regla, en una línea: **se pinta la de más arriba y ninguna más.**
   *
   * ------------------------------------------------------------------------
   * Ocultar no es cerrar, y la diferencia es el camino de vuelta
   * ------------------------------------------------------------------------
   * La de debajo **no se destruye**: su estado sigue vivo y vuelve a pintarse en
   * cuanto la de arriba se va. Es lo que sostiene los dos apilamientos que son
   * deliberados —el calendario del recinto sobre la ficha, y cambiar la
   * contraseña sobre el perfil—: cerrarlas de verdad dejaría al usuario en el
   * mapa en vez de devolverlo de donde vino.
   *
   * ------------------------------------------------------------------------
   * El relevo no se anima, y aquí eso sale gratis
   * ------------------------------------------------------------------------
   * Cuando una tarjeta tapa a otra, la de abajo desaparece **en el mismo
   * fotograma**, sin desvanecerse. Es la doctrina que `useSalida` ya tiene
   * escrita: dos contenidos distintos fundiéndose en los mismos píxeles no se
   * lee como una transición, se lee como un fallo de pintado. La de arriba
   * estrena su animación de entrada y tapa el hueco.
   *
   * Lo que sí se anima es **cerrar**: al irse la de arriba, la de abajo vuelve a
   * montarse y entra con `va-ficha-entra`, y la ficha del evento ahora se va con
   * `va-ficha-sale` de verdad (ver la nota de `fichaVisible`).
   *
   * El orden es de arriba abajo. `activeOverlay` va por debajo del calendario y
   * de cambiar clave porque las dos se abren *desde* una capa y vuelven a ella.
   */
  /*
   * Cada capa se retiene mientras se va, como ya hacían la hoja y la ficha.
   * Cerrar una tarjeta era un corte seco: `useSalida` solo lo usaban tres
   * superficies y las diez de `activeOverlay` desaparecían en un fotograma.
   *
   * Y se retienen **también para el reparto de aquí abajo**: mientras una capa
   * se está yendo sigue contando como la de encima, así la de debajo no
   * reaparece a media salida. Es lo que hace que cerrar el calendario devuelva
   * la ficha *después* y no *durante* — dos contenidos distintos en los mismos
   * píxeles es justo lo que `useSalida` documenta como un fallo de pintado.
   */
  const capaDeOverlay =
    (activeOverlay && activeOverlay !== 'sideMenu' ? activeOverlay : null) ??
    (editando ? 'createEvent' : null)
  const { valor: overlayPuesto, saliendo: overlaySaliendo } = useSalida(capaDeOverlay)
  const { valor: calendarioVisible, saliendo: calendarioSaliendo } = useSalida(calendarioDe)
  const { valor: claveVisible, saliendo: claveSaliendo } = useSalida(cambiandoClave)
  const { valor: datosVisible, saliendo: datosSaliendo } = useSalida(editandoDatos)
  const { valor: evaluacionVisible, saliendo: evaluacionSaliendo } = useSalida(evaluando)
  const { valor: spotsVisible, saliendo: spotsSaliendo } = useSalida(spotsAbierto)

  /** La clase de una tarjeta, con la de salida puesta cuando toca. */
  const claseDeFicha = (saliendo) =>
    `va__ficha va__ficha--sola${saliendo ? ' va__ficha--saliendo' : ''}`

  const ORDEN_DE_LAS_CAPAS = [
    // Las dos de la cuenta van arriba del todo y empatadas: las dos se abren
    // desde el perfil y las dos vuelven a él. No pueden coincidir —se llega a
    // cada una por su botón— así que el orden entre ellas no llega a usarse.
    ['cambiandoClave', () => Boolean(claveVisible)],
    ['editandoDatos', () => Boolean(datosVisible)],
    ['evaluando', () => Boolean(evaluacionVisible)],
    ['calendario', () => Boolean(calendarioVisible)],
    // El menú lateral es un cajón que entra por el borde, no una tarjeta sobre
    // el mapa: no compite por el mismo sitio y por eso no entra en el reparto.
    ['overlay', () => Boolean(overlayPuesto)],
    /*
     * «Dónde publicar» va por debajo de los overlays y por encima de la ficha:
     * crear un evento desde dentro del modo tiene que tapar el modo, y abrir la
     * ficha de un evento cualquiera no.
     */
    ['spots', () => Boolean(spotsVisible)],
    /*
     * La hoja **no entra en el reparto**, y se intentó: mientras se arrastraba,
     * pasado el punto de anclaje, se descartaba la ficha. Funcionaba y se sentía
     * como un imán a media pantalla — el `setState` desmontaba el árbol de la
     * ficha en mitad del gesto y el dedo notaba el tirón. Ahora el relevo es
     * continuo y va por CSS, sin pasar por React: ver `--va-relevo` en `Hoja.jsx`.
     */
    ['ficha', () => Boolean(fichaVisible)],
  ]

  /** El nombre de la capa que manda ahora mismo, o `null` si no hay ninguna. */
  const laDeArriba = ORDEN_DE_LAS_CAPAS.find(([, hayAlguna]) => hayAlguna())?.[0] ?? null

  /** ¿Le toca pintarse a esta capa? Solo si es la de más arriba. */
  const capaEnCima = (cual) => laDeArriba === cual

  /*
   * `activeOverlay`, pero **solo cuando a su grupo le toca pintarse**. Las capas
   * de abajo comparan contra esto en vez de contra `activeOverlay`, así que basta
   * cambiar la comparación y ninguna necesita saber quién más hay abierto.
   *
   * `editando` se traduce a `createEvent` porque abre ese mismo formulario: editar
   * no es otra pantalla, es la de crear con el evento dentro.
   */
  const capaVisible = capaEnCima('overlay') ? overlayPuesto : null

  /*
   * La tarjeta de sugerencias se va animada, como todas las del proyecto.
   *
   * Y con `animar: false` cuando la releva una capa —abrir un evento desde dentro
   * de la propia tarjeta—, porque ahí no hay salida, hay **relevo**: dos
   * contenidos distintos desvaneciéndose en los mismos píxeles es lo que se curó
   * con la tira de guardados.
   */
  const paraTiPuesta =
    isAuthenticated && !paraTiCerrado && !enFicha && !activeOverlay && !listaAbierta
  const { valor: paraTiVisible, saliendo: paraTiSaliendo } = useSalida(paraTiPuesta, {
    animar: !activeOverlay && !enFicha,
  })

  /*
   * Este bloque va **aquí abajo** y no junto a `hojaVisible`, que es donde
   * apetece ponerlo.
   *
   * `activeOverlay`, `paraTiCerrado` y `enFicha` se declaran en esta zona del
   * componente, y leerlos antes revienta el árbol entero con un error de zona
   * muerta temporal de un `const`. Lo intenté arriba y `comprobar-montaje.mjs` lo
   * cazó: «Cannot access 'activeOverlay' before initialization».
   *
   * Es exactamente el fallo que dejó la página en blanco el 24 de agosto de 2026
   * —un `useMemo` colocado unas líneas por encima del `useState` del que leía— y
   * es la razón de existir de ese script. El prototipo tiene la misma nota en el
   * mismo sitio por lo mismo: «va aquí abajo y no junto a `capaVisible`… leerlas
   * antes revienta el componente entero. Ya pasó».
   */

  /*
   * Pedirle al servidor las zonas, y volver a pedirlas cuando cambie un mando.
   *
   * `AbortController` no es una precaución teórica: los mandos se pulsan más
   * rápido de lo que tarda la petición, y sin cancelar la anterior una respuesta
   * vieja puede llegar después de la nueva y pisarla. El síntoma es de los que
   * vuelven locos —la pantalla enseña lo que se pidió hace dos clics— y no deja
   * ni un error en la consola.
   */
  useEffect(() => {
    if (!spotsAbierto || sinRecomendador) return undefined
    const control = new AbortController()
    setCargandoSpots(true)
    setErrorSpots(null)
    pedirSpots(authenticatedFetch, {
      categoriaId: selectedCategory || null,
      fecha: fechaSpots,
      franja: franjaSpots,
      escala: escalaSpots,
      verElAno: verElAnoSpots,
      senal: control.signal,
    })
      .then((resultado) => {
        setResultadoSpots(resultado)
        // Si la zona elegida ya no está entre las candidatas —cambió un mando y
        // el ranking es otro—, se suelta en vez de quedarse resaltando una celda
        // que ya no sale en la lista.
        setSpotElegido((actual) =>
          actual && resultado.candidatos.some((c) => c.celda.clave === actual.celda.clave)
            ? resultado.candidatos.find((c) => c.celda.clave === actual.celda.clave)
            : null,
        )
      })
      .catch((e) => {
        if (e.name === 'AbortError') return
        if (e.sinPlan) setSpotsSinPlan(true)
        else setErrorSpots(e.message)
      })
      .finally(() => {
        if (!control.signal.aborted) setCargandoSpots(false)
      })
    return () => control.abort()
  }, [spotsAbierto, sinRecomendador, selectedCategory, fechaSpots, franjaSpots, escalaSpots, verElAnoSpots])

  /*
   * Las reseñas de la zona elegida: la pregunta siguiente a «dónde publicar».
   *
   * Se piden solo al elegir una zona y no con la lista entera: son cinco zonas y
   * pedir las reseñas de todas para enseñar las de una es trabajo tirado.
   */
  useEffect(() => {
    if (!spotsAbierto || !spotElegido) {
      setResenasDeLaZona(null)
      return undefined
    }
    const control = new AbortController()
    setCargandoResenas(true)
    pedirResenasDeZona(authenticatedFetch, {
      celda: spotElegido.celda.clave,
      categoriaId: selectedCategory || null,
      senal: control.signal,
    })
      .then(setResenasDeLaZona)
      .catch((e) => {
        if (e.name !== 'AbortError') setResenasDeLaZona({ eventos: 0, resenas: [] })
      })
      .finally(() => {
        if (!control.signal.aborted) setCargandoResenas(false)
      })
    return () => control.abort()
  }, [spotsAbierto, spotElegido, selectedCategory])

  /*
   * El catálogo de planes. Público: no pide sesión, porque el precio es lo
   * primero que alguien quiere saber y pedirle cuenta para verlo es al revés.
   */
  const cargarPlanes = () => {
    if (planes.length > 0) return
    fetch(`${API_BASE}/users/planes`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setPlanes(d?.planes ?? []))
      .catch(() => {})
  }

  /**
   * Entrar y salir del modo «dónde publicar».
   *
   * Al entrar se olvida el 402 de la vez anterior: quien vio la invitación pudo
   * contratar el plan entretanto. Y se pide el catálogo, que es lo que dice si
   * el plan de la cuenta trae el recomendador.
   */
  const abrirSpots = () => {
    closeOverlay()
    setListaAbierta(false)
    setSpotsSinPlan(false)
    cargarPlanes()
    setSpotsAbierto(true)
  }
  const cerrarSpots = () => {
    setSpotsAbierto(false)
    setSpotElegido(null)
    setVerElAnoSpots(false)
  }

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
      /*
       * Siempre explícito: sin el parámetro la API aplicaría su ventana por
       * defecto, así que ningún chip haría lo que dice.
       *
       * El valor **lleva signo**: positivo mira hacia adelante —lo que está en
       * marcha y lo que viene— y negativo hacia atrás, solo lo terminado. Ver
       * `VENTANAS` en `carcasa/BarraDeControles.jsx`.
       */
      params.append('ventana_dias', String(dias))
      /*
       * El techo de la API es 500, y hace falta pasar de 100 en «Todo»: un año por
       * delante son cientos de eventos y el corte por cantidad volvería a ser
       * arbitrario, que es lo que la ventana vino a arreglar. Los chips cortos y el
       * de hacia atrás caben de sobra en 100.
       */
      params.append('limit', dias > 30 ? '500' : '100')

      // `buscando` es lo que convierte el logo de la barra en el indicador de
      // carga. Sin ponerlo, esa decisión del prototipo —una sola señal de carga
      // y no dos— no se vería nunca.
      setBuscando(true)
      const response = await axios.get(`${API_BASE}/events/?${params}`)
      setEvents(response.data)
      return response.data
    } catch (error) {
      console.error('❌ Error en búsqueda:', error)
      return null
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
    /*
     * El catálogo de planes, también al entrar a crear: de él sale cuántas
     * imágenes admite la cuenta (`limiteAlCrear`). Solo se pedía al abrir
     * «Planes», así que una Productora que no había pasado antes por ahí veía
     * «0 de 1» en vez de «0 de 5» al crear su evento.
     *
     * Y al abrir el menú de un organizador: es lo que dice si «Dónde publicar»
     * entra en su plan. Pedido recién al pulsarlo, llegaba después que la
     * petición al recomendador, que contestaba 402 con el formulario ya pintado.
     */
    if (
      activeOverlay === 'planes' ||
      activeOverlay === 'createEvent' ||
      (activeOverlay === 'sideMenu' && user?.is_organizer)
    ) {
      cargarPlanes()
    }
    if (activeOverlay === 'perfil') cargarLoMio()
    if (activeOverlay === 'perfilOrganizador') {
      cargarMisEventos()
      cargarCifrasDelPanel()
      cargarResenasDelOrganizador()
    }
    if (activeOverlay === 'panelOrganizador') {
      cargarMisEventos()
      cargarCifrasDelPanel()
    }
    if (activeOverlay === 'promocionar') {
      setEstadosDePromo({})
      setAvisosDePromo({})
      setPorPagar({})
      cargarMisEventos()
    }
    if (activeOverlay === 'planes') {
      setAvisoDePlan(null)
      setContratandoPlan(false)
    }
    // El cupo se mira al entrar a crear, no al enviar: ver la nota de `cupo` en
    // `CrearEvento`. Al editar no hace falta, el evento ya ocupa su sitio.
    if (activeOverlay === 'createEvent' && !editando && user?.is_organizer) {
      setPagandoCupo(false)
      cargarCupo()
    }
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
  const abrirFicha = async (evento, { deGrupo = false } = {}) => {
    /*
     * El evento **entero**, y esto no es una optimización: es lo que evita abrir
     * una ficha vacía.
     *
     * El panel del punto y el abanico de una pila no entregan el evento: entregan
     * las `properties` del `Feature` de MapLibre, que son seis campos planos
     * —id, nombre, fecha, lugar y la categoría— porque cruzan a un worker y solo
     * pueden ir datos serializables. Con eso la ficha saldría sin descripción,
     * sin organizador, sin imagen y sin `destacado`, y **sin dar ningún error**:
     * los componentes portados están escritos a la defensiva y simplemente no
     * pintan lo que no reciben.
     *
     * Así que se recompone desde la lista que ya está en memoria. Cero peticiones.
     */
    const completo = eventosParaMapa.find((x) => x.id === evento.id) ?? evento
    setEnFicha(completo)
    setResaltado(null)
    setResenas({ nota: null, resenas: [] })
    /*
     * `deGrupo` lo manda el panel del punto, y es lo único que distingue «este
     * evento lo abriste desde el punto» de «pulsaste un pin cualquiera».
     *
     * En el primer caso el grupo se conserva para poder volver; en el segundo se
     * suelta. El grupo también se conserva si el evento resulta ser uno de los
     * suyos, aunque se haya llegado por su pin: es el mismo punto, y ahí seguir
     * dentro del grupo es lo que uno espera.
     */
    if (!deGrupo && !grupo?.eventos?.some((x) => x.id === completo.id)) setGrupo(null)
    // El panel siempre se aparta: ocupa el mismo sitio de la pantalla que la
    // ficha, y son dos superficies que quieren los mismos píxeles.
    setPanelDeGrupo(false)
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
        /*
         * El punto se le quita al motivo antes de pegarlo. Desde que
         * `AuthContext` devuelve frases terminadas, encadenarlas a pelo daba
         * «…desde «¿No puedes entrar?».. Puedes volver a pedirla» — dos puntos
         * seguidos en mitad del aviso más largo de la pantalla.
         */
        const motivo = String(org.error ?? '').replace(/\.\s*$/, '')
        setErrorDeEntrar(
          `Tu cuenta ya está creada y tienes sesión. La solicitud de organizador no se pudo enviar: ${motivo}. Puedes volver a pedirla desde el menú.`,
        )
        return
      }
      closeOverlay()
    } finally {
      setEntrando(false)
    }
  }

  /*
   * Pedir ser organizador con la sesión ya iniciada: solo la última de las tres
   * llamadas de `entrarOCrear`. Con los mismos seis campos que al registrarse,
   * porque `BecomeOrganizer` no tiene campos opcionales.
   *
   * El usuario que devuelve el servidor ya viene con la solicitud en revisión, y
   * `becomeOrganizer` lo guarda: el menú pasa a decir «Solicitud en revisión»
   * sin recargar la página, que es lo que hacía el formulario de antes.
   */
  const enviarSolicitudDeOrganizador = async (_via, datos) => {
    setErrorDeEntrar(null)
    setEntrando(true)
    try {
      const r = await becomeOrganizer({
        organization_name: datos.organization_name,
        organization_type: datos.organization_type,
        organization_description: datos.organization_description,
        organization_website: datos.organization_website,
        rut: datos.rut,
        phone: datos.phone,
      })
      if (!r.success) { setErrorDeEntrar(r.error); return }
      openOverlay('sideMenu')
    } finally {
      setEntrando(false)
    }
  }

  /*
   * Los intereses y la ubicación, al entrar.
   *
   * La ubicación se pide aquí y no al montar la aplicación: el diálogo de permiso
   * del navegador aparecido sin contexto se deniega casi siempre, y una vez
   * denegado no se vuelve a preguntar. Con sesión ya hay algo que hacer con la
   * respuesta.
   */
  useEffect(() => {
    if (!isAuthenticated) {
      setIntereses([])
      setMisComentarios([])
      setParaTiCerrado(false)
      return
    }
    let vivo = true
    authenticatedFetch(`${API_BASE}/users/me/intereses`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (vivo && d) setIntereses(d.intereses ?? []) })
      .catch((error) => console.error('Error cargando tus intereses:', error))
    /*
     * Mis comentarios, para el bloque del perfil.
     *
     * El bloque existía desde que se portó la pantalla y **siempre decía 0**, no
     * porque la llamada fallara sino porque no había llamada: `PerfilAsistente`
     * lee `usuario.comentarios` y nadie se lo pasaba nunca. Es el cuarto caso de
     * lo mismo en dos sesiones, y el patrón ya tiene nombre: la API no es la
     * pantalla, y algo construido no está usable hasta que se mira.
     *
     * Se pide junto a los intereses y no al abrir el perfil porque es la misma
     * condición —hay sesión— y una petición más en el mismo sitio se ve; una
     * petición escondida en el montaje de una tarjeta, no.
     */
    authenticatedFetch(`${API_BASE}/comments/my/comments?limit=20`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (vivo && d) setMisComentarios(d) })
      .catch((error) => console.error('Error cargando tus comentarios:', error))
    pedirUbicacion()
    return () => { vivo = false }
  }, [isAuthenticated])

  /**
   * Quién mira, con la forma que espera `recomendar.js`.
   *
   * `comuna` dice «ti» y no un nombre de comuna, y es a propósito: la ubicación
   * del navegador da una coordenada, no un nombre. Traducirla a comuna necesita
   * un geocodificador inverso, o sea una petición a un servicio externo por cada
   * apertura, y para lo único que se usa ese nombre es para escribir el porqué.
   * «Cerca de ti» dice exactamente lo que el dato sostiene; «Cerca de Ñuñoa»
   * diría algo que no hemos comprobado.
   */
  const quienMira = useMemo(
    () => ({
      intereses: intereses.map((x) => x.category_id),
      zona: ubicacion
        ? {
            centro: ubicacion,
            /*
             * 8 km. En Santiago es la distancia dentro de la que un evento sigue
             * siendo «por aquí»: cruza dos o tres comunas y se hace en transporte
             * público sin planificarlo. Con 3 km la mayoría de la ciudad queda
             * fuera y la cercanía no aportaría nada; con 20 km entra media región
             * y «cerca» deja de significar algo.
             */
            radioKm: 8,
            comuna: 'ti',
          }
        : null,
    }),
    [intereses, ubicacion],
  )

  /*
   * Lo que se ofrece al abrir. **Solo eventos pagados** —es el inventario
   * publicitario de la apertura— y **exigiendo coincidir**: un evento
   * promocionado que no encaja con los intereses ni la zona no entra, aunque no
   * haya nada más. El dinero ordena entre los que coinciden; no mete a los que
   * no. Si nada coincide, no hay tarjeta: no se rellena con orgánicos para que
   * salga algo.
   *
   * Se calcula sobre `eventosParaMapa` y no sobre todo el catálogo, así que ya
   * viene filtrado por la ventana temporal — algo del año que viene no es una
   * sugerencia de esta semana.
   */
  const sugerencias = useMemo(() => {
    if (!isAuthenticated) return []
    return paraTi({
      eventos: eventosParaMapa,
      usuario: quienMira,
      promocionados: eventosParaMapa.filter((e) => e.destacado).map((e) => e.id),
      /*
       * El anuncio de cada evento: el gancho que escribió su organizador y la
       * imagen que eligió. Sale de `PUT /api/events/{id}/anuncio` y viaja en el
       * propio listado, así que no hay peticiones nuevas.
       *
       * `paraTi` trata bien lo que falte: sin gancho usa la descripción del
       * evento y sin imagen la primera del evento. Y por eso el gancho vacío se
       * guarda como `null` y no como cadena vacía — una cadena vacía taparía la
       * descripción con nada.
       */
      anuncios: Object.fromEntries(
        eventosParaMapa
          .filter((e) => e.anuncio_gancho || e.anuncio_imagen)
          .map((e) => [e.id, { gancho: e.anuncio_gancho, imagen: e.anuncio_imagen }]),
      ),
    })
  }, [isAuthenticated, eventosParaMapa, quienMira])

  /**
   * Mis eventos por delante, para la pantalla de promocionar.
   *
   * Solo los futuros: promocionar algo que ya pasó no serviría de nada, y una
   * lista con el histórico entero convertiría la elección en una búsqueda.
   */
  const cargarMisEventos = async () => {
    try {
      const r = await authenticatedFetch(`${API_BASE}/events/my/events`)
      if (!r.ok) return
      const datos = await r.json()
      /*
       * Se guardan **todos**, pasados incluidos, y el filtro se hace donde se
       * usan. Antes se filtraban aquí y el panel del organizador no tenía de
       * dónde sacar «Ya ocurrieron»: la única lista de sus eventos llegaba ya
       * recortada, y volver a pedirla habría sido pedir dos veces lo mismo con
       * dos formas distintas.
       */
      setMisEventos(paraElMapa(datos, categories))
    } catch (error) {
      console.error('Error cargando tus eventos:', error)
    }
  }

  /**
   * Lo que el perfil de quien asiste necesita: sus guardados y sus asistencias.
   *
   * Las asistencias se parten en dos por la fecha del evento y no por el estado:
   * «voy a ir» y «fui» son el **mismo** registro visto antes o después, y el
   * modelo no guarda un tercer estado para eso. Cancelados fuera de las dos
   * listas — decir que vas y arrepentirte no es haber ido ni ir a ir.
   */
  const cargarLoMio = async () => {
    if (!isAuthenticated) return
    try {
      const [guardadosMios, asistencias] = await Promise.all([
        authenticatedFetch(`${API_BASE}/saved/my/events`).then((r) => (r.ok ? r.json() : [])),
        authenticatedFetch(`${API_BASE}/attendance/my/events`).then((r) => (r.ok ? r.json() : [])),
      ])
      setMisGuardados(
        paraElMapa((guardadosMios ?? []).map((g) => g.event).filter(Boolean), categories),
      )
      const ahora = new Date()
      const conEvento = (asistencias ?? []).filter(
        (a) => a.event && a.estado !== 'cancelo',
      )
      setMisAsistencias({
        voyAIr: paraElMapa(
          conEvento.filter((a) => new Date(a.event.date) >= ahora).map((a) => a.event),
          categories,
        ),
        fui: paraElMapa(
          conEvento.filter((a) => new Date(a.event.date) < ahora).map((a) => a.event),
          categories,
        ),
      })
    } catch (error) {
      console.error('Error cargando tu perfil:', error)
    }
  }

  /**
   * Abrir el calendario de un recinto: los demás eventos del mismo lugar.
   *
   * `ventana_dias=0` y `location` exacto: se quiere **todo** lo de ese sitio, no
   * los próximos catorce días. Un calendario que solo enseña dos semanas no es un
   * calendario, es la misma lista de siempre con cuadrícula.
   */
  const abrirCalendarioDelLugar = async (evento) => {
    setCalendarioDe({ evento, eventos: [], cargando: true })
    try {
      const r = await fetch(
        `${API_BASE}/events/?location=${encodeURIComponent(evento.location)}` +
          `&ventana_dias=0&limit=200`,
      )
      const datos = r.ok ? await r.json() : []
      setCalendarioDe({
        evento,
        cargando: false,
        eventos: paraElMapa(datos, categories).filter((e) => e.id !== evento.id),
      })
    } catch (error) {
      console.error('Error cargando el calendario del lugar:', error)
      setCalendarioDe({ evento, eventos: [], cargando: false })
    }
  }

  /**
   * Cambiar la contraseña y, acto seguido, quedarse fuera.
   *
   * El cierre de sesión **no es un efecto secundario que se sufre, es el
   * resultado**: el servidor invalida todos los tokens anteriores al cambio,
   * incluido el que acaba de hacer la petición. Así que aquí se cierra sesión a
   * propósito en vez de esperar a que la próxima llamada dé 401 y la app se
   * entere por las malas.
   */
  const cambiarLaClave = async (actual, nueva) => {
    setCambiandoLaClave(true)
    setAvisoDeClave(null)
    try {
      const r = await authenticatedFetch(`${API_BASE}/users/me/password`, {
        method: 'POST',
        body: JSON.stringify({ contrasena_actual: actual, contrasena_nueva: nueva }),
      })
      if (!r.ok) {
        const d = await r.json().catch(() => ({}))
        setAvisoDeClave(
          typeof d.detail === 'string' ? d.detail : 'No se pudo cambiar la contraseña.',
        )
        return
      }
      setCambiandoClave(false)
      closeOverlay()
      logout()
      openOverlay('login')
    } catch (error) {
      console.error('Error cambiando la contraseña:', error)
      setAvisoDeClave('No se pudo cambiar la contraseña.')
    } finally {
      setCambiandoLaClave(false)
    }
  }

  /**
   * Guardar mis datos y volver al perfil.
   *
   * Al revés que cambiar la contraseña, esto **no** cierra la sesión: el token
   * sigue valiendo porque lo que lo invalida es `password_changed_at`, y aquí no
   * se toca. Así que al terminar se vuelve al perfil, que es de donde se vino, y
   * los datos nuevos ya están pintados — `actualizarMisDatos` deja `user` puesto
   * antes de devolver.
   */
  const guardarMisDatos = async (cambios) => {
    setGuardandoDatos(true)
    setAvisoDeDatos(null)
    try {
      const r = await actualizarMisDatos(cambios)
      if (!r.success) {
        setAvisoDeDatos(r.error)
        return
      }
      setEditandoDatos(false)
    } finally {
      setGuardandoDatos(false)
    }
  }

  /**
   * Las reseñas de todos los eventos del organizador, para su perfil público.
   *
   * Una petición por evento pasado y no una global: no hay endpoint que devuelva
   * «las reseñas de un organizador», y añadirlo por una pantalla sería backend que
   * no hace falta — un organizador tiene decenas de eventos, no miles.
   */
  const cargarResenasDelOrganizador = async () => {
    if (!user?.is_organizer) return
    try {
      const pasadosMios = misEventos.filter((e) => yaPaso(e))
      const listas = await Promise.all(
        pasadosMios.slice(0, 20).map((e) =>
          fetch(`${API_BASE}/reviews/event/${e.id}`)
            .then((r) => (r.ok ? r.json() : []))
            .catch(() => []),
        ),
      )
      setResenasDelOrganizador(listas.flat().filter(Boolean))
    } catch (error) {
      console.error('Error cargando tus reseñas:', error)
    }
  }

  /**
   * Abrir la evaluación de un evento propio.
   *
   * Cuatro peticiones en paralelo —reseñas, comentarios, cifras del evento y los
   * que compiten— porque son independientes: en serie la pantalla tardaría la
   * suma en vez del máximo.
   *
   * **La minería se hace aquí y no en la pantalla**, que es la misma regla del
   * panel: los componentes portados pintan, no calculan. Así el día que estos dos
   * extractores se muevan al backend —que es donde su propio archivo dice que
   * acabarán— no hay que tocar la pantalla.
   */
  const abrirEvaluacion = async (evento) => {
    setEvaluando({ evento, cargando: true })
    try {
      const [resenas, comentarios, cifras, delMismoDia] = await Promise.all([
        fetch(`${API_BASE}/reviews/event/${evento.id}`).then((r) => (r.ok ? r.json() : [])),
        fetch(`${API_BASE}/comments/event/${evento.id}`).then((r) => (r.ok ? r.json() : [])),
        authenticatedFetch(`${API_BASE}/analytics/evento/${evento.id}`)
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
        // Los que compiten: misma categoría y mismo día. Se piden por fecha y no
        // se filtra el catálogo entero en el navegador.
        //
        // El día va con `date_to`. Se pedía con `ventana_dias=1`, que la API no
        // mira cuando hay `date_from`: llegaba todo lo que venía desde ese día, y
        // el bloque decía «24 eventos el mismo día» listando otras fechas.
        (() => {
          const d = new Date(evento.date ?? evento.starts_at)
          const desde = new Date(d.getFullYear(), d.getMonth(), d.getDate())
          const hasta = new Date(desde.getTime() + 86400000 - 1)
          return fetch(
            `${API_BASE}/events/?category_id=${evento.category_id}` +
              `&date_from=${desde.toISOString()}&date_to=${hasta.toISOString()}&limit=50`,
          ).then((r) => (r.ok ? r.json() : []))
        })(),
      ])

      const lista = Array.isArray(resenas) ? resenas : (resenas.resenas ?? [])
      // Los comentarios llegan con `content` y los extractores esperan `texto`.
      const cs = (Array.isArray(comentarios) ? comentarios : []).map((c) => ({
        ...c,
        texto: c.texto ?? c.content,
      }))

      setEvaluando({
        evento,
        cargando: false,
        resenas: lista,
        comentarios: cs,
        temas: aspectosDeResenas(lista),
        preguntas: preguntasRepetidas(cs),
        interes: cifras
          ? {
              guardados: cifras.guardados,
              dijeronQueVan: cifras.dijeron_que_iran,
              diasPublicado: Math.max(
                0,
                Math.floor((Date.now() - new Date(evento.created_at ?? evento.date)) / 86400000),
              ),
              publicado: evento.created_at ?? evento.date,
            }
          : null,
        nota: cifras?.nota_media
          ? { verificadas: { nota: cifras.nota_media, cuantas: cifras.resenas } }
          : null,
        // «Cerca» es a menos de 10 km, que en Santiago es cruzar media ciudad. La
        // pantalla lo decía y no se calculaba.
        compiten: (Array.isArray(delMismoDia) ? delMismoDia : []).filter(
          (e) => e.id !== evento.id && distanciaKm(evento, e) <= 10,
        ),
      })
    } catch (error) {
      console.error('Error abriendo la evaluación:', error)
      setEvaluando({ evento, cargando: false })
    }
  }

  /**
   * Las cifras del panel del organizador: su resumen y la brecha del catálogo.
   *
   * Las dos a la vez porque son independientes: en serie la pantalla tardaría la
   * suma en vez del máximo. Y ninguna de las dos tumba la pantalla si falla — el
   * panel sabe pintarse sin cifras («aún no hay datos» es un estado legítimo),
   * así que un fallo aquí deja el panel utilizable en vez de vacío.
   */
  const cargarCifrasDelPanel = async () => {
    if (!user?.is_organizer) return
    const [resumen, filas] = await Promise.all([
      authenticatedFetch(`${API_BASE}/analytics/organizador/resumen`)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      authenticatedFetch(`${API_BASE}/analytics/brecha`)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ])
    setResumenOrg(resumen)
    setBrecha(filas?.filas ?? [])
  }

  /**
   * Promocionar, quitar la promoción, o guardar el gancho.
   *
   * Los tres pasan por aquí porque los tres hacen lo mismo alrededor: marcar la
   * fila como ocupada, llamar, escribir el rechazo si lo hay y recargar. Tres
   * funciones casi iguales es tres sitios donde olvidarse de limpiar el aviso.
   *
   * El 402 se escribe en la fila y no en consola: **lleva el precio dentro**, o
   * sea que es exactamente lo que esa persona necesita leer y es el momento en que
   * lo necesita.
   */
  const accionDePromo = async (evento, ruta, opciones = {}) => {
    setEstadosDePromo((s) => ({ ...s, [evento.id]: 'guardando' }))
    setAvisosDePromo((a) => ({ ...a, [evento.id]: null }))
    try {
      const r = await authenticatedFetch(`${API_BASE}/events/${evento.id}/${ruta}`, opciones)
      if (!r.ok) {
        const d = await r.json().catch(() => ({}))
        setAvisosDePromo((a) => ({
          ...a,
          [evento.id]: d.detail || 'No se pudo completar la operación.',
        }))
        // El 402 trae el precio: desde ahí se paga. Ver `pagarPromocion`.
        if (r.status === 402) setPorPagar((p) => ({ ...p, [evento.id]: true }))
        return
      }
      setEstadosDePromo((s) => ({ ...s, [evento.id]: 'listo' }))
      await cargarMisEventos()
      // El destacado cambia la ventana del mapa —14 días pasan a 60— así que el
      // mapa tiene que volver a pedir: si no, el evento que se acaba de
      // promocionar no aparecería hasta recargar la página.
      await handleSearch(searchQuery, selectedCategory, ventanaDias)
    } catch (error) {
      console.error('Error en la promoción:', error)
      setAvisosDePromo((a) => ({ ...a, [evento.id]: 'No se pudo conectar.' }))
    } finally {
      setEstadosDePromo((s) => ({ ...s, [evento.id]: s[evento.id] === 'guardando' ? null : s[evento.id] }))
    }
  }

  /*
   * ==========================================================================
   * La pasarela de pago
   * ==========================================================================
   *
   * Tres sitios piden dinero y los tres pasan por aquí: promocionar un evento
   * (tras el 402 de promocionar), contratar el plan Productora y pagar un evento
   * adicional cuando el cupo gratuito está lleno. Todos hacen lo mismo: pedir al
   * servidor que cree la orden en Webpay y mandar al navegador a pagar. La vuelta
   * la atiende el efecto de más abajo, que es el único que confirma.
   */
  const iniciarPago = async (ruta, extra = {}) => {
    const r = await authenticatedFetch(`${API_BASE}/pagos/${ruta}`, {
      method: 'POST',
      body: JSON.stringify({ url_retorno: urlDeRetorno(), ...extra }),
    })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) return { error: textoDelFallo(d, 'No se pudo iniciar el pago.') }
    irAWebpay(d)
    return { ok: true }
  }

  const pagarPromocion = async (evento) => {
    setEstadosDePromo((s) => ({ ...s, [evento.id]: 'guardando' }))
    const { error } = await iniciarPago(`promocion/${evento.id}`)
    if (error) {
      setEstadosDePromo((s) => ({ ...s, [evento.id]: null }))
      setAvisosDePromo((a) => ({ ...a, [evento.id]: error }))
    }
  }

  const contratarPlan = async (plan) => {
    setContratandoPlan(true)
    setAvisoDePlan(null)
    const { error } = await iniciarPago('plan', { plan })
    if (error) {
      setContratandoPlan(false)
      setAvisoDePlan(error)
    }
  }

  const pagarEventoAdicional = async () => {
    setPagandoCupo(true)
    setAvisoDeCrear(null)
    const { error } = await iniciarPago('evento-adicional')
    if (error) {
      setPagandoCupo(false)
      setAvisoDeCrear(error)
    }
  }

  const cargarCupo = async () => {
    try {
      const r = await authenticatedFetch(`${API_BASE}/pagos/cupo`)
      setCupo(r.ok ? await r.json() : null)
    } catch {
      setCupo(null)
    }
  }

  /*
   * La vuelta de Webpay.
   *
   * Volver con `token_ws` **no es haber pagado**: se le pregunta al servidor, que
   * confirma con Webpay y recién entonces entrega. Mientras tanto el comprobante
   * dice que está confirmando. Con `TBK_TOKEN` (anulado) o solo la orden
   * (vencido) se registra la vuelta sin pagar.
   *
   * Espera a que haya sesión: el token de la sesión sigue en `localStorage`
   * después de salir a Webpay, así que normalmente ya está, y si caducó la
   * vuelta se atiende en cuanto se entra. `retornoAtendido` evita confirmar dos
   * veces si el efecto corre dos veces; y aunque pasara, confirmar es idempotente.
   */
  useEffect(() => {
    const retorno = leerRetorno()
    if (!retorno || !isAuthenticated || retornoAtendido.current) return
    retornoAtendido.current = true
    setComprobante({ cargando: true })
    openOverlay('comprobante')
    ;(async () => {
      try {
        const confirmar = retorno.tipo === 'confirmar'
        const r = await authenticatedFetch(
          `${API_BASE}/pagos/${confirmar ? 'confirmar' : 'abandonar'}`,
          {
            method: 'POST',
            body: JSON.stringify(
              confirmar
                ? { token_ws: retorno.token }
                : { token: retorno.token ?? null, orden_compra: retorno.orden ?? null },
            ),
          },
        )
        const d = await r.json().catch(() => ({}))
        if (!r.ok) {
          setComprobante({ error: textoDelFallo(d, 'No pudimos confirmar el pago.') })
          return
        }
        setComprobante(d)
        // Lo comprado ya está entregado en el servidor: el plan en la cuenta y
        // el destacado en el evento. La app vuelve a pedir lo que cambió.
        await recargarUsuario()
        await cargarMisEventos()
        await handleSearch(searchQuery, selectedCategory, ventanaDias)
      } catch {
        setComprobante({ error: 'No se pudo conectar para confirmar el pago.' })
      } finally {
        limpiarRetorno()
      }
    })()
    // Solo depende de la sesión: es un efecto de llegada, no de cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated])

  /*
   * Lo publicado de quien organiza, y su nota, calculado **una vez**.
   *
   * Lo pintan tres pantallas —el panel, el perfil público y la vista previa de
   * crear— y cada una lo armaba por su cuenta. Así se desincronizaron: el panel
   * recibía el usuario en crudo y decía «eventos publicados» sin número, «sin
   * reseñas todavía» y «Sin verificar» a una organizadora verificada con 36
   * reseñas, mientras el perfil, a un clic, decía lo contrario. Y las dos contaban
   * como publicados los eventos rechazados y en revisión.
   */
  const misPublicados = useMemo(
    () => misEventos.filter((e) => e.estado === 'publicado'),
    [misEventos],
  )
  // Del más cercano al más lejano. La lista llegaba en el orden de la API, y el
  // panel ponía el 20 de diciembre antes que el 1.
  const proximosMios = useMemo(
    () =>
      misPublicados
        .filter((e) => !yaPaso(e))
        .sort((a, b) => new Date(a.date ?? a.starts_at) - new Date(b.date ?? b.starts_at)),
    [misPublicados],
  )
  const comoOrganizador = useMemo(
    () => ({
      name: user?.organization_name || user?.full_name || user?.username || '',
      verificado: Boolean(user?.documents_verified),
      events_count: misPublicados.length,
    }),
    [user, misPublicados],
  )
  // La nota media de sus eventos, ponderada por cuántas reseñas tiene cada uno —
  // la media real, no el promedio de las medias—, del detalle del panel.
  const notaDeMisEventos = useMemo(() => {
    const filas = (resumenOrg?.detalle ?? []).filter((d) => d.resenas > 0)
    if (filas.length === 0) return null
    const cuantas = filas.reduce((n, d) => n + d.resenas, 0)
    const suma = filas.reduce((n, d) => n + d.nota_media * d.resenas, 0)
    return { verificadas: { nota: suma / cuantas, cuantas } }
  }, [resumenOrg])

  /*
   * Los lugares que ya están en Eventus, con su coordenada y cuántos eventos
   * tienen.
   *
   * Es la primera de las dos fuentes del paso «Dónde», y la buena: un lugar del
   * catálogo **ya tiene coordenada**, así que el nombre y el punto salen de la
   * misma fuente por construcción. La segunda es la búsqueda de direcciones.
   *
   * Y por eso no hay un tercer camino en el que se escriba un lugar suelto: «Cómo
   * llegar» entrega la coordenada a Google Maps y a Waze, así que un nombre
   * escrito a mano que no corresponde al punto manda a la gente al sitio
   * equivocado — y nada lo detecta, porque los dos datos son válidos por
   * separado.
   *
   * Se derivan de los eventos que ya hay en vez de tener su propia tabla. Es lo
   * que hacía el prototipo y aquí sale igual de bien: el catálogo de lugares de
   * Eventus **es** dónde se ha hecho algo.
   */
  const lugares = useMemo(() => {
    const porNombre = new Map()
    for (const e of eventosParaMapa) {
      if (!Number.isFinite(Number(e.latitude))) continue
      const ya = porNombre.get(e.location)
      if (ya) {
        ya.cuantos += 1
        continue
      }
      porNombre.set(e.location, {
        nombre: e.location,
        latitude: e.latitude,
        longitude: e.longitude,
        cuantos: 1,
      })
    }
    // De más usados a menos: los que salen primero al escribir son los que más
    // probablemente se estén buscando.
    return [...porNombre.values()].sort((a, b) => b.cuantos - a.cuantos)
  }, [eventosParaMapa])

  /** Las imágenes del evento en edición, con su cupo. */
  const cargarImagenes = async (eventoId) => {
    if (!eventoId) { setImagenes({ imagenes: [], limite: 1 }); return }
    try {
      const r = await authenticatedFetch(`${API_BASE}/events/${eventoId}/imagenes`)
      if (!r.ok) return
      const d = await r.json()
      // Con su origen: la API las guarda relativas —el host cambia entre
      // desarrollo, Docker y producción— y el frontend vive en otro puerto. Sin
      // esto, `<img>` pediría `/uploads/…` al 5173 y su `onError` las
      // sustituiría por el marcador de posición, sin un solo mensaje.
      setImagenes({
        ...d,
        imagenes: (d.imagenes ?? []).map((i) => ({ ...i, url: conOrigen(i.url) })),
      })
    } catch (error) {
      console.error('Error cargando las imágenes:', error)
    }
  }

  /** Los permisos del evento en edición. */
  const cargarDocumentos = async (eventoId) => {
    if (!eventoId) { setDocumentos([]); return }
    try {
      const r = await authenticatedFetch(`${API_BASE}/events/${eventoId}/documentos`)
      if (r.ok) setDocumentos(await r.json())
    } catch (error) {
      console.error('Error cargando los documentos:', error)
    }
  }

  /**
   * Subir un permiso.
   *
   * `FormData` y `fetch` pelado por lo mismo que las imágenes:
   * `authenticatedFetch` pone `Content-Type: application/json`, y con `FormData`
   * eso rompe la petición — el navegador tiene que poner él el
   * `multipart/form-data` con su boundary, que solo él conoce.
   */
  const subirDocumento = async (archivo, tipo) => {
    if (!editando || !archivo) return
    setSubiendoDocumento(true)
    setAvisoDeDocumento(null)
    try {
      const cuerpo = new FormData()
      cuerpo.append('archivo', archivo)
      cuerpo.append('tipo', tipo)
      const r = await fetch(`${API_BASE}/events/${editando.id}/documentos`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
        body: cuerpo,
      })
      if (!r.ok) {
        const d = await r.json().catch(() => ({}))
        setAvisoDeDocumento(
          typeof d.detail === 'string' ? d.detail : 'No se pudo subir el documento.',
        )
        return
      }
      await cargarDocumentos(editando.id)
    } catch (error) {
      console.error('Error subiendo el documento:', error)
      setAvisoDeDocumento('No se pudo conectar.')
    } finally {
      setSubiendoDocumento(false)
    }
  }

  const quitarDocumento = async (doc) => {
    if (!editando) return
    setAvisoDeDocumento(null)
    try {
      const r = await authenticatedFetch(
        `${API_BASE}/events/${editando.id}/documentos/${doc.id}`,
        { method: 'DELETE' },
      )
      if (!r.ok) {
        const d = await r.json().catch(() => ({}))
        setAvisoDeDocumento(
          typeof d.detail === 'string' ? d.detail : 'No se pudo quitar el documento.',
        )
        return
      }
      await cargarDocumentos(editando.id)
    } catch (error) {
      console.error('Error quitando el documento:', error)
      setAvisoDeDocumento('No se pudo conectar.')
    }
  }

  /**
   * Entregar un evento a revisión.
   *
   * El 400 de «falta el permiso» **lleva dentro qué documento hace falta**, así que
   * se escribe en la pantalla: es exactamente lo que esa persona necesita leer y es
   * el momento en que lo necesita.
   */
  const enviarARevision = async (evento) => {
    setAvisoDeRevision(null)
    try {
      const r = await authenticatedFetch(
        `${API_BASE}/events/${evento.id}/enviar-a-revision`,
        { method: 'POST' },
      )
      const d = await r.json().catch(() => ({}))
      if (!r.ok) {
        setAvisoDeRevision(
          typeof d.detail === 'string' ? d.detail : 'No se pudo enviar a revisión.',
        )
        return
      }
      await loadInitialData()
    } catch (error) {
      console.error('Error enviando a revisión:', error)
      setAvisoDeRevision('No se pudo conectar.')
    }
  }

  /**
   * Subir imágenes.
   *
   * **De una en una y no en paralelo**, y es a propósito: el cupo se comprueba en
   * el servidor contra cuántas hay, así que cinco peticiones simultáneas con una
   * imagen libre pueden pasar todas la comprobación antes de que ninguna haya
   * escrito su fila. En serie, la segunda ya ve la primera.
   *
   * Es la misma clase de carrera que el aforo de un evento, y aquí se cierra en el
   * cliente porque el coste de la alternativa —bloquear la tabla en cada subida—
   * no lo vale para cinco archivos.
   */
  const subirImagenes = async (archivos) => {
    if (!editando || !archivos?.length) return
    setSubiendoImagen(true)
    setAvisoDeImagen(null)
    try {
      for (const archivo of [...archivos]) {
        const cuerpo = new FormData()
        cuerpo.append('archivo', archivo)
        /*
         * `authenticatedFetch` pone `Content-Type: application/json`, y con
         * `FormData` eso rompe la petición: el navegador tiene que poner él el
         * `multipart/form-data` **con su boundary**, que solo él conoce. De ahí
         * la cabecera a mano y el `fetch` pelado.
         */
        const r = await fetch(`${API_BASE}/events/${editando.id}/imagenes`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
          body: cuerpo,
        })
        if (!r.ok) {
          const d = await r.json().catch(() => ({}))
          setAvisoDeImagen(
            typeof d.detail === 'string' ? d.detail : 'No se pudo subir la imagen.',
          )
          break
        }
      }
      await cargarImagenes(editando.id)
      // El listado del mapa lleva la portada, así que hay que volver a pedirlo:
      // si no, la tarjeta sigue con la imagen de antes hasta recargar la página.
      await handleSearch(searchQuery, selectedCategory, ventanaDias)
    } catch (error) {
      console.error('Error subiendo la imagen:', error)
      setAvisoDeImagen('No se pudo conectar.')
    } finally {
      setSubiendoImagen(false)
    }
  }

  const quitarImagen = async (imagen) => {
    if (!editando) return
    setAvisoDeImagen(null)
    try {
      const r = await authenticatedFetch(
        `${API_BASE}/events/${editando.id}/imagenes/${imagen.id}`,
        { method: 'DELETE' },
      )
      if (!r.ok) { setAvisoDeImagen('No se pudo quitar la imagen.'); return }
      await cargarImagenes(editando.id)
      await handleSearch(searchQuery, selectedCategory, ventanaDias)
    } catch (error) {
      console.error('Error quitando la imagen:', error)
      setAvisoDeImagen('No se pudo conectar.')
    }
  }

  /**
   * Publicar o guardar un evento.
   *
   * `armado` ya llega con la forma de nuestra API —el propio formulario compone
   * `is_free`, `price_min`, `price_max`, `ends_at` e `image_url`— así que aquí solo
   * se elige el método y se limpia lo que no es del modelo: `images` es la lista
   * que necesita el carrusel de la vista previa, y `id` con `'previa'` es de la
   * tarjeta de mentira.
   */
  /**
   * Subir un archivo contra un evento que ya existe. Devuelve el fallo, o `null`.
   *
   * `authenticatedFetch` pone `Content-Type: application/json`, y con `FormData`
   * eso rompe la petición: el navegador tiene que poner él el
   * `multipart/form-data` **con su boundary**, que solo él conoce. De ahí la
   * cabecera a mano y el `fetch` pelado.
   */
  const subirArchivo = async (idEvento, ruta, campos) => {
    const cuerpo = new FormData()
    Object.entries(campos).forEach(([k, v]) => cuerpo.append(k, v))
    const r = await fetch(`${API_BASE}/events/${idEvento}/${ruta}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      body: cuerpo,
    })
    if (r.ok) return null
    const d = await r.json().catch(() => ({}))
    return typeof d.detail === 'string' ? d.detail : `No se pudo subir el ${ruta.slice(0, -1)}.`
  }

  /**
   * Crear un evento entero: la fila, sus archivos y la entrega a revisión.
   *
   * ------------------------------------------------------------------------
   * Tres llamadas detrás de un botón, y por qué tienen que ser tres
   * ------------------------------------------------------------------------
   * No es una elección: las imágenes y el permiso se suben contra
   * `POST /events/{id}/…`, así que la fila tiene que existir antes; y
   * `enviar_a_revision` **rechaza un evento sin ningún documento**, así que el
   * permiso tiene que estar antes de entregar. El orden fila → permiso →
   * revisión es el único posible.
   *
   * Lo que sí era una elección, y estaba mal, es hacer caminar a la persona por
   * los tres pasos. Antes eran tres viajes con dos salidas del formulario por el
   * medio, y el evento se quedaba en `borrador` esperando entre uno y otro.
   *
   * ------------------------------------------------------------------------
   * Qué pasa si se cae a la mitad
   * ------------------------------------------------------------------------
   * **Se deshace.** No hay borradores —crear es entregar a revisión, decisión de
   * Daniel del 9 de noviembre de 2026—, así que un evento que no llegó a la cola
   * no puede quedarse esperando en «Mis eventos». Se da de baja la fila recién
   * creada y el formulario sigue abierto, con lo escrito y el motivo: corregir y
   * volver a pulsar es todo lo que hay que hacer.
   *
   * La baja es la lógica de siempre (`deleted_at`), no un borrado: lo mismo que
   * pasa al eliminar un evento desde «Mis eventos».
   */
  const crearEventoEntero = async (cuerpo) => {
    const r = await authenticatedFetch(`${API_BASE}/events/`, {
      method: 'POST',
      body: JSON.stringify(cuerpo),
    })
    const creado = await r.json().catch(() => ({}))
    if (!r.ok) return { error: textoDelFallo(creado, 'No se pudo crear el evento.') }

    const deshacer = async (motivo) => {
      await authenticatedFetch(`${API_BASE}/events/${creado.id}`, { method: 'DELETE' }).catch(() => {})
      return { error: `No se pudo enviar a revisión: ${motivo} No se guardó nada; corrígelo y vuelve a intentarlo.` }
    }

    for (const archivo of nuevasImagenes) {
      const fallo = await subirArchivo(creado.id, 'imagenes', { archivo })
      if (fallo) return deshacer(fallo)
    }

    if (nuevoDocumento) {
      const fallo = await subirArchivo(creado.id, 'documentos', {
        archivo: nuevoDocumento.archivo,
        tipo: nuevoDocumento.tipo,
      })
      if (fallo) return deshacer(fallo)
    }

    const entrega = await authenticatedFetch(
      `${API_BASE}/events/${creado.id}/enviar-a-revision`,
      { method: 'POST' },
    )
    if (!entrega.ok) {
      const d = await entrega.json().catch(() => ({}))
      return deshacer(textoDelFallo(d, 'el servidor no lo aceptó.'))
    }
    return { ok: true }
  }

  /** El `detail` de la API en una frase, sea texto o la lista de un 422. */
  const textoDelFallo = (d, respaldo) =>
    typeof d.detail === 'string'
      ? d.detail
      : Array.isArray(d.detail)
        ? d.detail.map((x) => x.msg).join('. ')
        : respaldo

  const guardarEvento = async ({ evento, reenviar = false }) => {
    setGuardandoEvento(true)
    setAvisoDeCrear(null)
    const { id, images, category, organizer, starts_at, ...cuerpo } = evento
    void id; void images; void category; void organizer; void starts_at
    try {
      if (!editando) {
        /*
         * Crear son tres llamadas y no una. El 402 del cupo llega dentro de la
         * primera y lleva el precio: se escribe en la pantalla y no en consola,
         * por lo mismo que el de promocionar — es exactamente lo que esa persona
         * necesita leer, en el momento en que lo necesita.
         */
        const { error } = await crearEventoEntero(cuerpo)
        if (error) {
          setAvisoDeCrear(error)
          return
        }
        limpiarPendientes()
      } else {
        const r = await authenticatedFetch(`${API_BASE}/events/${editando.id}`, {
          method: 'PUT',
          body: JSON.stringify(cuerpo),
        })
        const d = await r.json().catch(() => ({}))
        if (!r.ok) {
          setAvisoDeCrear(textoDelFallo(d, 'No se pudo guardar el evento.'))
          return
        }
        /*
         * Corregir un rechazado lo devuelve a la cola en el mismo gesto.
         *
         * `update_event` solo reenvía a revisión un evento **publicado** al que
         * se le cambia fecha o lugar, así que un rechazado corregido se quedaba
         * rechazado y había que ir a «Mis eventos» a reenviarlo. Era el mismo
         * viaje de más que sufría la creación, y se quita igual.
         */
        if (reenviar) {
          const entrega = await authenticatedFetch(
            `${API_BASE}/events/${editando.id}/enviar-a-revision`,
            { method: 'POST' },
          )
          if (!entrega.ok) {
            const e = await entrega.json().catch(() => ({}))
            setAvisoDeCrear(
              `Se guardó, pero no se pudo enviar a revisión: ${textoDelFallo(e, 'inténtalo desde «Mis eventos».')}`,
            )
            return
          }
        }
      }
      closeOverlay()
      setEditando(null)
      setPinPropuesto(null)
      await loadInitialData()
    } catch (error) {
      console.error('Error guardando el evento:', error)
      setAvisoDeCrear('No se pudo conectar.')
    } finally {
      setGuardandoEvento(false)
    }
  }

  /*
   * Los archivos en espera, con la forma que el formulario ya sabe pintar: la
   * misma que devuelven `GET /events/{id}/imagenes` y `/documentos`. Así el
   * componente no tiene que distinguir si está creando o editando.
   *
   * `URL.createObjectURL` da una vista previa sin subir nada. Se revoca al
   * limpiar, que es lo que evita que la pestaña se quede con los archivos en
   * memoria después de cerrar el formulario.
   */
  const imagenesEnEspera = useMemo(
    () => nuevasImagenes.map((archivo, i) => ({
      id: `pendiente-${i}`,
      url: URL.createObjectURL(archivo),
      archivo,
    })),
    [nuevasImagenes],
  )

  const documentosEnEspera = useMemo(
    () => (nuevoDocumento
      ? [{
          id: 'pendiente',
          nombre_original: nuevoDocumento.archivo.name,
          tipo: nuevoDocumento.tipo,
        }]
      : []),
    [nuevoDocumento],
  )

  /*
   * Cuántas imágenes admite esta cuenta antes de que el evento exista.
   *
   * Al editar lo dice el servidor con la lista (`GET /events/{id}/imagenes`),
   * que es lo correcto porque depende del plan y de si el evento está
   * promocionado. Al crear no hay evento al que preguntar, así que se lee del
   * catálogo de planes — que **también viene del servidor**, así que no es
   * reimplementar la regla, es usar su mismo número.
   */
  const limiteAlCrear =
    planes.find((p) => p.clave === (user?.plan ?? 'gratis'))?.imagenes ?? 1

  /** Tirar lo que esperaba, y soltar las vistas previas. */
  const limpiarPendientes = () => {
    imagenesEnEspera.forEach((i) => URL.revokeObjectURL(i.url))
    setNuevasImagenes([])
    setNuevoDocumento(null)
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
        onBuscar={buscar}
        interpretacion={interpretacion}
        onQuitarInterpretacion={quitarDeLaInterpretacion}
        onLimpiarInterpretacion={() => {
          setInterpretacion(null)
          setSelectedCategory('')
          handleSearch('', '', ventanaDias)
        }}
        buscando={buscando}
        categorias={categories}
        categoria={nombreDeCategoria}
        onCategoria={filtrarPorNombre}
        ventanas={VENTANAS}
        /* Si la búsqueda trae sus propias fechas, ningún chip de ventana está
           mandando, y marcar «Dos semanas» diría lo contrario de lo que se ve. */
        ventanaDias={interpretacion?.desde ? null : ventanaDias}
        onVentana={(dias) => {
          setInterpretacion(null)
          cambiarVentana(dias)
        }}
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
      {/*
        «Dónde publicar». Va en el borde inferior y no en una ficha lateral por
        lo mismo que la tira de guardados: lo que falta por decidir se decide
        mirando el mapa, así que la tarjeta lo deja a la vista.
      */}
      {spotsVisible && capaEnCima('spots') && (
        <section
          ref={medirSpots}
          className={`va__spots${sinRecomendador ? ' va__spots--corta' : ''}${spotsSaliendo ? ' va__spots--saliendo' : ''}`}
          aria-label="Dónde publicar"
        >
          <Spots
            categorias={categories}
            categoriaId={selectedCategory}
            /* Es el mismo estado que la tira de filtros del mapa. Dos controles
               para lo mismo se contradicen el día que alguien toque uno y no el
               otro, y aquí la categoría no es un filtro: es la pregunta. */
            onCategoria={(id) => setSelectedCategory(id ?? '')}
            fecha={fechaSpots}
            onFecha={setFechaSpots}
            franja={franjaSpots}
            escala={escalaSpots}
            onFranja={setFranjaSpots}
            onEscala={(v) => setEscalaSpots(v ?? 'mediano')}
            sinPlan={sinRecomendador}
            onVerPlanes={() => {
              cerrarSpots()
              openOverlay('planes')
            }}
            resultado={resultadoSpots}
            resenasDeLaZona={resenasDeLaZona}
            cargandoResenas={cargandoResenas}
            cargando={cargandoSpots}
            error={errorSpots}
            elegido={spotElegido}
            onElegir={setSpotElegido}
            verElAno={verElAnoSpots}
            onVerElAno={() => setVerElAnoSpots((v) => !v)}
            /* Llevar el mapa hasta la zona **sin** comprometerse a nada. Antes
               la única forma de mirarla de cerca era «usar este punto», o sea
               decidir antes de haber mirado. */
            onVerEnElMapa={(spot) => {
              setSpotElegido(spot)
              setEnfoqueMapa({ evento: spot })
            }}
            onUsarEstePunto={(spot) => {
              /*
                De la recomendación al formulario, sin copiar coordenadas a mano.
                Es lo que cierra el círculo: sin esto, «dónde publicar» termina en
                una respuesta que hay que transcribir, y una respuesta que hay que
                transcribir se transcribe mal.
              */
              cerrarSpots()
              setPinPropuesto({
                latitude: spot.latitude,
                longitude: spot.longitude,
                nombre: spot.nombre,
              })
              openOverlay('createEvent', true)
            }}
            onCerrar={cerrarSpots}
          />
        </section>
      )}

      <MenuLateral
        abierto={activeOverlay === 'sideMenu'}
        onCerrar={closeOverlay}
        usuario={user}
        registrado={isAuthenticated}
        esOrganizador={Boolean(user?.is_organizer && user?.documents_verified)}
        enRevision={Boolean(user?.is_organizer && !user?.documents_verified)}
        esAdmin={Boolean(user?.is_admin)}
        onPerfil={() => openOverlay('perfil', true)}
        onListaDeEventos={abrirLista}
        onGuardados={() => {
          // La tira de guardados vive en el mismo borde inferior que la hoja, así
          // que las dos no pueden estar a la vez: abrir una recoge la otra.
          setListaAbierta(false)
          openOverlay('savedEvents', true)
        }}
        onSoporte={() => openOverlay('reportIncident', true)}
        onPanel={() => openOverlay('panelOrganizador', true)}
        onPerfilOrganizador={() => openOverlay('perfilOrganizador', true)}
        onPlanes={() => openOverlay('planes', true)}
        onDondePublicar={abrirSpots}
        onCrearEvento={() => openOverlay('createEvent', true)}
        onMisEventos={() => openOverlay('myEvents', true)}
        onPromocionar={() => openOverlay('promocionar', true)}
        onEntrar={() => openOverlay('login', true)}
        onRegistrarse={() => openOverlay('register', true)}
        onQuieroOrganizar={() => openOverlay('quieroOrganizar', true)}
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

      {/*
        El mapa. Ya no hay dos.

        Aquí hubo un interruptor entre `MapComponent` —el mapa de la app
        heredada— y el portado del prototipo, y existía para responder el punto de
        control de la semana 4: «¿el mapa portado renderiza contra la API con
        datos sembrados?». Comparando los mismos 372 eventos en uno y en otro, en
        vez de con una impresión.

        La respuesta fue sí y Daniel la confirmó en pantalla, así que el andamio
        se retira: mantener dos mapas significa mantener dos formas de los datos,
        dos manejadores de selección y dos caminos por los que puede romperse algo
        — y uno de los dos ya no se mira nunca.
      */}
      {/* Sin resultados: en el centro del mapa, que es donde se mira esperando
          eventos, y se va solo. Un mapa vacío sin explicación parece un fallo. */}
      {avisoSinResultados && (
        <div className="va__sin-resultados" role="status" aria-live="polite">
          <i className="bi bi-search" aria-hidden="true" />
          <p className="va__sin-resultados-titulo">{avisoSinResultados.titulo}</p>
          <p className="va__sin-resultados-ayuda">{avisoSinResultados.ayuda}</p>
        </div>
      )}

      <div className="va__mapa">
        <MapaPortado
          eventos={eventosParaMapa}
          tema={theme}
          enfoque={enfoqueMapa}
          onSeleccionar={abrirFicha}
          onListo={() => setMapaListo(true)}
          /*
            El panel del punto compartido: la tarjeta que sale por cada grupo que
            se forma en el mapa. Vive dentro de `MapaEventos` y estaba portada
            desde el principio; lo que faltaba era darle su estado.

            Al pulsar un grupo **no se hace zoom, se abre la lista**, y eso es
            deliberado: varios eventos en la MISMA coordenada no se separan nunca
            por mucho que se acerque el mapa. Acercarse solo los deja
            inalcanzables, apilados uno sobre otro. La lista es la única forma de
            llegar a todos, y «Acercar» queda como opción secundaria — y solo
            aparece en racimos, porque en una pila no podría cumplir lo que
            ofrece.

            El mapa solo recibe el grupo cuando su panel toca estar a la vista:
            con la ficha abierta se le pasa `null`, así los dos no pueden
            solaparse ni por descuido.
          */
          grupo={panelDeGrupo && !enFicha ? grupo : null}
          onGrupo={abrirGrupo}
          /* Para que el pin del evento que se está mirando salga resaltado, y
             para que su pila se abra sola en abanico — si no, el resaltado queda
             escondido debajo del pin de la pila. */
          eventoActivo={enFicha ?? resaltado}
          /* Los píxeles ocupados por el asomo de la hoja recogida. El mapa no
             sabe qué flota encima, así que se lo dice quien lo coloca, y el panel
             del punto se aparta en vez de taparlo. */
          huecoAbajo={esCompacta && listaAbierta ? ASOMO : 0}
          /* Han pulsado el mapa donde no había nada: recoger es cosa nuestra. */
          onFondo={() => {
            setPanelDeGrupo(false)
            setGrupo(null)
          }}
          /*
            El pin del lugar propuesto, del paso «Confirma» de crear evento.
            **Sustituyó a una retícula fija en el centro** con la que se colocaba
            el punto a ojo, y ese cambio no es de estilo: con la retícula, el
            nombre lo escribía una persona y la coordenada la ponía otra mano, así
            que «Cómo llegar» podía mandar a la gente a un sitio distinto del que
            decía el evento.

            Ahora la coordenada viene de la misma búsqueda que el nombre, y el
            mapa **no se usa para elegir sino para confirmar**: se va al sitio, se
            pone el pin, y lo único que se decide mirándolo es si es ahí.
          */
          pinPropuesto={pinPropuesto}
          /* Los pines ajenos bajan a contexto mientras se elige dónde publicar:
             la pregunta cambió de «qué puedo hacer» a «dónde pongo esto». No se
             quitan, porque los eventos de otros son parte de la respuesta. */
          atenuarPines={Boolean(pinPropuesto) || spotsAbierto}
          /*
            El modo «dónde publicar». La rejilla solo se pide y se pinta con «Ver
            el año» puesto: son ~55 polígonos y encendidos por defecto taparían
            la ciudad justo cuando hay que mirarla.
          */
          rejilla={spotsAbierto && verElAnoSpots ? resultadoSpots?.rejilla : null}
          spots={spotsAbierto ? resultadoSpots?.candidatos : null}
          spotElegido={spotElegido}
          tapado={spotsAbierto ? tapadoPorSpots : null}
          onSpot={(s) => setSpotElegido((actual) => (actual?.celda.clave === s?.celda.clave ? null : s))}
        />
      </div>{/* fin va__mapa */}

      {/*
        La portada. Se retira cuando hay mapa de verdad detrás y no a los tantos
        milisegundos: si la conexión va lenta dura más, y si el mapa ya estaba en
        caché apenas se ve. Es una espera que existe, cubierta con la marca.

        Espera las dos cosas —los datos (`loading`) y el mapa (`onListo`)—,
        porque irse con una sola dejaría ver un mapa sin pines o unos pines sin
        mapa.
      */}
      {!portadaFuera && (
        <div
          className={`va__portada${mapaListo && !loading ? ' va__portada--saliendo' : ''}`}
          onTransitionEnd={() => setPortadaFuera(true)}
          aria-hidden={!loading}
        >
          <Logo variante="apilado" size={64} titulo="Eventus" />
          <Cargando size={28} etiqueta="Cargando el mapa" />
        </div>
      )}

      {/*
        El recomendador de la apertura: la tarjeta estilo TikTok, con un evento a
        la vez y no una lista.

        La primera versión del prototipo era una lista de tres filas y fue un
        error, porque **se veía igual que el resto de la aplicación** y no llamaba
        la atención de nada. Una lista invita a repasar; esto tiene que invitar a
        mirar *una* cosa. De ahí la imagen grande, el gancho y el paso con el dedo
        —que lo hace el navegador con `scroll-snap`, así que la inercia es la del
        sistema—.

        Va centrada y **aun así no es un modal**: sin velo y sin bloquear, el mapa
        se sigue moviendo detrás. Ésa es la línea que la separa de un
        intersticial, que es el patrón más odiado de la web, y la que mantiene en
        pie la regla de que en Eventus las cosas flotan sobre el mapa y no lo
        tapan.

        Aquí **solo entran eventos pagados**, así que la tarjeta es un anuncio y no
        pasa la prueba de «si se quitara lo pagado, ¿quedaría algo útil?». Lo que
        la mantiene aceptable es todo lo demás, y ninguna de estas cuatro cosas se
        puede tocar sin volver a hablarlo: no bloquea, se descarta, sale una vez
        por sesión, y **exige coincidir** — si nada pagado coincide con los
        intereses o la zona, no hay tarjeta.

        Sin sesión no aparece nunca: un invitado no tiene gustos con los que
        coincidir, así que lo único que se le podría enseñar es publicidad a
        ciegas, y ésa no puede ser la primera pantalla de Eventus.

        Se retira cuando la releva cualquier capa —la ficha, el panel, una
        pantalla del menú— porque ocupan el centro de la pantalla las dos.
      */}
      {paraTiVisible && (
        <ParaTi
          elegidos={sugerencias}
          saliendo={paraTiSaliendo}
          onAbrir={(e) => {
            setParaTiCerrado(true)
            abrirFicha(e)
          }}
          onCerrar={() => setParaTiCerrado(true)}
          onVerTodo={() => {
            setParaTiCerrado(true)
            abrirLista()
          }}
        />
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
      {fichaVisible && capaEnCima('ficha') && (
      <Ficha
          onCalendarioDelLugar={abrirCalendarioDelLugar}
        evento={fichaVisible}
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
        grupo={grupo}
        onVolverAlGrupo={volverAlGrupo}
      />
      )}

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
      {(capaVisible === 'login' || capaVisible === 'register') && (
        <aside className={claseDeFicha(overlaySaliendo)} aria-label="Entrar en Eventus">
          <VueltaAlMenu visible={vengoDelMenu} onVolver={() => openOverlay('sideMenu')} />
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
        volver.
      */}
      {capaVisible === 'savedEvents' && (
        /*
          El `<section className="va__guardados">` es del prototipo y no es
          decoración: **es lo que coloca la tira**. `Guardados.jsx` no tiene
          posición propia —igual que `.ev-card` no tiene ancho propio—, y sin
          este envoltorio la tira caía en el flujo normal del documento en vez
          de en el borde inferior sobre el mapa.

          Es el mismo error que tenían las tarjetas dentro de la rejilla de
          Bootstrap: el componente portado era el correcto y su contenedor no.
        */
        <section
          className={`va__guardados${overlaySaliendo ? ' va__guardados--saliendo' : ''}`}
          aria-label="Eventos guardados"
        >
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

      {/*
        El formulario para pedir ser organizador.

        Antes vivía **dentro** de `ProfileModal`, que era «Mi perfil» con esta
        puerta al final. El perfil lo sustituye ahora `PerfilAsistente`, así que
        de aquel modal solo quedaba esta puerta y se abre directa: una pantalla
        cuyo único contenido vivo es un botón que lleva a otra no es una pantalla,
        es un desvío.
      */}
      {capaVisible === 'quieroOrganizar' && (
        <aside className={claseDeFicha(overlaySaliendo)} aria-label="Pedir ser organizador">
          <VueltaAlMenu visible={vengoDelMenu} onVolver={() => openOverlay('sideMenu')} />
          <Entrar
            paso="organizacion"
            soloOrganizacion
            previa={user}
            onPaso={() => {}}
            onEntrar={enviarSolicitudDeOrganizador}
            onCerrar={closeOverlay}
            error={errorDeEntrar}
            enviando={entrando}
          />
        </aside>
      )}

      {/*
        Crear y editar, en el formulario de cuatro pasos del prototipo.

        Sustituye a `CreateEventModal` y a `EditEventModal`, que eran dos
        formularios del mismo dato — y ahí está la corrección de fondo, no en el
        aspecto: con dos, se arregla un mínimo en uno, nadie se acuerda del otro,
        y el evento editado admite lo que el creado rechaza.

        El cuarto paso es la vista previa y **se pinta con `TarjetaEvento`**, el
        mismo componente de la lista. Así que no es una maqueta de cómo se verá:
        es cómo se verá.

        Y el paso 1 es lo que arregla el fallo que Daniel señaló en el prototipo:
        el nombre del lugar y su coordenada salen **siempre de la misma fuente**,
        o del catálogo de Eventus o de la búsqueda de direcciones. No se puede
        escribir un lugar suelto, porque «Cómo llegar» entrega esa coordenada a
        Google Maps y a Waze.
      */}
      {capaVisible === 'createEvent' && (
        <aside
          className={claseDeFicha(overlaySaliendo)}
          aria-label={editando ? 'Editar evento' : 'Crear evento'}
        >
          {/*
            Solo al crear. Editando se llega desde «Mis eventos» o desde el panel,
            no desde el menú, así que ofrecer la vuelta al menú mandaría a alguien
            a un sitio del que no venía. `vengoDelMenu` ya lo distingue, y esta
            condición lo hace explícito para quien lea el JSX.
          */}
          {!editando && <VueltaAlMenu visible={vengoDelMenu} onVolver={() => openOverlay('sideMenu')} />}
          <CrearEvento
            lugares={lugares}
            categorias={categories}
            /*
             * El organizador **con la forma que el panel espera**, no nuestro
             * `user` en crudo. Son tres campos con otro nombre y traducirlos aquí
             * —donde ya viven los datos— es más barato que tocar la pantalla
             * portada, que es la regla que se siguió con el mapa.
             *
             * Sin esto la cabecera decía «undefined», el contador de eventos
             * también, y —lo peor— `verificado` no existía en nuestro modelo, así
             * que el sello **«Sin verificar» salía siempre**: a una organizadora
             * acreditada la pantalla le decía que no lo estaba.
             */
            organizador={comoOrganizador}
            nota={notaDeMisEventos}
            evento={editando}
            cuantosGuardados={0}
            onIrAlLugar={(lugar) => {
              // El mapa se usa para **confirmar** el punto, no para elegirlo: se
              // va al sitio y se pone el pin, y lo único que se decide mirándolo
              // es si es ahí.
              setPinPropuesto(lugar)
              if (lugar) setEnfoqueMapa({ evento: lugar })
            }}
            onLimpiarPin={() => setPinPropuesto(null)}
            onPublicar={guardarEvento}
            onGuardar={guardarEvento}
            onCerrar={() => {
              closeOverlay()
              setEditando(null)
              setPinPropuesto(null)
              setAvisoDeCrear(null)
              setAvisoDeImagen(null)
              setAvisoDeDocumento(null)
              setImagenes({ imagenes: [], limite: 1 })
              setDocumentos([])
              // Abandonar el formulario no deja nada creado, y tampoco deja las
              // vistas previas colgando en memoria.
              limpiarPendientes()
            }}
            aviso={avisoDeCrear}
            guardando={guardandoEvento}
            cupo={editando ? null : cupo}
            onPagarEventoAdicional={pagarEventoAdicional}
            onVerPlanes={() => openOverlay('planes')}
            pagandoCupo={pagandoCupo}
            /*
             * Creando, los archivos esperan en memoria y estos manejadores solo
             * los apuntan. Editando, el evento ya existe y van al servidor en
             * cuanto se eligen, como siempre.
             *
             * El formulario no distingue los dos casos: recibe listas con la
             * misma forma y manejadores con la misma firma. Es lo que permitió
             * quitarle el `editando ?` que tenía en los dos bloques de archivos.
             */
            imagenes={editando ? imagenes.imagenes : imagenesEnEspera}
            limiteDeImagenes={editando ? imagenes.limite : limiteAlCrear}
            subiendoImagen={editando ? subiendoImagen : false}
            avisoDeImagen={avisoDeImagen}
            onSubirImagenes={
              editando
                ? subirImagenes
                : (archivos) =>
                    setNuevasImagenes((previas) =>
                      [...previas, ...archivos].slice(0, limiteAlCrear),
                    )
            }
            onQuitarImagen={
              editando
                ? quitarImagen
                : (im) => {
                    URL.revokeObjectURL(im.url)
                    setNuevasImagenes((previas) => previas.filter((a) => a !== im.archivo))
                  }
            }
            documentos={editando ? documentos : documentosEnEspera}
            subiendoDocumento={editando ? subiendoDocumento : false}
            avisoDeDocumento={avisoDeDocumento}
            onSubirDocumento={
              editando
                ? subirDocumento
                : (archivo, tipo) => setNuevoDocumento({ archivo, tipo })
            }
            onQuitarDocumento={editando ? quitarDocumento : () => setNuevoDocumento(null)}
          />
        </aside>
      )}

      {capaVisible === 'myEvents' && (
      <aside className={claseDeFicha(overlaySaliendo)} aria-label="Mis eventos">
      <VueltaAlMenu visible={vengoDelMenu} onVolver={() => openOverlay('sideMenu')} />
      <MyEventsPage
        isOpen
        onClose={closeOverlay}
        /* Editar abre el mismo formulario que crear, no un editor aparte. Y
           entra directo en «Detalles»: el lugar ya está elegido, y hacer que se
           busque otra vez sería pedir que se repita una decisión ya tomada. */
        onEnviarARevision={enviarARevision}
        avisoDeRevision={avisoDeRevision}
        onEditar={(evento) => {
          closeOverlay()
          setEditando(unoParaElPrototipo(evento, categories))
          setAvisoDeImagen(null)
          setAvisoDeDocumento(null)
          cargarImagenes(evento.id)
          cargarDocumentos(evento.id)
        }}
        categories={categories}
        onEventsChanged={loadInitialData}
      />
      </aside>
      )}

      {/*
        Promocionar un evento: la pantalla donde se compra visibilidad.

        En el prototipo era un interruptor y lo decía: «no hay pasarela de pago en
        el prototipo». Aquí es una compra de verdad, o su negativa de verdad — el
        plan Productora la incluye, el gratuito recibe un 402 con el precio.

        Va como capa flotante y no como modal, igual que soporte y que entrar: es
        algo que se hace mirando Eventus.
      */}
      {capaVisible === 'promocionar' && (
        <aside className={claseDeFicha(overlaySaliendo)} aria-label="Promocionar un evento">
          <VueltaAlMenu visible={vengoDelMenu} onVolver={() => openOverlay('sideMenu')} />
          <Promocionar
            // Solo los publicados y por delante: no se compra visibilidad para
            // algo que ya ocurrió, ni para algo que todavía no se aprueba.
            eventos={misEventos.filter((e) => !yaPaso(e) && e.estado === 'publicado')}
            estados={estadosDePromo}
            avisos={avisosDePromo}
            porPagar={porPagar}
            onPagar={pagarPromocion}
            onPromocionar={(e) => accionDePromo(e, 'promocionar', { method: 'POST' })}
            onQuitar={(e) => accionDePromo(e, 'promocionar', { method: 'DELETE' })}
            onGuardarAnuncio={(e, gancho) =>
              accionDePromo(e, 'anuncio', {
                method: 'PUT',
                body: JSON.stringify({ gancho }),
              })
            }
            onCerrar={closeOverlay}
          />
        </aside>
      )}

      {/*
        El escritorio de quien organiza. **No es su perfil**: el perfil contesta
        «¿quién es este organizador?» a un desconocido, y el panel contesta «¿cómo
        va lo mío?» a su dueño.

        Es la puerta que le faltaba a «Promocionar», que hasta ahora colgaba del
        menú lateral porque su sitio natural —la sección «Crecer» de este panel—
        no existía todavía.
      */}
      {capaVisible === 'panelOrganizador' && (
        <aside className={claseDeFicha(overlaySaliendo)} aria-label="Panel del organizador">
          <VueltaAlMenu visible={vengoDelMenu} onVolver={() => openOverlay('sideMenu')} />
          <PanelOrganizador
            organizador={comoOrganizador}
            nota={notaDeMisEventos}
            proximos={proximosMios}
            pasados={misPublicados.filter((e) => yaPaso(e))}
            pendientes={misEventos.filter((e) => e.estado !== 'publicado' && !yaPaso(e))}
            seccion={seccionDelPanel}
            onSeccion={setSeccionDelPanel}
            brecha={brecha}
            /*
             * El panel no calcula: pinta. Esta función le da a cada fila lo suyo
             * desde el detalle que ya vino en una sola petición.
             *
             * `faltan` va sin valor a propósito: sale de `completitud()` en
             * `publicacion.js`, que no está portado. Es preferible que la fila no
             * diga nada a que diga «le faltan 0 cosas», que es una afirmación y
             * además falsa.
             */
            resumenDeEvento={(evento) => {
              const fila = resumenOrg?.detalle?.find((d) => d.event_id === evento.id)
              if (!fila) return undefined
              return {
                guardados: fila.guardados,
                nota: fila.nota_media,
                cuantasResenas: fila.resenas,
              }
            }}
            gratis={CRECER_GRATIS}
            dePago={CRECER_DE_PAGO}
            onCrear={() => openOverlay('createEvent')}
            onAbrirEvento={(e) => { closeOverlay(); abrirFicha(e) }}
            /*
             * Editar abre exactamente el mismo camino que desde «Mis eventos»:
             * el formulario de cuatro pasos con sus imágenes y sus permisos
             * cargados. Un segundo camino para lo mismo es un segundo sitio donde
             * olvidarse de cargar algo.
             */
            onVerPerfil={() => openOverlay('perfilOrganizador')}
            onEvaluarEvento={abrirEvaluacion}
            onEditarEvento={(evento) => {
              closeOverlay()
              setEditando(unoParaElPrototipo(evento, categories))
              setAvisoDeImagen(null)
              setAvisoDeDocumento(null)
              cargarImagenes(evento.id)
              cargarDocumentos(evento.id)
            }}
            onPromocionar={() => openOverlay('promocionar')}
            onCerrar={closeOverlay}
          />
        </aside>
      )}

      {/*
        El perfil de quien asiste: lo suyo. Sustituye a `ProfileModal`.

        Sin seguidores —decisión del 25 de agosto—, así que no se pasan `nivel`,
        `onSeguir` ni las listas de seguimiento, y esas partes no se dibujan solas.
        Lo que queda es lo que de verdad tiene detrás: sus intereses, a qué dijo
        que iba, lo que guardó, a qué fue, y cambiar su contraseña.
      */}
      {capaVisible === 'perfil' && user && (
        <aside className={claseDeFicha(overlaySaliendo)} aria-label="Tu perfil">
          <VueltaAlMenu visible={vengoDelMenu} onVolver={() => openOverlay('sideMenu')} />
          <PerfilAsistente
            usuario={{
              nombre: user.full_name || user.username,
              correo: user.email,
              iniciales: (user.full_name || user.username || '?')
                .split(' ').filter((p) => p.length > 2).slice(0, 2)
                .map((p) => p[0]).join('').toUpperCase() || '?',
              /*
               * Los IDs sueltos, que es lo que `PerfilAsistente` compara contra
               * `categoria.id`. Antes decía `intereses?.categorias`, y ese campo
               * no existe: `/users/me/intereses` devuelve `{ intereses: [...] }`
               * con filas `{ category_id, category_name, peso }`, así que la
               * expresión daba `undefined`, caía en el `?? []` y **el bloque
               * salía vacío siempre**, tuviera intereses o no.
               *
               * Es el mismo `map` que hace `quienMira` unas líneas más arriba
               * para las recomendaciones, y por el mismo motivo.
               */
              intereses: intereses.map((x) => x.category_id),
              /*
               * El bloque «Comentarios» decía 0 desde que se portó la pantalla, y
               * no era un fallo de la llamada: **no había llamada**.
               * `PerfilAsistente` lee `usuario.comentarios` y este objeto nunca
               * lo traía, así que el `?? []` de allí se comía el vacío en
               * silencio. Mismo adaptador que usa la ficha del evento, para que
               * un comentario se lea igual en los dos sitios.
               */
              comentarios: comentariosParaElPrototipo(misComentarios, haceCuanto),
              desde: user.created_at,
            }}
            categorias={categories}
            voyAIr={misAsistencias.voyAIr}
            guardados={misGuardados}
            fui={misAsistencias.fui}
            enRevision={Boolean(user.is_organizer && !user.documents_verified)}
            esMio
            onAbrirEvento={(e) => { closeOverlay(); abrirFicha(e) }}
            onCambiarClave={() => setCambiandoClave(true)}
            onEditarDatos={() => setEditandoDatos(true)}
            onCerrar={closeOverlay}
          />
        </aside>
      )}

      {/* El comprobante, al volver de Webpay. Ver `pagos/Comprobante.jsx`. */}
      {capaVisible === 'comprobante' && (
        <aside className={claseDeFicha(overlaySaliendo)} aria-label="Comprobante de pago">
          <Comprobante
            comprobante={comprobante}
            onCerrar={() => { closeOverlay(); setComprobante(null) }}
            onIrAPromocionar={() => openOverlay('promocionar')}
            onIrAPlanes={() => openOverlay('planes')}
            onCrearEvento={() => openOverlay('createEvent')}
          />
        </aside>
      )}

      {/* El catálogo de planes. */}
      {capaVisible === 'planes' && (
        <aside className={claseDeFicha(overlaySaliendo)} aria-label="Planes de Eventus">
          <VueltaAlMenu visible={vengoDelMenu} onVolver={() => openOverlay('sideMenu')} />
          <Planes
            planes={planes}
            planActual={user?.plan ?? 'gratis'}
            planHasta={user?.plan_hasta ?? null}
            puedeContratar={Boolean(user?.is_organizer && user?.documents_verified)}
            onSuscribirse={contratarPlan}
            contratando={contratandoPlan}
            aviso={avisoDePlan}
            onPromocionar={
              user?.is_organizer ? () => openOverlay('promocionar') : undefined
            }
            onCerrar={closeOverlay}
          />
        </aside>
      )}

      {/* El calendario del recinto, encima de la ficha del evento. */}
      {calendarioVisible && capaEnCima('calendario') && (
        <aside className={claseDeFicha(calendarioSaliendo)} aria-label={`Calendario de ${calendarioVisible.evento.location}`}>
          <div className="va__ficha-cabecera">
            <div>
              <h2 className="va__ficha-titulo">{calendarioVisible.evento.location}</h2>
              {/* Los que vienen y los que ya pasaron, por separado. Juntos
                  —«24 eventos más aquí»— sumaban un año de pasado a lo que todavía
                  se puede hacer, y el número prometía más de lo que había. */}
              <p className="va__ficha-lugar">
                {calendarioVisible.cargando
                  ? 'Buscando…'
                  : (() => {
                      const pasados = calendarioVisible.eventos.filter((e) => yaPaso(e)).length
                      const porVenir = calendarioVisible.eventos.length - pasados
                      const delante = porVenir === 0
                        ? 'Ningún otro evento por venir'
                        : `${porVenir} evento${porVenir === 1 ? '' : 's'} más por venir`
                      return pasados > 0
                        ? `${delante} · ${pasados} ya ${pasados === 1 ? 'pasó' : 'pasaron'}`
                        : delante
                    })()}
              </p>
            </div>
            <button
              type="button"
              className="va__ficha-cerrar"
              onClick={() => setCalendarioDe(null)}
              aria-label="Cerrar el calendario"
            >
              <i className="bi bi-x-lg" aria-hidden="true" />
            </button>
          </div>
          <div className="va__ficha-cuerpo">
            <CalendarioLugar
              eventos={calendarioVisible.eventos}
              eventoDelDia={calendarioVisible.evento}
              onSeleccionar={(e) => { setCalendarioDe(null); abrirFicha(e) }}
            />
          </div>
        </aside>
      )}

      {/* Cambiar la contraseña. Encima del perfil, del que se llega. */}
      {claveVisible && capaEnCima('cambiandoClave') && (
        <aside className={claseDeFicha(claveSaliendo)} aria-label="Cambiar contraseña">
          <CambiarClave
            onCambiar={cambiarLaClave}
            error={avisoDeClave}
            cambiando={cambiandoLaClave}
            onCerrar={() => { setCambiandoClave(false); setAvisoDeClave(null) }}
          />
        </aside>
      )}

      {/* Editar los datos de la cuenta. Encima del perfil, igual que la
          contraseña, y por lo mismo: se llega desde ahí y se vuelve ahí. */}
      {datosVisible && capaEnCima('editandoDatos') && (
        <aside className={claseDeFicha(datosSaliendo)} aria-label="Editar mis datos">
          <EditarDatos
            usuario={user}
            onGuardar={guardarMisDatos}
            error={avisoDeDatos}
            guardando={guardandoDatos}
            onCerrar={() => { setEditandoDatos(false); setAvisoDeDatos(null) }}
          />
        </aside>
      )}

      {/*
        El perfil **público** del organizador, visto por su dueño desde el panel.

        Es la misma pantalla que ve cualquiera, con una barra de edición encima:
        si el dueño viera una versión distinta no podría saber cómo lo ven, que es
        justo para lo que entra aquí.
      */}
      {capaVisible === 'perfilOrganizador' && user && (
        <aside className={claseDeFicha(overlaySaliendo)} aria-label="Tu perfil público">
          {/* Desde el 11 sep se llega también desde el menú, no solo desde el
              panel. Las dos puertas necesitan vuelta distinta: la miga «volver al
              panel» mentiría a quien entró por el menú. */}
          <VueltaAlMenu visible={vengoDelMenu} onVolver={() => openOverlay('sideMenu')} />
          <PerfilOrganizador
            organizador={{
              name: user.organization_name || user.full_name || user.username,
              verificado: Boolean(user.documents_verified),
              tipo: user.organization_type,
              descripcion: user.organization_description,
              contacto: { sitio: user.organization_website },
              desde: user.created_at,
              events_count: misPublicados.length,
            }}
            // «Así te ven»: solo lo que el público puede ver. Un evento en
            // revisión o rechazado no sale en el perfil de nadie.
            proximos={proximosMios}
            pasados={misPublicados.filter((e) => yaPaso(e))}
            resenas={resenasDelOrganizador}
            nota={notaDeMisEventos}
            temas={aspectosDeResenas(resenasDelOrganizador)}
            esMio
            volverA="al panel"
            onVolver={vengoDelMenu ? undefined : () => openOverlay('panelOrganizador')}
            onAbrirEvento={(e) => { closeOverlay(); abrirFicha(e) }}
            onCerrar={closeOverlay}
          />
        </aside>
      )}

      {/*
        La evaluación de un evento propio: cómo le fue.

        Va **encima del panel y no en su lugar**: se llega desde «Cómo van» y se
        vuelve ahí con la flecha, que es un nivel más abajo y no otra capa hermana.
        Por eso vive en `evaluando` y no en `activeOverlay`.

        Los dos bloques de texto —lo que preguntaron antes y lo que dijeron
        después— llegan ya extraídos desde `abrirEvaluacion`. La pantalla pinta.
      */}
      {/*
        `'evaluando'` y no `'evaluacionVisible'`: el nombre tiene que ser el que
        está registrado en `ORDEN_DE_LAS_CAPAS`, no el de la variable que lo
        alimenta. Con el nombre equivocado esto fallaba **dos veces a la vez**:
        `capaEnCima` no acertaba nunca, así que la evaluación no se pintaba —
        pantalla en blanco—, y como `evaluando` sí estaba puesto, el reparto lo
        daba por la capa de encima y **escondía todas las demás**. La app se
        quedaba muerta hasta recargar, porque lo único que limpia `evaluando`
        son los botones de la pantalla que no llegaba a dibujarse.
      */}
      {evaluacionVisible && capaEnCima('evaluando') && (
        <aside className={claseDeFicha(evaluacionSaliendo)} aria-label={`Cómo fue ${evaluacionVisible.evento.name}`}>
          {evaluacionVisible.cargando ? (
            <Cargando />
          ) : (
            <EvaluacionEvento
              evento={evaluacionVisible.evento}
              nota={evaluacionVisible.nota}
              temas={evaluacionVisible.temas ?? { leidas: 0, suficientes: false, aspectos: [] }}
              resenas={evaluacionVisible.resenas ?? []}
              interes={evaluacionVisible.interes}
              comentarios={evaluacionVisible.comentarios ?? []}
              compiten={evaluacionVisible.compiten ?? []}
              onVolver={() => setEvaluando(null)}
              onCerrar={() => { setEvaluando(null); closeOverlay() }}
              onAbrirEvento={(e) => { setEvaluando(null); closeOverlay(); abrirFicha(e) }}
              onIrAComentarios={(e) => { setEvaluando(null); closeOverlay(); abrirFicha(e) }}
            />
          )}
        </aside>
      )}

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
      {capaVisible === 'reportIncident' && (
        <aside className={claseDeFicha(overlaySaliendo)} aria-label="Soporte">
          <VueltaAlMenu visible={vengoDelMenu} onVolver={() => openOverlay('sideMenu')} />
          <Soporte
            tickets={misTickets}
            evento={enFicha}
            onEnviar={enviarTicket}
            onCerrar={closeOverlay}
          />
        </aside>
      )}

    </div>
  )
}

export default App
