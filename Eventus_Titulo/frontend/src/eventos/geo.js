/**
 * Geometría sobre el mapa: distancias y la rejilla del recomendador.
 *
 * Vive aquí y no dentro del mapa porque no es dibujo: es la aritmética con la
 * que se decide qué se recomienda, y tiene que poder medirse sin abrir un
 * navegador.
 */

const RADIO_TIERRA_KM = 6371

const aRadianes = (g) => (g * Math.PI) / 180

const coordenadas = (x) => {
  const lat = Number(x?.latitude ?? x?.lat)
  const lng = Number(x?.longitude ?? x?.lng)
  return Number.isFinite(lat) && Number.isFinite(lng) ? [lat, lng] : null
}

/**
 * Distancia en kilómetros entre dos cosas que tengan coordenada.
 *
 * Haversine y no una resta de grados: en Santiago un grado de longitud son unos
 * 92 km y uno de latitud 111, así que restar sin corregir haría que «a menos de
 * 1,5 km» significara distinto según en qué dirección estuviera el vecino.
 * Devuelve `Infinity` cuando falta una coordenada, para que un evento sin punto
 * nunca cuente como cercano.
 */
export function distanciaKm(a, b) {
  const p = coordenadas(a)
  const q = coordenadas(b)
  if (!p || !q) return Infinity
  const [lat1, lng1] = p
  const [lat2, lng2] = q
  const dLat = aRadianes(lat2 - lat1)
  const dLng = aRadianes(lng2 - lng1)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(aRadianes(lat1)) * Math.cos(aRadianes(lat2)) * Math.sin(dLng / 2) ** 2
  return 2 * RADIO_TIERRA_KM * Math.asin(Math.sqrt(h))
}

/* ------------------------------------------------------------------------
   La rejilla
   ------------------------------------------------------------------------
   Celdas de ~800 m **ancladas al mundo, no al encuadre**.

   Esto es lo único que hay que defender de toda la rejilla. Si las celdas se
   calcularan sobre lo que se ve —el viewport—, la puntuación de un sitio
   cambiaría al arrastrar el dedo, y **una recomendación que cambia porque
   moviste el mapa no es una recomendación**. Ancladas al mundo, la celda de un
   punto es siempre la misma celda, se mire desde donde se mire y al zoom que
   sea.

   Cuadrados y no hexágonos: H3 sería una dependencia nueva para ganar
   cosmética. Una rejilla documentada basta, y esta cabe en una diapositiva.
   ------------------------------------------------------------------------ */

/** El lado de la celda, en metros. */
export const LADO_CELDA_M = 800

/*
 * A la latitud de Santiago (unos −33,45°) un grado de latitud son ~111,32 km y
 * uno de longitud ~92,9 km. Se fija la corrección a esta latitud en vez de
 * recalcularla por celda: en una región de 80 km el error es de centímetros, y
 * a cambio la celda de un punto no depende de por dónde se empezó a contar.
 */
const KM_POR_GRADO_LAT = 111.32
const LAT_DE_REFERENCIA = -33.45
const KM_POR_GRADO_LNG = 111.32 * Math.cos(aRadianes(LAT_DE_REFERENCIA))

const PASO_LAT = LADO_CELDA_M / 1000 / KM_POR_GRADO_LAT
const PASO_LNG = LADO_CELDA_M / 1000 / KM_POR_GRADO_LNG

/** En qué celda cae un punto. La clave es estable y sirve de índice. */
export function celdaDe(x) {
  const p = coordenadas(x)
  if (!p) return null
  const [lat, lng] = p
  const fila = Math.floor(lat / PASO_LAT)
  const columna = Math.floor(lng / PASO_LNG)
  return { fila, columna, clave: `${fila}:${columna}` }
}

/** El centro de una celda, que es donde se pone su candidato si no hay lugar. */
export function centroDeCelda({ fila, columna }) {
  return {
    latitude: (fila + 0.5) * PASO_LAT,
    longitude: (columna + 0.5) * PASO_LNG,
  }
}

/** Los cuatro vértices, para pintarla como polígono de MapLibre. */
export function poligonoDeCelda({ fila, columna }) {
  const sur = fila * PASO_LAT
  const norte = (fila + 1) * PASO_LAT
  const oeste = columna * PASO_LNG
  const este = (columna + 1) * PASO_LNG
  return [
    [oeste, sur],
    [este, sur],
    [este, norte],
    [oeste, norte],
    [oeste, sur],
  ]
}

/** Agrupa cualquier cosa con coordenada por celda. */
export function porCelda(cosas) {
  const mapa = new Map()
  cosas.forEach((c) => {
    const celda = celdaDe(c)
    if (!celda) return
    if (!mapa.has(celda.clave)) mapa.set(celda.clave, { celda, dentro: [] })
    mapa.get(celda.clave).dentro.push(c)
  })
  return [...mapa.values()]
}
