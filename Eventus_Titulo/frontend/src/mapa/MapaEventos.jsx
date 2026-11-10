import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Maplibre, { AttributionControl, Layer, Marker, NavigationControl, Source } from 'react-map-gl/maplibre'
import urlDelWorker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import './mapa.css'
import Button from '../ui/Button'
import { Cargando } from '../marca'
import { colorDeCategoria, iconoDeCategoria } from './categorias'

/*
 * MapLibre con su worker empaquetado por Vite.
 *
 * MapLibre 6 viene en tres módulos —el principal, uno compartido y el worker— y
 * busca el worker al lado de su archivo principal, con una ruta que arma en
 * tiempo de ejecución. Vite no ve esa ruta, así que el build no copiaba el
 * worker: el servidor contestaba la página HTML de respaldo, el mapa no
 * terminaba de cargar nunca y la portada no se iba. En desarrollo no pasa
 * porque Vite sirve `node_modules` tal cual. Lo cazó el ensayo de la imagen de
 * producción del 10 de noviembre de 2026.
 *
 * `?worker&url` hace que Vite empaquete el worker con lo que importa y devuelva
 * su dirección; `react-map-gl` acepta la librería como promesa en `mapLib`.
 */
const maplibreConWorker = import('maplibre-gl').then((maplibre) => {
  maplibre.setWorkerUrl(urlDelWorker)
  return maplibre
})

const ID_FUENTE = 'eventos'
const ID_CELDAS = 'celdas-del-ano'

/*
 * El azul de marca para la rejilla, **uno por tema**.
 *
 * Van como literales y no como `var(--ev-…)` porque MapLibre pinta en WebGL: no
 * resuelve variables de CSS, así que un `var()` aquí no se ve —sale
 * transparente— y el fallo es silencioso.
 *
 * Y hay dos porque el token cambia de valor entre temas: el azul profundo del
 * modo claro sobre el mapa oscuro queda casi invisible al 30 % de opacidad, así
 * que la capa parecería no haberse encendido. Son los mismos valores que
 * `--ev-brand` en cada tema; si allí cambian, aquí también.
 */
const COLOR_REJILLA = { light: '#1E3A8A', dark: '#60A5FA' }

/** Estilos generados por scripts/generar-estilos-mapa.mjs. */
const ESTILOS = {
  light: '/mapa/eventus-claro.json',
  dark: '/mapa/eventus-oscuro.json',
}

const VISTA_INICIAL = { longitude: -70.6693, latitude: -33.4489, zoom: 12 }

/* ------------------------------------------------------------------------- */

/**
 * Mapa de eventos con agrupación.
 *
 * Dos decisiones que conviene entender antes de tocar esto:
 *
 * 1. Los grupos los calcula MapLibre en un worker (`cluster: true` en la
 *    fuente), pero se dibujan como marcadores del DOM en vez de capas de
 *    círculos. Con la agrupación activa hay pocos marcadores visibles a la
 *    vez, así que el coste es bajo y a cambio se pueden usar los iconos de
 *    Bootstrap, los tokens de color, el foco de teclado y las transiciones
 *    CSS — nada de eso existe dentro de una capa de MapLibre.
 *
 * 2. Al pulsar un grupo se abre una lista con scroll, no se hace zoom. Esto
 *    es deliberado: varios eventos en la MISMA coordenada no se separan
 *    nunca, por mucho que se acerque el mapa. Acercarse solo los deja
 *    inalcanzables, apilados uno sobre otro. La lista es la única forma de
 *    llegar a todos, y el botón «Acercar» queda como opción secundaria.
 *
 * 3. `maplibre-gl` está fijado en la v5 a propósito, no por descuido. La v6
 *    carga su worker de tiles por HTTP resolviendo la ruta contra
 *    `import.meta.url`, y tanto Vite en desarrollo como el bundle de
 *    producción dejan esa URL apuntando a una carpeta donde el archivo no
 *    existe: el worker da 404, ningún tile se decodifica y el mapa sale en
 *    blanco con el estilo y la atribución ya cargados. La v5 lleva el worker
 *    inlineado como blob, así que no hay ruta que resolver. Es además la
 *    versión contra la que está construido react-map-gl 8.
 */
/** Cuántos eventos de una pila se abren en abanico; el resto, al panel. */
const EN_EL_ABANICO = 5

/** Radio del abanico en píxeles de pantalla. */
const RADIO_ABANICO = 58

/**
 * Dónde va cada círculo del abanico, en píxeles respecto del punto.
 *
 * Reparte `n` posiciones en un círculo empezando arriba —`-90°`— porque el pin
 * se ancla por su punta y lo de abajo queda pisando el sitio exacto. `y` crece
 * hacia abajo, como en pantalla, para que el mismo par sirva para el `translate`
 * de CSS y para las patitas en SVG.
 */
const posicionesDelAbanico = (n) =>
  Array.from({ length: n }, (_, i) => {
    const angulo = (-90 + (360 / n) * i) * (Math.PI / 180)
    return {
      x: Math.round(Math.cos(angulo) * RADIO_ABANICO),
      y: Math.round(Math.sin(angulo) * RADIO_ABANICO),
    }
  })

/**
 * Varios eventos en la misma coordenada exacta: un pin que se abre en abanico.
 *
 * Lo que se mueve **no** es el marcador sino un envoltorio dentro de él: los
 * `Marker` de MapLibre siguen anclados a la coordenada real —así el abanico no
 * se despega del sitio al mover o hacer zoom— y la separación es un `transform`
 * que el navegador compone en la GPU. Animar la posición del marcador, en
 * cambio, obligaría a recalcular la proyección en cada fotograma.
 *
 * Las patitas van en un SVG detrás y sin recibir clics: son lo que dice que los
 * círculos salen todos del mismo punto y no son eventos repartidos por la zona.
 */
const Pila = ({ pila, abierta, eventoActivo, onAlternar, onElegir, onVerTodos }) => {
  const alAbanico = pila.eventos.slice(0, EN_EL_ABANICO)
  const resto = pila.total - alAbanico.length
  // El «+N» ocupa una posición más del anillo: si no, quedaría encima de uno.
  const posiciones = posicionesDelAbanico(alAbanico.length + (resto > 0 ? 1 : 0))
  const radio = RADIO_ABANICO + 2

  return (
    <div className={`mapa-pila${abierta ? ' mapa-pila--abierta' : ''}`}>
      {abierta && (
        <svg
          className="mapa-pila__patas"
          width={radio * 2}
          height={radio * 2}
          viewBox={`0 0 ${radio * 2} ${radio * 2}`}
          aria-hidden="true"
        >
          {posiciones.map((p, i) => (
            <line key={i} x1={radio} y1={radio} x2={radio + p.x} y2={radio + p.y} />
          ))}
        </svg>
      )}

      {alAbanico.map((ev, i) => (
        <button
          key={ev.id}
          type="button"
          className={`mapa-pila__hoja mapa-pin${
            eventoActivo?.id === ev.id ? ' mapa-pin--activo' : ''
          }`}
          style={{
            '--_color': colorDeCategoria(ev.category_id),
            '--_dx': `${posiciones[i].x}px`,
            '--_dy': `${posiciones[i].y}px`,
            '--_orden': i,
          }}
          // Sin abrir, los del abanico están debajo del pin y no deben recibir
          // ni clics ni foco: el único mando es el pin.
          tabIndex={abierta ? 0 : -1}
          aria-hidden={!abierta}
          // El clic en un marcador burbujea hasta el contenedor del mapa, que es
          // de donde MapLibre saca su evento `click`: sin cortarlo aquí, el
          // manejador que cierra el abanico se dispararía a la vez.
          onClick={(e) => {
            e.stopPropagation()
            onElegir(ev)
          }}
          aria-label={ev.name}
          title={ev.name}
        >
          <i className={`bi bi-${iconoDeCategoria(ev.category_name)}`} aria-hidden="true" />
        </button>
      ))}

      {resto > 0 && (
        <button
          type="button"
          className="mapa-pila__resto"
          style={{
            '--_dx': `${posiciones[alAbanico.length].x}px`,
            '--_dy': `${posiciones[alAbanico.length].y}px`,
            '--_orden': alAbanico.length,
          }}
          tabIndex={abierta ? 0 : -1}
          aria-hidden={!abierta}
          onClick={(e) => {
            e.stopPropagation()
            onVerTodos()
          }}
          aria-label={`Ver la lista de los ${pila.total} eventos de este punto`}
        >
          +{resto}
        </button>
      )}

      {/* El pin de la pila: dos bordes asomando detrás dicen que hay varios, y
          el número dice cuántos. Abierto se encoge a un punto, que es de donde
          salen las patitas. */}
      <button
        type="button"
        className="mapa-pila__pin mapa-pin"
        onClick={(e) => {
          e.stopPropagation()
          onAlternar()
        }}
        aria-expanded={abierta}
        aria-label={
          abierta
            ? 'Cerrar los eventos de este punto'
            : `Separar los ${pila.total} eventos de este punto`
        }
      >
        <span className="mapa-pila__cuenta">{pila.total}</span>
      </button>
    </div>
  )
}

/**
 * El grupo abierto no es estado de aquí, sino de quien manda: el panel del punto
 * compartido y la ficha del evento ocupan el mismo sitio de la pantalla, así que
 * quién se ve es una decisión de la vista, no del mapa. Este componente pide
 * abrir un grupo (`onGrupo`) y pinta el que le llega (`grupo`); si no le llega
 * ninguno, no hay panel. Así los dos no pueden solaparse ni por descuido.
 */
const MapaEventos = ({
  eventos = [],
  tema = 'light',
  eventoActivo,
  enfoque,
  // `{ eventos, sello }`: encuadra un conjunto entero, no un punto. Lo pide el
  // perfil del organizador para enseñar dónde trabaja.
  encuadre,
  // Han pulsado el mapa donde no había nada. El mapa no sabe qué flota encima,
  // así que solo avisa; recoger es cosa de quien lo monta.
  onFondo,
  grupo: grupoAbierto = null,
  onGrupo,
  onSeleccionar,
  // Píxeles que hay ocupados en el borde inferior por algo de la vista —en un
  // celular, el asomo de la hoja de eventos recogida—. El mapa no sabe qué flota
  // encima de él, así que quien lo coloca se lo dice, y el panel del punto se
  // aparta en vez de taparlo.
  huecoAbajo = 0,
  // Se avisa una sola vez, cuando el mapa ya pintó. Lo pide la portada de la
  // vista de app, que se retira cuando hay mapa de verdad detrás y no a los
  // tantos milisegundos.
  onListo,
  /*
   * El modo «dónde publicar». Tres cosas y ni una más, porque tres familias
   * visuales a la vez es el techo de lo legible: las celdas del año al fondo,
   * los pines de eventos atenuados en medio y los candidatos encima.
   *
   * `rejilla`: `[{ celda, intensidad }]`, apagada por defecto en la vista.
   * `spots`: los candidatos, ya puntuados y ordenados.
   */
  rejilla = null,
  spots = null,
  spotElegido = null,
  // Lo que tapa la tarjeta de «dónde publicar»: `{ abajo, izquierda }` en
  // píxeles. Encuadrar y centrar se hace en el hueco libre, no en la pantalla.
  tapado = null,
  onSpot,
  // Los pines ajenos bajan a contexto: la pregunta cambió de «qué puedo hacer»
  // a «dónde publico», y ahí los eventos de otros importan como competencia y no
  // como plan. No se quitan, porque la competencia es parte de la respuesta.
  atenuarPines = false,
  /*
   * El pin de un lugar propuesto: `{ latitude, longitude, nombre }`.
   *
   * Lo usa el paso de confirmación de «crear evento». **Sustituyó a una retícula
   * fija en el centro** con la que se colocaba el punto a ojo, y ese cambio no es
   * de estilo: con la retícula, el nombre lo escribía una persona y la coordenada
   * la ponía otra mano, así que «Cómo llegar» podía mandar a la gente a un sitio
   * distinto del que decía el evento. Ahora la coordenada viene de la misma
   * búsqueda que el nombre, y el mapa **no se usa para elegir sino para
   * confirmar**: se va al sitio, se pone el pin, y lo único que se decide
   * mirándolo es si es ahí.
   */
  pinPropuesto = null,
}) => {
  const mapaRef = useRef(null)
  const [listos, setListos] = useState(false)
  // Cambiar de tema no es un retoque de color: el mapa se trae otro JSON de
  // estilo entero y vuelve a pedir teselas. Mientras dura se ve a medio pintar,
  // así que se tapa con el indicador de la marca. Dura lo que dure, no un
  // tiempo fijo: se apaga con `idle`.
  const [revistiendo, setRevistiendo] = useState(false)
  const [marcadores, setMarcadores] = useState([])
  // Qué pila está abierta en abanico. Es estado del mapa y no de la vista: no
  // saca ningún panel ni tapa nada, es la forma del marcador.
  const [pilaAbierta, setPilaAbierta] = useState(null)

  // Al montar no: ahí no se está revistiendo nada, se está cargando por primera
  // vez, y de eso se ocupa la portada.
  const temaAnterior = useRef(tema)
  useEffect(() => {
    if (temaAnterior.current === tema) return
    temaAnterior.current = tema
    setRevistiendo(true)
  }, [tema])

  const geojson = useMemo(
    () => ({
      type: 'FeatureCollection',
      features: eventos
        .filter((e) => Number.isFinite(Number(e.latitude)) && Number.isFinite(Number(e.longitude)))
        .map((e) => ({
          type: 'Feature',
          id: e.id,
          geometry: { type: 'Point', coordinates: [Number(e.longitude), Number(e.latitude)] },
          // Las propiedades cruzan a un worker, así que solo van datos
          // serializables y planos.
          properties: {
            id: e.id,
            name: e.name,
            date: e.date,
            location: e.location,
            category_id: e.category_id ?? null,
            category_name: e.category?.name ?? null,
          },
        })),
    }),
    [eventos],
  )

  /* Las celdas, como polígonos. `intensidad` ya viene normalizada de 0 a 1. */
  const geojsonDeRejilla = useMemo(
    () => ({
      type: 'FeatureCollection',
      features: (rejilla ?? []).map(({ celda, intensidad, anillo }) => ({
        type: 'Feature',
        id: celda.clave,
        geometry: { type: 'Polygon', coordinates: [anillo] },
        properties: { clave: celda.clave, intensidad },
      })),
    }),
    [rejilla],
  )

  /*
   * Debajo de qué capa se meten las celdas. Se busca la primera capa de
   * símbolos del estilo generado —los nombres de calle y de comuna— para que la
   * rejilla no los tape. Si no hay ninguna, `undefined` y se pinta encima de
   * todo, que es peor pero no rompe nada.
   */
  const [primeraEtiqueta, setPrimeraEtiqueta] = useState(null)
  const buscarEtiquetas = useCallback(() => {
    const mapa = mapaRef.current?.getMap?.()
    if (!mapa) return
    const simbolo = mapa.getStyle()?.layers?.find((l) => l.type === 'symbol')
    setPrimeraEtiqueta(simbolo?.id ?? null)
  }, [])

  /**
   * Lee de la fuente lo que hay ahora en pantalla y lo reparte en grupos y
   * eventos sueltos. `querySourceFeatures` devuelve repetidos en los bordes de
   * los tiles, de ahí los Map por id.
   */
  const recalcular = useCallback(() => {
    const mapa = mapaRef.current?.getMap?.()
    if (!mapa || !mapa.getSource(ID_FUENTE)) return

    let rasgos
    try {
      rasgos = mapa.querySourceFeatures(ID_FUENTE)
    } catch {
      // La fuente puede no estar lista todavía durante el primer render.
      return
    }

    const grupos = new Map()
    const puntos = new Map()

    for (const r of rasgos) {
      const p = r.properties ?? {}
      if (p.cluster) {
        if (!grupos.has(p.cluster_id)) {
          grupos.set(p.cluster_id, {
            tipo: 'grupo',
            clave: `g-${p.cluster_id}`,
            clusterId: p.cluster_id,
            total: p.point_count,
            etiqueta: p.point_count_abbreviated ?? p.point_count,
            lng: r.geometry.coordinates[0],
            lat: r.geometry.coordinates[1],
          })
        }
      } else if (!puntos.has(p.id)) {
        puntos.set(p.id, {
          tipo: 'evento',
          clave: `e-${p.id}`,
          evento: p,
          lng: r.geometry.coordinates[0],
          lat: r.geometry.coordinates[1],
        })
      }
    }

    /*
     * Los que comparten coordenada exacta se juntan en una pila.
     *
     * Acercarse no los separa —el zoom no cambia que estén en el mismo metro—,
     * así que dibujados uno a uno quedaban exactamente encima, solo el último se
     * veía y era el único que se podía pulsar. La pila los cuenta y se abre en
     * abanico, que es la única manera de verlos todos sin salir del mapa.
     */
    const porCoordenada = new Map()
    for (const punto of puntos.values()) {
      const clave = `${punto.lng},${punto.lat}`
      if (!porCoordenada.has(clave)) porCoordenada.set(clave, [])
      porCoordenada.get(clave).push(punto)
    }

    const sueltos = []
    for (const [clave, deAqui] of porCoordenada) {
      if (deAqui.length === 1) {
        sueltos.push(deAqui[0])
        continue
      }
      sueltos.push({
        tipo: 'pila',
        clave: `p-${clave}`,
        lng: deAqui[0].lng,
        lat: deAqui[0].lat,
        total: deAqui.length,
        // En orden cronológico: si hay que dejar fuera a alguno del abanico, que
        // sean los más lejanos en el tiempo, no los que salgan del índice.
        eventos: deAqui
          .map((p) => p.evento)
          .sort((a, b) => new Date(a.date) - new Date(b.date)),
      })
    }

    setMarcadores([...grupos.values(), ...sueltos])
  }, [])

  /**
   * Encuadrar un conjunto de eventos.
   *
   * Lo usan dos cosas distintas y por eso está suelto: el encuadre inicial de
   * todo lo cargado, y «ver los eventos de este organizador», que pide lo mismo
   * sobre un subconjunto. Duplicar la cuenta de los bordes en dos sitios era
   * pedir que se separaran.
   */
  const encuadrar = useCallback((coords, duracion = 700) => {
    const mapa = mapaRef.current?.getMap?.()
    if (!mapa || coords.length === 0) return

    // Un solo punto no tiene extensión: encuadrarlo daría zoom máximo.
    if (coords.length === 1) {
      mapa.easeTo({ center: coords[0], zoom: 14, duration: duracion })
      return
    }

    const lngs = coords.map((c) => c[0])
    const lats = coords.map((c) => c[1])
    mapa.fitBounds(
      [
        [Math.min(...lngs), Math.min(...lats)],
        [Math.max(...lngs), Math.max(...lats)],
      ],
      { padding: 90, maxZoom: 15, duration: duracion },
    )
  }, [])

  // Encuadrar los eventos cargados en vez de dejar Santiago fijo: si un día
  // hay eventos en otra ciudad, el mapa los encuentra solo.
  useEffect(() => {
    if (!listos || geojson.features.length === 0) return
    encuadrar(geojson.features.map((f) => f.geometry.coordinates))
  }, [geojson, listos, encuadrar])

  /**
   * «Enséñame todo lo de este organizador», desde su perfil.
   *
   * Va con `sello` por lo mismo que `enfoque`: es una orden, no un estado. Sin
   * él, volver a pulsarlo tras mover el mapa a mano no haría nada.
   */
  useEffect(() => {
    if (!listos || !encuadre?.eventos?.length) return
    encuadrar(
      encuadre.eventos
        .filter((e) => Number.isFinite(Number(e.longitude)) && Number.isFinite(Number(e.latitude)))
        .map((e) => [Number(e.longitude), Number(e.latitude)]),
      900,
    )
  }, [encuadre, listos, encuadrar])

  /**
   * Llevar el mapa hasta un evento concreto.
   *
   * Va con `sello` y no solo con el evento porque la acción es «llévame ahí»,
   * no «este es el evento activo»: si vuelves a pulsar Ver sobre el mismo
   * evento después de haber movido el mapa a mano, tiene que volver a
   * centrarlo, y comparando solo el evento el efecto no se enteraría.
   *
   * Ojo con lo que promete el zoom: acercarse **no** separa eventos que
   * comparten coordenada exacta —los cinco del Estadio Nacional siguen
   * apilados a cualquier zoom—, así que esto centra y encuadra, pero quien
   * llega a un punto compartido sigue necesitando el panel del grupo.
   */
  useEffect(() => {
    const mapa = mapaRef.current?.getMap?.()
    const evento = enfoque?.evento
    if (!mapa || !listos || !evento) return

    const lng = Number(evento.longitude)
    const lat = Number(evento.latitude)
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) return

    // Nunca alejar: la orden es «acércame a esto». Si ya estabas más cerca de
    // 16.5, un zoom fijo te sacaría del detalle que estabas mirando.
    mapa.easeTo({
      center: [lng, lat],
      zoom: Math.max(mapa.getZoom(), 16.5),
      padding: { top: 0, right: 0, bottom: tapado?.abajo ?? 0, left: tapado?.izquierda ?? 0 },
      duration: 900,
    })
    // `tapado` no dispara: la orden es el enfoque, la tarjeta solo dice dónde caber.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enfoque, listos])

  /*
   * Los candidatos, a la vista y fuera de debajo de la tarjeta.
   *
   * Sin esto el mapa se quedaba donde estuviera al abrir «dónde publicar», y la
   * tarjeta —que ocupa la mitad baja— tapaba justo las zonas que recomendaba.
   * La lista y el mapa son una sola selección; si no se ven a la vez, no lo son.
   *
   * Se encuadra cuando cambia **qué** se recomienda (la clave de las cinco
   * celdas), no cada vez que llega una respuesta: cambiar la franja y recibir
   * las mismas cinco zonas no debe mover la cámara.
   */
  const clavesSpots = (spots ?? []).map((s) => s.celda.clave).join('|')
  const ARRIBA = 170 // la barra de búsqueda, las dos tiras de filtros y medio pin
  // De la tarjeta solo cuentan los saltos grandes —cambiar de lado, girar el
  // teléfono, redimensionar la ventana—, no cada píxel que crece al cargar.
  const hayElegido = Boolean(spotElegido)
  const hayTarjeta = Boolean(tapado)
  const tarjetaAlCostado = (tapado?.izquierda ?? 0) > 0
  const altoDeTarjeta = Math.round((tapado?.abajo ?? 0) / 100)
  const huecoLibre = (mapa) => {
    const alto = mapa.getContainer().clientHeight
    const ancho = mapa.getContainer().clientWidth
    // Nunca más de lo que deja un hueco de 120 px: si la tarjeta lo tapa casi
    // todo, mejor encuadrar en lo que queda que pedirle al mapa lo imposible.
    return {
      top: ARRIBA,
      bottom: Math.min((tapado?.abajo ?? 0) + 40, Math.max(alto - ARRIBA - 120, 0)),
      left: Math.min((tapado?.izquierda ?? 0) + 60, Math.max(ancho - 180, 0)),
      right: 60,
    }
  }
  useEffect(() => {
    const mapa = mapaRef.current?.getMap?.()
    if (!mapa || !listos || !tapado || !spots?.length || spotElegido) return
    const lngs = spots.map((s) => s.longitude)
    const lats = spots.map((s) => s.latitude)
    // `fitBounds` suma su margen al que dejó guardado la última animación; sin
    // soltarlo antes, al volver del detalle la suma no cabía y no encuadraba.
    mapa.setPadding({ top: 0, right: 0, bottom: 0, left: 0 })
    mapa.fitBounds(
      [
        [Math.min(...lngs), Math.min(...lats)],
        [Math.max(...lngs), Math.max(...lats)],
      ],
      { padding: huecoLibre(mapa), maxZoom: 14, duration: 700 },
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clavesSpots, listos, hayElegido, hayTarjeta, tarjetaAlCostado, altoDeTarjeta])

  // MapLibre guarda el `padding` de la última animación y lo aplica a todas las
  // siguientes. Al cerrar «dónde publicar» se suelta, o centrar un evento lo
  // dejaría corrido hacia donde estuvo la tarjeta.
  useEffect(() => {
    const mapa = mapaRef.current?.getMap?.()
    if (!mapa || !listos || tapado) return
    mapa.setPadding({ top: 0, right: 0, bottom: 0, left: 0 })
  }, [tapado, listos])

  // Elegir una zona la trae al centro del hueco libre, sin cambiar el zoom: lo
  // que se está mirando es esa zona frente a las demás, no la calle.
  useEffect(() => {
    const mapa = mapaRef.current?.getMap?.()
    if (!mapa || !listos || !spotElegido) return
    mapa.easeTo({
      center: [spotElegido.longitude, spotElegido.latitude],
      padding: huecoLibre(mapa),
      duration: 600,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spotElegido?.celda.clave, listos])

  /**
   * Los eventos del punto, en orden cronológico.
   *
   * `getClusterLeaves` los devuelve en el orden interno del índice espacial, que
   * no significa nada para quien lee. Un punto con cinco eventos es una agenda
   * de ese sitio, y una agenda desordenada obliga a leerla entera para saber qué
   * hay antes.
   */
  const abrirGrupo = async (grupo) => {
    const mapa = mapaRef.current?.getMap?.()
    const fuente = mapa?.getSource(ID_FUENTE)
    if (!fuente) return
    try {
      const hojas = await fuente.getClusterLeaves(grupo.clusterId, grupo.total, 0)
      const eventosDelPunto = hojas
        .map((h) => h.properties)
        .sort((a, b) => new Date(a.date) - new Date(b.date))
      onGrupo?.({ ...grupo, eventos: eventosDelPunto })
    } catch (error) {
      console.error('No se pudieron leer los eventos del grupo', error)
    }
  }

  /**
   * Abrir o cerrar el abanico de una pila.
   *
   * Al abrirlo se avisa a la vista de cuál es el punto en el que estás, pero sin
   * pedirle el panel: los eventos ya están a la vista en el abanico. Sirve para
   * que la ficha de cualquiera de ellos llegue con su vuelta al punto, y para
   * que el «+N» pueda pedir la lista completa cuando no caben todos.
   */
  /*
   * Si el evento que se está mirando es de una pila, esa pila se abre.
   *
   * Sin esto el resaltado del evento activo quedaba escondido debajo del pin de
   * la pila: centrar en el mapa uno de los cinco del Estadio Nacional cerraba la
   * ficha «dejando el marcador señalado», y lo señalado no se veía.
   *
   * Se abre **una vez por evento**, no cada vez que se recalculan los
   * marcadores: si no, cerrar el abanico a mano no serviría de nada, porque el
   * primer movimiento del mapa lo volvería a abrir.
   */
  const abiertaPor = useRef(null)
  useEffect(() => {
    if (!eventoActivo) {
      abiertaPor.current = null
      return
    }
    if (abiertaPor.current === eventoActivo.id) return
    const suya = marcadores.find(
      (m) => m.tipo === 'pila' && m.eventos.some((e) => e.id === eventoActivo.id),
    )
    if (!suya) return
    abiertaPor.current = eventoActivo.id
    setPilaAbierta(suya.clave)
  }, [eventoActivo, marcadores])

  // Si la pila abierta deja de existir —al alejarse queda dentro de un racimo, o
  // un filtro se lleva sus eventos—, el abanico se cierra solo.
  useEffect(() => {
    if (!pilaAbierta) return
    if (!marcadores.some((m) => m.tipo === 'pila' && m.clave === pilaAbierta)) {
      setPilaAbierta(null)
    }
  }, [marcadores, pilaAbierta])

  const alternarPila = (pila) => {
    const abrir = pilaAbierta !== pila.clave
    setPilaAbierta(abrir ? pila.clave : null)
    onGrupo?.(abrir ? { ...pila, clusterId: null } : null, { conPanel: false })
  }

  /** El «+N» del abanico: lo que un abanico no sabe hacer es leerse. */
  const abrirPanelDeLaPila = (pila) => {
    onGrupo?.({ ...pila, clusterId: null })
  }

  /**
   * Acercarse al punto. Lo normal es preguntarle al índice a qué zoom se abre
   * este racimo, pero el racimo puede ya no existir —si se ha acercado el mapa
   * por otra vía, sus eventos son marcadores sueltos y el `clusterId` caduca—,
   * y entonces basta con centrarse en el punto sin alejarse de donde estás.
   */
  const acercarAlGrupo = async () => {
    const mapa = mapaRef.current?.getMap?.()
    const fuente = mapa?.getSource(ID_FUENTE)
    if (!fuente || !grupoAbierto) return
    const centro = [grupoAbierto.lng, grupoAbierto.lat]
    try {
      const zoom = await fuente.getClusterExpansionZoom(grupoAbierto.clusterId)
      mapa.easeTo({ center: centro, zoom, duration: 600 })
    } catch {
      mapa.easeTo({ center: centro, zoom: Math.max(mapa.getZoom(), 16.5), duration: 600 })
    }
  }

  return (
    /* La atenuación se hace con una clase en el contenedor y no evento por
       evento: son decenas de marcadores y el criterio es del modo, no de cada
       uno. Un `filter`/`opacity` en el ancestro es una sola capa de compositor. */
    <div className={`mapa${atenuarPines ? ' mapa--atenuado' : ''}`}>
      <Maplibre
        ref={mapaRef}
        mapLib={maplibreConWorker}
        initialViewState={VISTA_INICIAL}
        mapStyle={ESTILOS[tema] ?? ESTILOS.light}
        style={{ width: '100%', height: '100%' }}
        // OpenFreeMap y OpenStreetMap exigen atribución visible; se pone
        // explícita para poder controlar que no quede colapsada.
        attributionControl={false}
        // MapLibre rotula sus controles en inglés y el título de la brújula es
        // la única instrucción de uso que va a leer nadie: sin él, arrastrarla
        // para rotar no se descubre.
        locale={{
          'NavigationControl.ResetBearing':
            'Arrastra para rotar el mapa; pulsa para volver al norte',
          'NavigationControl.ZoomIn': 'Acercar',
          'NavigationControl.ZoomOut': 'Alejar',
        }}
        onLoad={() => {
          setListos(true)
          onListo?.()
          recalcular()
          buscarEtiquetas()
        }}
        onMoveEnd={recalcular}
        // Al cambiar de tema el estilo entero se sustituye, así que los nombres
        // de las capas cambian y hay que volver a buscar la de etiquetas.
        onStyleData={buscarEtiquetas}
        onIdle={() => {
          // `idle` es «ya no queda nada por dibujar», así que es el final real
          // del cambio de estilo. No hay un evento propio para eso: `styledata`
          // avisa cuando llega el JSON, no cuando están pintadas las teselas.
          if (revistiendo) setRevistiendo(false)
          recalcular()
        }}
        /* Pulsar el mapa cierra el abanico, y si el clic no dio en ningún
           marcador avisa además a quien monta el mapa para que recoja sus
           paneles: es el atajo para recuperar el mapa cuando lo tapan.

           **Se mira dónde cayó el clic y no si alguien cortó la propagación.**
           Cortarla desde un manejador de React no sirve aquí: MapLibre escucha
           en el contenedor de forma nativa, y el evento pasa por ahí antes de
           llegar a la raíz de React, así que `stopPropagation` se ejecuta
           cuando el mapa ya se enteró. Con eso puesto, pulsar un pin abría su
           ficha y el atajo la cerraba en el mismo clic. */
        onClick={(e) => {
          setPilaAbierta(null)
          const enUnMarcador = e.originalEvent?.target?.closest?.(
            '.mapa-pin, .mapa-cluster, .mapa-pila, .mapa-spot, .maplibregl-ctrl',
          )
          /*
           * La rejilla del recomendador **no son nodos del DOM**: es geometría
           * de MapLibre, así que `closest` no la encuentra nunca y un clic en una
           * celda se leía como clic en el fondo. Resultado: pulsar una celda para
           * preguntarle qué pasó ahí **cerraba la leyenda que acabas de usar**.
           *
           * Por eso hay que preguntar aparte si el clic dio en una capa
           * interactiva. Es el mismo problema de siempre en este mapa —dónde cayó
           * el clic, no quién cortó la propagación—, con una tercera clase de
           * cosa clicable que no se ve desde el árbol de React.
           */
          const enUnaCelda = e.features?.length > 0
          if (!enUnMarcador && !enUnaCelda) onFondo?.()
        }}
        // Sin esto, `e.features` viene siempre vacío y la comprobación de arriba
        // no serviría de nada.
        interactiveLayerIds={rejilla?.length ? [ID_CELDAS] : []}
        onSourceData={(e) => {
          if (e.sourceId === ID_FUENTE) recalcular()
        }}
      >
        {/* ------------------------------------------------ la rejilla del año

            Va **antes** que la fuente de eventos para quedar por debajo de sus
            marcadores, y se inserta con `beforeId` por debajo de las etiquetas
            del mapa base: sin eso, un relleno translúcido encima de los nombres
            de calle borra la referencia que hace legible el mapa.

            Un solo tono, **nunca la serie `--ev-cat-*`**: esa serie es
            cualitativa y ya significa «categoría», así que una celda intensa se
            leería como «celda de Gastronomía». Intensidad pide rampa
            secuencial. */}
        {rejilla?.length > 0 && (
          <Source id={ID_CELDAS} type="geojson" data={geojsonDeRejilla}>
            <Layer
              id={ID_CELDAS}
              type="fill"
              beforeId={primeraEtiqueta ?? undefined}
              paint={{
                'fill-color': COLOR_REJILLA[tema] ?? COLOR_REJILLA.light,
                // Techo bajo a propósito: por encima de ~0,3 el mapa deja de
                // verse y la rejilla pasa de informar a tapar.
                'fill-opacity': ['*', ['get', 'intensidad'], 0.3],
              }}
            />
            <Layer
              id={`${ID_CELDAS}-borde`}
              type="line"
              beforeId={primeraEtiqueta ?? undefined}
              paint={{
                'line-color': COLOR_REJILLA[tema] ?? COLOR_REJILLA.light,
                'line-opacity': 0.25,
                'line-width': 1,
              }}
            />
          </Source>
        )}

        <Source
          id={ID_FUENTE}
          type="geojson"
          data={geojson}
          cluster
          clusterRadius={55}
          clusterMaxZoom={15}
        >
          {/* Capa invisible: obliga a MapLibre a teselar la fuente para el
              encuadre actual. Sin ella, querySourceFeatures no devuelve nada
              porque nadie ha pedido esos tiles. */}
          <Layer
            id="eventos-tesela"
            type="circle"
            paint={{ 'circle-radius': 1, 'circle-opacity': 0 }}
          />
        </Source>

        {/* -------------------------------------------------- los candidatos

            Marcadores del DOM y no una capa de MapLibre, como todo lo clicable
            de este mapa: así llevan icono de Bootstrap, color de token, foco de
            teclado y transiciones de CSS, ninguna de las cuales existe dentro
            de una capa WebGL.

            **Forma distinta del pin, no solo color distinto.** Un anillo con su
            número, no una gota: si solo cambiara el color, un candidato se leería
            como un evento más de una categoría rara. Y van en lima, que es el
            token reservado a «la acción principal» y «esto es lo que estás
            mirando» — que es exactamente lo que son. */}
        {(spots ?? []).map((s, i) => (
          <Marker
            key={`${s.celda.clave}-spot`}
            longitude={s.longitude}
            latitude={s.latitude}
            anchor="center"
          >
            <button
              type="button"
              className={`mapa-spot${
                spotElegido?.celda.clave === s.celda.clave ? ' mapa-spot--elegido' : ''
              }${spotElegido && spotElegido.celda.clave !== s.celda.clave ? ' mapa-spot--apagado' : ''}`}
              onClick={() => onSpot?.(s)}
              aria-label={`Candidato ${i + 1}: ${s.nombre}, ${s.puntos} puntos`}
              title={`${s.nombre} · ${s.puntos}`}
            >
              {i + 1}
            </button>
          </Marker>
        ))}

        {/* --------------------------------------------- el lugar propuesto

            Un pin de plantilla: marca el sitio y no es de ningún evento todavía.
            Va en punteado y sin icono de categoría para que no se confunda con
            los eventos que sí existen — es una propuesta, no un evento más. */}
        {pinPropuesto && (
          <Marker
            longitude={Number(pinPropuesto.longitude)}
            latitude={Number(pinPropuesto.latitude)}
            anchor="bottom"
            /*
             * Por encima de los marcadores de evento, y hace falta: al elegir un
             * lugar que ya tiene eventos —el Santander Arena tiene siete— el pin
             * propuesto cae **exactamente** bajo su pila y solo se veía el borde
             * punteado asomando por detrás. MapLibre coloca cada marcador como
             * hermano absoluto, así que un `z-index` en el hijo no reordena nada:
             * tiene que ir en el marcador.
             */
            style={{ zIndex: 5 }}
          >
            <span className="mapa-propuesto" title={pinPropuesto.nombre}>
              <i className="bi bi-geo-alt-fill" aria-hidden="true" />
            </span>
          </Marker>
        )}

        {marcadores.map((m) =>
          m.tipo === 'grupo' ? (
            <Marker key={m.clave} longitude={m.lng} latitude={m.lat} anchor="center">
              <button
                type="button"
                className={`mapa-cluster${
                  grupoAbierto?.clusterId === m.clusterId ? ' mapa-cluster--abierto' : ''
                }`}
                // El área crece con la cantidad, sin pasarse: el salto de 10 a
                // 100 eventos no puede multiplicar el marcador por diez.
                style={{
                  width: `${Math.min(30 + Math.log2(m.total + 1) * 6, 56)}px`,
                  height: `${Math.min(30 + Math.log2(m.total + 1) * 6, 56)}px`,
                  fontSize: m.total > 99 ? '12px' : '13px',
                }}
                onClick={() => abrirGrupo(m)}
                aria-label={`Ver los ${m.total} eventos agrupados en este punto`}
              >
                {m.etiqueta}
              </button>
            </Marker>
          ) : m.tipo === 'pila' ? (
            <Marker key={m.clave} longitude={m.lng} latitude={m.lat} anchor="bottom">
              <Pila
                pila={m}
                abierta={pilaAbierta === m.clave}
                eventoActivo={eventoActivo}
                onAlternar={() => alternarPila(m)}
                onElegir={(ev) => onSeleccionar?.(ev, { deGrupo: true })}
                onVerTodos={() => abrirPanelDeLaPila(m)}
              />
            </Marker>
          ) : (
            <Marker key={m.clave} longitude={m.lng} latitude={m.lat} anchor="bottom">
              <button
                type="button"
                className={`mapa-pin${
                  eventoActivo?.id === m.evento.id ? ' mapa-pin--activo' : ''
                }`}
                style={{ '--_color': colorDeCategoria(m.evento.category_id) }}
                onClick={() => onSeleccionar?.(m.evento)}
                aria-label={m.evento.name}
                title={m.evento.name}
              >
                <i
                  className={`bi bi-${iconoDeCategoria(m.evento.category_name)}`}
                  aria-hidden="true"
                />
              </button>
            </Marker>
          ),
        )}

        {/* La brújula orienta: gira con el mapa y un clic devuelve el norte.
            El dibujo de fábrica se sustituye por una rosa propia en `mapa.css`,
            que además la sube encima del + —MapLibre la pinta al final—. */}
        <NavigationControl position="bottom-right" showCompass />
        <AttributionControl position="bottom-left" compact={false} />
      </Maplibre>

      {/* El velo del cambio de tema. Va aquí dentro y no en la vista: el mapa
          es el único que sabe cuándo terminó de repintarse. No intercepta el
          ratón —`pointer-events: none` en la hoja—, así que si alguien arrastra
          mientras dura, el mapa se mueve igual. */}
      {revistiendo && (
        <div className="mapa-revistiendo">
          <Cargando size={44} etiqueta="Cambiando el aspecto del mapa" />
        </div>
      )}


      {grupoAbierto && (
        <aside
          className="mapa-panel"
          style={{ '--_hueco-abajo': `${huecoAbajo}px` }}
          aria-label="Eventos agrupados en este punto"
        >
          <header className="mapa-panel__header">
            <h2 className="mapa-panel__titulo">
              Eventos aquí
              <span className="mapa-panel__contador">
                {grupoAbierto.total} en este punto
              </span>
            </h2>
            <Button
              variant="ghost"
              size="sm"
              icon="x-lg"
              onClick={() => onGrupo?.(null)}
              aria-label="Cerrar la lista"
            />
          </header>

          <div className="mapa-panel__lista">
            {grupoAbierto.eventos?.map((ev) => (
              <button
                key={ev.id}
                type="button"
                className={`mapa-panel__item${
                  eventoActivo?.id === ev.id ? ' mapa-panel__item--activo' : ''
                }`}
                // El aviso de que viene del panel es lo que deja la vuelta al
                // grupo puesta en la ficha; un pin cualquiera no la lleva.
                onClick={() => onSeleccionar?.(ev, { deGrupo: true })}
              >
                <span
                  className="mapa-panel__item-icono"
                  style={{ color: colorDeCategoria(ev.category_id) }}
                >
                  <i className={`bi bi-${iconoDeCategoria(ev.category_name)}`} aria-hidden="true" />
                </span>
                <span className="mapa-panel__item-cuerpo">
                  <span className="mapa-panel__item-nombre">{ev.name}</span>
                  <span className="mapa-panel__item-meta">
                    {ev.date
                      ? new Date(ev.date).toLocaleDateString('es-CL', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : ev.location}
                  </span>
                </span>
              </button>
            ))}
          </div>

          {/* Solo para racimos. Cuando el panel viene de una pila —eventos en la
              misma coordenada exacta— acercarse no los separa nunca, y un botón
              que no puede cumplir lo que ofrece es peor que no estar. */}
          {grupoAbierto.clusterId != null && (
            <div className="mapa-panel__footer">
              <Button variant="outline" size="sm" icon="zoom-in" block onClick={acercarAlGrupo}>
                Acercar a este grupo
              </Button>
            </div>
          )}
        </aside>
      )}
    </div>
  )
}

export default MapaEventos
