/**
 * Genera los estilos de mapa de Eventus.
 *
 *   node scripts/generar-estilos-mapa.mjs
 *   → public/mapa/eventus-claro.json
 *   → public/mapa/eventus-oscuro.json
 *
 * Por qué existe este script
 * -------------------------
 * OpenFreeMap publica cinco estilos (positron, bright, liberty, dark, fiord),
 * pero ninguno usa nuestra paleta: su tema oscuro es gris neutro
 * (rgb(12,12,12)) y el nuestro es azul profundo (#0B1020). Un mapa gris con
 * marcadores lima se ve pegado con cinta; un mapa que comparte paleta con la
 * interfaz se ve diseñado.
 *
 * Como un estilo de MapLibre no es más que un JSON, tomamos los de OpenFreeMap
 * como base geométrica —qué capas existen, a qué zoom aparecen, cómo se
 * ordenan— y sustituimos solo el color, clasificando cada capa por su id.
 * Los tiles, las tipografías y los sprites siguen siendo de OpenFreeMap.
 *
 * El resultado se versiona en public/mapa/, así que en tiempo de ejecución la
 * app no depende de la forma del JSON de OpenFreeMap: si mañana cambian sus
 * estilos, nuestro mapa sigue igual y este script se vuelve a correr cuando
 * queramos.
 */

import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const BASE = 'https://tiles.openfreemap.org/styles'
const SALIDA = resolve(import.meta.dirname, '..', 'public', 'mapa')

const ATRIBUCION =
  '<a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a> ' +
  '© <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">OpenMapTiles</a> ' +
  'Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>'

/* ---------------------------------------------------------------------------
   Paletas del mapa. Derivadas de src/styles/tokens.css — si allí cambia la
   paleta, hay que reflejarlo aquí y volver a correr el script.
   --------------------------------------------------------------------------- */

const CLARO = {
  land: '#f5f7fc',
  water: '#dbe7fa',
  waterway: '#c6d8f5',
  green: '#e9f0e2',
  ice: '#fafbfe',
  residential: '#eff2f9',
  buildingFill: '#eaeef7',
  buildingLine: '#dde4f1',
  roadInner: '#ffffff',
  roadCasing: '#d6deee',
  roadMinor: '#ffffff',
  roadSubtle: '#e8ecf6',
  path: '#e6ebf5',
  railway: '#d5dcec',
  aeroway: '#ffffff',
  boundary: '#b9c4db',
  labelMajor: '#2a3654',
  labelMinor: '#5a6480',
  labelWater: '#4c6ba8',
  halo: '#ffffff',
}

const OSCURO = {
  land: '#0b1020',
  water: '#142445',
  waterway: '#1b3059',
  green: '#131f2b',
  ice: '#131a2c',
  residential: '#101728',
  buildingFill: '#121a2c',
  buildingLine: '#1e2942',
  roadInner: '#222e4a',
  roadCasing: '#16203a',
  roadMinor: '#1a2338',
  roadSubtle: '#182036',
  path: '#1a2338',
  railway: '#24304d',
  aeroway: '#16203a',
  boundary: '#2e3d60',
  labelMajor: '#c6cfe4',
  labelMinor: '#8b97b8',
  labelWater: '#6e8bc4',
  halo: '#0b1020',
}

/* ---------------------------------------------------------------------------
   Clasificación de capas. Se evalúa en orden y gana la primera que coincide,
   así que las reglas específicas van antes que las genéricas.
   --------------------------------------------------------------------------- */

const REGLAS = [
  // Etiquetas de agua antes que cualquier regla de agua.
  [/water_name|waterway_line_label/, 'labelWater'],
  [/^background$/, 'land'],
  [/^water$/, 'water'],
  [/^waterway$/, 'waterway'],
  [/landcover_ice_shelf|landcover_glacier/, 'ice'],
  [/landuse_residential/, 'residential'],
  [/landcover_wood|landuse_park|^park$/, 'green'],
  [/^building$/, 'building'],
  [/road_area_pier|road_pier/, 'land'],
  [/aeroway-(area|runway)$/, 'aeroway'],
  [/aeroway-runway-casing/, 'roadCasing'],
  [/aeroway-taxiway/, 'roadMinor'],
  [/highway_path/, 'path'],
  // Etiquetas de vía antes de las reglas de trazado.
  [/highway[-_]name/, 'labelMinor'],
  [/_casing/, 'roadCasing'],
  [/_inner/, 'roadInner'],
  [/_subtle/, 'roadSubtle'],
  [/highway_minor/, 'roadMinor'],
  // El trazo discontinuo del ferrocarril es el hueco: va del color del suelo.
  [/railway.*dashline/, 'land'],
  [/railway/, 'railway'],
  [/boundary/, 'boundary'],
  [/^airport$/, 'labelMinor'],
  [/label_other|label_state|place_other|place_suburb|place_state/, 'labelMinor'],
  [/^label_|^place_/, 'labelMajor'],
]

/** Colores destino por categoría y por clave de paint. */
function destino(categoria, paleta) {
  const p = paleta
  const mapa = {
    land: { fill: p.land, line: p.land, background: p.land },
    water: { fill: p.water, line: p.water },
    waterway: { fill: p.waterway, line: p.waterway },
    green: { fill: p.green, line: p.green },
    ice: { fill: p.ice, line: p.ice },
    residential: { fill: p.residential, line: p.residential },
    building: { fill: p.buildingFill, outline: p.buildingLine, line: p.buildingLine },
    roadInner: { fill: p.roadInner, line: p.roadInner },
    roadCasing: { fill: p.roadCasing, line: p.roadCasing },
    roadMinor: { fill: p.roadMinor, line: p.roadMinor },
    roadSubtle: { fill: p.roadSubtle, line: p.roadSubtle },
    path: { fill: p.path, line: p.path },
    railway: { fill: p.railway, line: p.railway },
    aeroway: { fill: p.aeroway, line: p.aeroway },
    boundary: { fill: p.boundary, line: p.boundary },
    labelMajor: { text: p.labelMajor, halo: p.halo },
    labelMinor: { text: p.labelMinor, halo: p.halo },
    labelWater: { text: p.labelWater, halo: p.halo },
  }
  return mapa[categoria] ?? {}
}

function clasificar(id) {
  for (const [patron, categoria] of REGLAS) if (patron.test(id)) return categoria
  return null
}

/* ---------------------------------------------------------------------------
   Sustitución de color
   --------------------------------------------------------------------------- */

const ES_COLOR = /^(#|rgba?\(|hsla?\()/i

/**
 * Alfa del color original, si lo declara.
 * Se conserva para no perder efectos deliberados: las vías "subtle" de
 * OpenFreeMap son semitransparentes a propósito, y aplanarlas a opaco
 * ensucia el mapa a zoom bajo.
 */
function alfaDe(color) {
  const m = /^(?:rgba|hsla)\(([^)]*)\)/i.exec(color)
  if (!m) return null
  const partes = m[1].split(',').map((s) => s.trim())
  if (partes.length < 4) return null
  const a = Number.parseFloat(partes[3])
  return Number.isFinite(a) && a < 1 ? a : null
}

function aRgb(hex) {
  const h = hex.replace('#', '')
  const n = h.length === 3 ? h.split('').map((c) => c + c).join('') : h
  return [
    Number.parseInt(n.slice(0, 2), 16),
    Number.parseInt(n.slice(2, 4), 16),
    Number.parseInt(n.slice(4, 6), 16),
  ]
}

function conAlfa(hex, alfa) {
  if (alfa === null) return hex
  const [r, g, b] = aRgb(hex)
  return `rgba(${r}, ${g}, ${b}, ${alfa})`
}

/**
 * Reemplaza los colores de un valor de paint, que puede ser un literal o una
 * expresión de MapLibre (`['interpolate', ...]`, `['match', ...]`). En las
 * expresiones se sustituye cada hoja que sea un color y se deja intacto el
 * resto: paradas de zoom, operadores y nombres de propiedad.
 */
function recolorear(valor, nuevo) {
  if (typeof valor === 'string') {
    return ES_COLOR.test(valor) ? conAlfa(nuevo, alfaDe(valor)) : valor
  }
  if (Array.isArray(valor)) return valor.map((v) => recolorear(v, nuevo))
  return valor
}

const CLAVES = {
  'background-color': 'background',
  'fill-color': 'fill',
  'fill-outline-color': 'outline',
  'line-color': 'line',
  'text-color': 'text',
  'text-halo-color': 'halo',
  'icon-color': 'text',
  'circle-color': 'fill',
  'fill-extrusion-color': 'fill',
}

/* ---------------------------------------------------------------------------
   Construcción del estilo
   --------------------------------------------------------------------------- */

function construir(base, paleta, nombre) {
  const estilo = structuredClone(base)

  estilo.name = nombre
  estilo.metadata = {
    'eventus:generado-por': 'scripts/generar-estilos-mapa.mjs',
    'eventus:base': 'OpenFreeMap',
    'eventus:nota':
      'Geometría y capas de OpenFreeMap; colores sustituidos por la paleta de Eventus.',
  }

  // OpenFreeMap declara un raster de relieve que ninguna capa consume.
  // Quitarlo evita una petición inútil en cada carga del mapa.
  delete estilo.sources.ne2_shaded

  estilo.sources.openmaptiles.attribution = ATRIBUCION

  const sinClasificar = []

  for (const capa of estilo.layers) {
    const categoria = clasificar(capa.id)
    if (!categoria) {
      if (capa.paint && Object.keys(CLAVES).some((k) => k in capa.paint)) {
        sinClasificar.push(capa.id)
      }
      continue
    }
    const objetivo = destino(categoria, paleta)
    for (const [clave, rol] of Object.entries(CLAVES)) {
      if (!capa.paint || !(clave in capa.paint)) continue
      // Sin color para ese rol (p. ej. una etiqueta no tiene 'fill'):
      // se cae al 'fill' o al 'line' de la categoría antes que romper el estilo.
      const nuevo = objetivo[rol] ?? objetivo.fill ?? objetivo.line
      if (nuevo) capa.paint[clave] = recolorear(capa.paint[clave], nuevo)
    }
  }

  return { estilo, sinClasificar }
}

/* ---------------------------------------------------------------------------
   Ejecución
   --------------------------------------------------------------------------- */

async function descargar(nombre) {
  const res = await fetch(`${BASE}/${nombre}`)
  if (!res.ok) throw new Error(`No se pudo descargar el estilo ${nombre}: HTTP ${res.status}`)
  return res.json()
}

const trabajos = [
  { base: 'positron', paleta: CLARO, nombre: 'Eventus claro', archivo: 'eventus-claro.json' },
  { base: 'dark', paleta: OSCURO, nombre: 'Eventus oscuro', archivo: 'eventus-oscuro.json' },
]

await mkdir(SALIDA, { recursive: true })

for (const t of trabajos) {
  const base = await descargar(t.base)
  const { estilo, sinClasificar } = construir(base, t.paleta, t.nombre)

  await writeFile(resolve(SALIDA, t.archivo), `${JSON.stringify(estilo, null, 2)}\n`, 'utf8')

  console.log(`✓ ${t.archivo}  (${estilo.layers.length} capas, base: ${t.base})`)
  if (sinClasificar.length) {
    // Si OpenFreeMap añade capas, aparecen aquí con su color original.
    console.warn(`  ⚠ capas con color sin clasificar: ${sinClasificar.join(', ')}`)
  }
}
