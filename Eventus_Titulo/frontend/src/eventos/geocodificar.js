/**
 * Buscar una dirección y obtener su coordenada. Nominatim, de OpenStreetMap.
 *
 * ------------------------------------------------------------------------
 * Por qué esto existe y por qué no se escribe el lugar a mano
 * ------------------------------------------------------------------------
 * Antes el lugar se escribía libre y el punto se elegía moviendo el mapa bajo una
 * retícula. Daniel señaló el fallo, y es grave: **«Cómo llegar» entrega la
 * coordenada a Google Maps o a Waze, así que si alguien escribe una dirección y
 * deja el puntero en otro sitio, el enlace manda a la gente al sitio
 * equivocado.** Y no hay forma de detectarlo: los dos datos son válidos por
 * separado.
 *
 * La cura no es validar, es que **el nombre y la coordenada salgan de la misma
 * fuente**. Aquí solo hay dos fuentes posibles y las dos son consistentes por
 * construcción:
 *
 *  1. Un lugar que ya está en el catálogo de Eventus → ya tiene su coordenada.
 *  2. Un resultado de esta búsqueda → nombre y coordenada vienen del mismo sitio.
 *
 * No hay un tercer camino en el que se pueda escribir un nombre suelto.
 *
 * ------------------------------------------------------------------------
 * Nominatim y no Google Places
 * ------------------------------------------------------------------------
 * Google Places necesita clave de API y tarjeta. Este proyecto eligió OpenFreeMap
 * para el mapa **precisamente para no tener claves**, así que meter una aquí sería
 * contradecir esa decisión por un campo de formulario. Nominatim es la misma
 * familia (OpenStreetMap) que las teselas, no pide clave, y el legacy ya lo usaba
 * (`components/AddressSearch.jsx`).
 *
 * «Cómo llegar» sigue abriendo Google Maps y Waze: eso son URLs con una
 * coordenada, no una API, así que no necesitan clave ni cambian por esto.
 *
 * **Sobre depender de un servicio externo:** el mapa ya carga sus teselas de
 * `tiles.openfreemap.org`, así que la aplicación **ya** necesita salida a
 * internet — sin ella el mapa sale en blanco y no hay prototipo que enseñar. Esto
 * añade una segunda dependencia externa, no una clase de riesgo nueva. Lo que sí
 * hace falta es que el fallo se **diga**, y por eso hay estado de error: una lista
 * vacía por un fallo de red se lee como «no existe esa dirección».
 *
 * ------------------------------------------------------------------------
 * La política de uso, que importa
 * ------------------------------------------------------------------------
 * Nominatim es gratis y su política pide dos cosas concretas: **no más de una
 * petición por segundo** y **no usarlo como autocompletado por pulsación de
 * tecla**. Por eso aquí se busca con pausa (`ESPERA`) y no en cada letra, y por
 * eso hay que llamarlo desde un campo con retardo. Un autocompletado literal
 * dispararía diez peticiones por palabra y acabaría bloqueado.
 */

/** Cuánto se espera desde la última tecla antes de preguntar. */
export const ESPERA = 600

/** Menos de esto no se busca: «Pl» devuelve media Sudamérica. */
export const MINIMO = 4

/*
 * Se acota a Chile y se prioriza la Región Metropolitana.
 *
 * `countrycodes` es un filtro duro; `viewbox` con `bounded=0` es solo una
 * preferencia, así que un evento en Valparaíso se sigue encontrando — solo que
 * después de los de Santiago. Sin esto, «Plaza de Maipú» devuelve antes una calle
 * de México.
 */
const PAIS = 'cl'
const RECUADRO_RM = '-71.8,-34.0,-69.8,-32.9'

const RAIZ = 'https://nominatim.openstreetmap.org/search'

/**
 * El nombre corto de un resultado.
 *
 * `display_name` de Nominatim es la dirección completa con país y código postal
 * —«Santander Arena, 1000, Avenida Beaucheff, Santiago, Provincia de Santiago,
 * Región Metropolitana de Santiago, 8320000, Chile»— y eso no es un nombre de
 * lugar: es un párrafo. La unidad de Eventus es el recinto, así que se prefiere
 * su nombre propio y, si no lo tiene, calle + comuna.
 */
function nombreCorto(r) {
  const d = r.address ?? {}
  const comuna = d.city ?? d.town ?? d.municipality ?? d.county ?? null
  // `r.name` viene relleno cuando el resultado es un sitio con nombre propio
  // (un parque, un estadio, un teatro), que es justo lo que interesa.
  if (r.name) return comuna ? `${r.name}, ${comuna}` : r.name
  const calle = d.road ? [d.road, d.house_number].filter(Boolean).join(' ') : null
  return [calle, comuna].filter(Boolean).join(', ') || r.display_name
}

/**
 * `buscarDireccion(texto, { senal })` → `[{ nombre, direccion, latitude, longitude }]`.
 *
 * `senal` es un `AbortSignal`. **Hace falta y no es un adorno:** sin cancelar la
 * petición anterior, dos búsquedas seguidas pueden volver desordenadas y la vieja
 * sobrescribe a la nueva, así que la lista acaba enseñando resultados de lo que se
 * escribió hace dos palabras. Es un fallo que solo aparece con la red lenta, o
 * sea justo el día de la presentación.
 */
export async function buscarDireccion(texto, { senal } = {}) {
  const limpio = texto.trim()
  if (limpio.length < MINIMO) return []

  const url =
    `${RAIZ}?q=${encodeURIComponent(limpio)}` +
    `&format=jsonv2&addressdetails=1&limit=6` +
    `&countrycodes=${PAIS}&viewbox=${RECUADRO_RM}&bounded=0` +
    `&accept-language=es`

  const respuesta = await fetch(url, { signal: senal, headers: { Accept: 'application/json' } })
  if (!respuesta.ok) throw new Error(`Nominatim respondió ${respuesta.status}`)
  const datos = await respuesta.json()

  return datos
    .map((r) => ({
      id: `${r.osm_type}-${r.osm_id}`,
      nombre: nombreCorto(r),
      // La dirección larga se enseña debajo, en pequeño: es lo que permite
      // distinguir dos «Plaza de Armas» distintas.
      direccion: r.display_name,
      latitude: Number(r.lat),
      longitude: Number(r.lon),
      fuente: 'mapa',
    }))
    // Sin coordenada no sirve para nada aquí.
    .filter((x) => Number.isFinite(x.latitude) && Number.isFinite(x.longitude))
}
