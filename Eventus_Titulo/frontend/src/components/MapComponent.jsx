import { useEffect, useMemo, useRef } from 'react'
import * as maplibregl from 'maplibre-gl'
import { useTheme } from '../ui/useTheme'

// Estilos GL de CARTO (vector tiles, WebGL) — misma familia visual que el
// raster que se usaba antes, pero renderizados por GPU: zoom/pan mucho
// más fluido, sin API key.
const STYLE_LIGHT = 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json'
const STYLE_DARK = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json'

const SANTIAGO_CENTER = [-70.6693, -33.4489] // MapLibre usa [lng, lat]
const DEFAULT_ZOOM = 13

// Fuente GeoJSON con clustering nativo de MapLibre (Supercluster por dentro,
// gratis, sin dependencia nueva). clusterRadius en píxeles de pantalla —
// un poco más grande que el pin (60px) para que no queden pines pegados
// sin agruparse. clusterMaxZoom: desde ese zoom en adelante ya no agrupa,
// se ven todos los eventos individuales.
const SOURCE_ID = 'events-source'
const CLUSTER_RADIUS = 60
const CLUSTER_MAX_ZOOM = 14

// Ícono de "centrar mapa": aguja de brújula (N + flecha norte, mitad
// rellena / mitad hueca), en fill #333 para calzar con el mismo tono que
// los íconos +/- nativos de MapLibre. Además de recentrar, el botón
// resetea la rotación al norte, así que el ícono también es literal.
const RECENTER_ICON = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="29" height="29" viewBox="0 0 29 29"><text x="14.5" y="10.5" font-family="Arial, Helvetica, sans-serif" font-size="9" font-weight="700" fill="#333" text-anchor="middle">N</text><path d="M14.5 12.5 L19.5 19 L9.5 19 Z" fill="#333"/><path d="M9.5 19 L19.5 19 L14.5 26.5 Z" fill="none" stroke="#333" stroke-width="1.3" stroke-linejoin="round"/></svg>'
)}`

// Pin "monocromo con acento": la gota se mantiene en un tono neutro (no
// compite con el mapa) y cada categoría se distingue por su ícono Bootstrap
// más un anillo de color detrás — mismo lenguaje visual acordado en el
// mockup de opciones (estilo C).
// Paleta curada para las categorías semilla del backend (routes/categories.py).
// Cualquier categoría nueva que no esté en esta lista recibe un color
// determinístico vía hashHue(), para no romper si se agregan categorías
// desde el panel de admin.
const CATEGORY_ACCENTS = {
  'palette': '#A855B0',       // Arte y Cultura
  'trophy': '#D97A34',        // Deportes
  'laptop': '#3F7FE0',        // Tecnología
  'fork-knife': '#D64545',    // Gastronomía
  'music-note': '#1FA394',    // Música
  'book': '#4F9B57',          // Educación
  'briefcase': '#5C6B87',     // Negocios
  'people': '#E0668C',        // Familiar
}

function hashHue(text) {
  let hash = 0
  for (let i = 0; i < text.length; i++) {
    hash = (hash << 5) - hash + text.charCodeAt(i)
    hash |= 0
  }
  return Math.abs(hash) % 360
}

function categoryAccentColor(category) {
  const icon = category?.icon
  if (icon && CATEGORY_ACCENTS[icon]) return CATEGORY_ACCENTS[icon]
  const seed = category?.name || icon || 'default'
  return `hsl(${hashHue(seed)}, 55%, 52%)`
}

// Arma la colección GeoJSON que alimenta la fuente con clustering. Cada
// feature lleva solo lo mínimo (id, ícono, color) — las propiedades viajan
// por el worker interno de Supercluster, así que mejor que sean primitivas.
function buildEventsGeoJSON(events, categoryById) {
  return {
    type: 'FeatureCollection',
    features: (events || [])
      .filter(event => event.latitude && event.longitude)
      .map(event => {
        const category = categoryById.get(event.category_id)
        return {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [event.longitude, event.latitude] },
          properties: {
            eventId: event.id,
            icon: category?.icon || 'calendar-event',
            color: categoryAccentColor(category),
          },
        }
      }),
  }
}

// Construye el elemento DOM de un evento individual: gota oscura + aro de
// color + ícono Bootstrap blanco centrado. Se pasa como `element` al
// Marker de MapLibre en vez de usar su marcador sólido por defecto.
function buildEventMarkerElement(icon, color) {
  const el = document.createElement('div')
  el.className = 'category-marker'

  const shape = document.createElement('div')
  shape.className = 'category-marker-shape'

  const badge = document.createElement('div')
  badge.className = 'category-marker-badge'
  badge.style.borderColor = color

  const iconEl = document.createElement('i')
  iconEl.className = `bi bi-${icon}`

  badge.appendChild(iconEl)
  shape.appendChild(badge)
  el.appendChild(shape)

  return el
}

// Construye el elemento DOM de un cluster: burbuja circular (sin cola, no
// apunta a un lugar puntual sino que representa una zona) con la cantidad
// de eventos agrupados. Usa los mismos tokens --marker-ink/--marker-icon
// que los pines individuales para que se lea como parte de la misma
// familia visual, invirtiendo igual entre tema claro/oscuro.
function buildClusterMarkerElement(pointCount, pointCountLabel) {
  const el = document.createElement('div')
  const tier = pointCount < 10 ? 'sm' : pointCount < 50 ? 'md' : 'lg'
  el.className = `cluster-marker cluster-marker--${tier}`
  el.textContent = pointCountLabel
  return el
}

// Agrega el botón de "centrar mapa" como un tercer botón dentro del mismo
// grupo visual (misma caja redondeada) que ya arma NavigationControl para
// +/-, en vez de un control aparte. NavigationControl expone su contenedor
// como `_container` (API interna, sin tipo público, pero estable en la
// práctica) — evita reimplementar zoom in/out solo para compartir caja.
function attachRecenterButton(navControl, onClick) {
  const button = document.createElement('button')
  button.type = 'button'
  button.setAttribute('aria-label', 'Centrar mapa')
  button.title = 'Centrar mapa'
  button.addEventListener('click', onClick)

  const icon = document.createElement('span')
  icon.className = 'maplibregl-ctrl-icon'
  icon.style.backgroundImage = `url("${RECENTER_ICON}")`
  icon.setAttribute('aria-hidden', 'true')

  button.appendChild(icon)
  navControl._container.appendChild(button)
}

// Da de alta la fuente con clustering si todavía no existe. Hace falta
// llamarla tanto al cargar el mapa como después de cada setStyle() (cambio
// de tema): setStyle reemplaza el estilo completo, así que se lleva
// consigo cualquier fuente/capa agregada en tiempo de ejecución. Los
// marcadores (elementos DOM aparte) no se ven afectados por esto.
function ensureEventsSource(map, geojson) {
  if (map.getSource(SOURCE_ID)) return
  map.addSource(SOURCE_ID, {
    type: 'geojson',
    data: geojson,
    cluster: true,
    clusterRadius: CLUSTER_RADIUS,
    clusterMaxZoom: CLUSTER_MAX_ZOOM,
  })
}

// Sincroniza los marcadores DOM con lo que la fuente-cluster dice que
// corresponde mostrar en el viewport/zoom actual. Se llama en cada
// 'render' del mapa (patrón oficial de MapLibre/Mapbox para "clusters con
// marcadores HTML") — es barato: solo arma un mapa id→feature y reutiliza
// los Marker ya creados en vez de recrearlos, así que no repite el bug de
// destruir/reconstruir todo en cada frame.
function updateMarkers(map, refs) {
  if (!map.getSource(SOURCE_ID) || !map.isSourceLoaded(SOURCE_ID)) return

  const features = map.querySourceFeatures(SOURCE_ID)
  const wanted = new Map()

  features.forEach(feature => {
    const props = feature.properties
    if (props.cluster) {
      wanted.set(`c${props.cluster_id}`, {
        coords: feature.geometry.coordinates,
        isCluster: true,
        clusterId: props.cluster_id,
        pointCount: props.point_count,
        pointCountLabel: String(props.point_count_abbreviated ?? props.point_count),
      })
    } else {
      wanted.set(`e${props.eventId}`, {
        coords: feature.geometry.coordinates,
        isCluster: false,
        eventId: props.eventId,
        icon: props.icon,
        color: props.color,
      })
    }
  })

  const cache = refs.markersCacheRef.current
  const next = {}

  wanted.forEach((entry, id) => {
    let marker = cache[id]
    if (!marker) {
      if (entry.isCluster) {
        const el = buildClusterMarkerElement(entry.pointCount, entry.pointCountLabel)
        el.addEventListener('click', e => {
          e.stopPropagation()
          // Lee la posición actual del marcador (no la del closure): puede
          // haberse reubicado en renders posteriores desde que se creó.
          const center = marker.getLngLat()
          const source = map.getSource(SOURCE_ID)
          if (!source) return // pudo desaparecer si justo cambió el tema
          source
            .getClusterExpansionZoom(entry.clusterId)
            .then(zoom => map.easeTo({ center, zoom }))
            .catch(() => {})
        })
        marker = new maplibregl.Marker({ element: el, anchor: 'center' })
      } else {
        const el = buildEventMarkerElement(entry.icon, entry.color)
        el.addEventListener('click', e => {
          e.stopPropagation()
          const event = refs.eventsByIdRef.current.get(entry.eventId)
          if (event) refs.onEventSelectRef.current(event)
        })
        marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
      }
      marker.setLngLat(entry.coords).addTo(map)
    } else {
      marker.setLngLat(entry.coords)
    }
    next[id] = marker
  })

  Object.keys(cache).forEach(id => {
    if (!next[id]) cache[id].remove()
  })

  refs.markersCacheRef.current = next
}

const MapComponent = ({ events, categories, onEventSelect }) => {
  // El hook del prototipo devuelve `tema` ('light' | 'dark') y no `isDark`: la
  // preferencia puede ser 'system', y entonces solo el tema resuelto dice cuál
  // de los dos estilos de mapa cargar.
  const { tema } = useTheme()
  const isDark = tema === 'dark'
  const containerRef = useRef(null)
  const mapRef = useRef(null)
  const isFirstStyleRun = useRef(true)

  const categoryById = useMemo(() => {
    const map = new Map()
    ;(categories || []).forEach(category => map.set(category.id, category))
    return map
  }, [categories])

  // Refs "siempre al día" para que el listener persistente de 'render' (se
  // registra una sola vez) y los click handlers de marcadores cacheados
  // (pueden vivir varios renders) nunca llamen a una versión vieja.
  const markersCacheRef = useRef({})
  const eventsByIdRef = useRef(new Map())
  const categoryByIdRef = useRef(categoryById)
  const onEventSelectRef = useRef(onEventSelect)
  const eventsRef = useRef(events)

  eventsByIdRef.current = new Map((events || []).map(event => [event.id, event]))
  categoryByIdRef.current = categoryById
  onEventSelectRef.current = onEventSelect
  eventsRef.current = events

  // Crear el mapa una sola vez
  useEffect(() => {
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: isDark ? STYLE_DARK : STYLE_LIGHT,
      center: SANTIAGO_CENTER,
      zoom: DEFAULT_ZOOM,
      attributionControl: true,
    })

    const navControl = new maplibregl.NavigationControl({ showCompass: false })
    map.addControl(navControl, 'bottom-right')
    attachRecenterButton(navControl, () => {
      map.flyTo({ center: SANTIAGO_CENTER, zoom: DEFAULT_ZOOM, bearing: 0, pitch: 0 })
    })

    const refs = { markersCacheRef, eventsByIdRef, categoryByIdRef, onEventSelectRef }

    map.on('load', () => {
      ensureEventsSource(map, buildEventsGeoJSON(eventsRef.current, categoryByIdRef.current))
    })
    map.on('render', () => updateMarkers(map, refs))

    mapRef.current = map

    return () => {
      Object.values(markersCacheRef.current).forEach(marker => marker.remove())
      markersCacheRef.current = {}
      map.remove()
      mapRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Cambiar el estilo (claro/oscuro): setStyle() se lleva puesta la fuente
  // con clustering (es parte del estilo), así que hay que quitar los
  // marcadores actuales y volver a agregar la fuente cuando el estilo
  // nuevo termine de cargar — el listener de 'render' (nunca se
  // desregistra) se encarga solo de repoblar los marcadores desde ahí.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    // El mapa ya nace con el estilo correcto; evitamos recargarlo de nuevo
    // al montar y solo reaccionamos a cambios reales de tema.
    if (isFirstStyleRun.current) {
      isFirstStyleRun.current = false
      return
    }
    Object.values(markersCacheRef.current).forEach(marker => marker.remove())
    markersCacheRef.current = {}
    map.setStyle(isDark ? STYLE_DARK : STYLE_LIGHT)
    map.once('style.load', () => {
      ensureEventsSource(map, buildEventsGeoJSON(eventsRef.current, categoryByIdRef.current))
    })
  }, [isDark])

  // Actualizar los datos de la fuente cuando cambian los eventos o las
  // categorías. Si la fuente todavía no existe (mapa recién montado, o
  // recién se disparó un setStyle), no hace nada — el 'load' / 'style.load'
  // correspondiente ya va a usar la versión más reciente vía los refs.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const source = map.getSource(SOURCE_ID)
    if (source) source.setData(buildEventsGeoJSON(events, categoryById))
  }, [events, categoryById])

  return (
    <div
      ref={containerRef}
      className="map-container"
      style={{ height: '100vh', width: '100%', minHeight: '100vh' }}
    />
  )
}

export default MapComponent
