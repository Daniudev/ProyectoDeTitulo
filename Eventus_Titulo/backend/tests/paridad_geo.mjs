/*
 * El lado JavaScript de los tests de paridad de la rejilla.
 *
 * Lee puntos por la entrada estándar y escribe por la salida lo que calcula
 * `frontend/src/eventos/geo.js` — el archivo de verdad, el que corre en el
 * navegador, importado tal cual. No es una copia de sus fórmulas: copiarlas
 * aquí haría que el test pasara para siempre aunque el original cambiara, que
 * es justo el fallo que este test existe para detectar.
 *
 * Lo ejecuta `tests/test_geo_paridad.py`; no se usa a mano.
 */
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

const rutaGeo = pathToFileURL(
  resolve(import.meta.dirname, '..', '..', 'frontend', 'src', 'eventos', 'geo.js'),
).href

const geo = await import(rutaGeo)

const entrada = JSON.parse(readFileSync(0, 'utf8'))

const salida = {
  constantes: {
    LADO_CELDA_M: geo.LADO_CELDA_M,
  },
  celdas: entrada.puntos.map((p) => geo.celdaDe(p)),
  centros: entrada.puntos.map((p) => {
    const c = geo.celdaDe(p)
    return c ? geo.centroDeCelda(c) : null
  }),
  poligonos: entrada.puntos.map((p) => {
    const c = geo.celdaDe(p)
    return c ? geo.poligonoDeCelda(c) : null
  }),
  distancias: entrada.pares.map(([a, b]) => {
    const d = geo.distanciaKm(a, b)
    // `Infinity` no sobrevive a JSON.stringify: se convierte en null.
    return Number.isFinite(d) ? d : 'infinito'
  }),
  agrupado: geo.porCelda(entrada.puntos).map((g) => ({
    clave: g.celda.clave,
    cuantos: g.dentro.length,
  })),
}

process.stdout.write(JSON.stringify(salida))
