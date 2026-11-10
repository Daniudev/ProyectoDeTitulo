/**
 * «Dónde publicar»: pedirle al servidor las zonas y traducirlas para el mapa.
 *
 * ------------------------------------------------------------------------
 * Esto ya no calcula nada, y ese es el cambio
 * ------------------------------------------------------------------------
 * En el prototipo este archivo tenía la puntuación entera dentro: agrupaba los
 * eventos en celdas, sumaba 40 % de actividad, 40 % de valoración y −20 % de
 * competencia, y ordenaba. Funcionaba porque todos los datos estaban en el
 * navegador.
 *
 * Ahora el histórico son 1.500 eventos y un modelo entrenado, así que la
 * puntuación vive en el servidor —`GET /api/analytics/recomendaciones`— y lo que
 * queda aquí es **traducir**: del JSON de la API a las formas que esperan el
 * mapa y la tarjeta. La heurística de tres términos no se perdió; sigue siendo
 * la que contesta cuando el modelo no está disponible, solo que también del lado
 * del servidor.
 *
 * Los nombres de los mandos se quedan aquí porque son de la pantalla: el
 * servidor recibe números y devuelve números, y cómo se llaman las tres franjas
 * en castellano es cosa de quien las enseña.
 */
import { API_BASE } from '../config'

/** Cuántos candidatos se piden. Una lista que se defiende es corta. */
export const CUANTOS_CANDIDATOS = 5

/** Cuántos antecedentes hacen falta para que una zona opine. */
export const MINIMO_ANTECEDENTES = 3

/**
 * Las franjas, con la hora que se le manda al servidor.
 *
 * Se eligen por la hora de inicio real del evento, que existe en los datos. Son
 * tres y no un deslizador: un deslizador promete una precisión que el modelo no
 * tiene, y tres pasos se pueden probar uno a uno para ver cómo cambia la
 * respuesta.
 */
export const FRANJAS = [
  { clave: 'manana', titulo: 'Mañana', hora: 11 },
  { clave: 'tarde', titulo: 'Tarde', hora: 17 },
  { clave: 'noche', titulo: 'Noche', hora: 20 },
]

/**
 * La escala de público. Es el mando que hace que la respuesta hable **del evento
 * de quien pregunta**: un sitio bueno para ochenta personas no es un sitio bueno
 * para cinco mil.
 *
 * No es cosmético. Sin este filtro el recomendador contestaba «haz tu feria de
 * comida para 200 personas en el Santander Arena», porque el promedio de esa zona
 * es alto gracias a conciertos de tres mil.
 */
export const ESCALAS = [
  { clave: 'pequeno', titulo: 'Pequeño' },
  { clave: 'mediano', titulo: 'Mediano' },
  { clave: 'grande', titulo: 'Grande' },
]

/** De `"−4657:−8205"` al objeto que el mapa usa como identidad de celda. */
const celdaDesde = (clave) => {
  const [fila, columna] = clave.split(':')
  return { fila: Number(fila), columna: Number(columna), clave }
}

/**
 * Un candidato del servidor, con la forma que espera el mapa.
 *
 * El mapa pide `{ celda, nombre, puntos, latitude, longitude }` porque así lo
 * dejó el port; la API habla de `ancla` y `prediccion`. La traducción vive aquí
 * y no en el mapa a propósito: el mapa no tiene por qué saber que detrás hay un
 * modelo, y el día que la respuesta cambie de forma se cambia un archivo.
 */
const comoSpot = (c, i) => ({
  celda: celdaDesde(c.celda),
  nombre: c.ancla?.nombre ?? 'Esta zona',
  entorno: Boolean(c.ancla?.entorno),
  latitude: c.ancla?.latitude,
  longitude: c.ancla?.longitude,
  // Lo que se enseña dentro del pin. Se redondea porque un «26,7 personas»
  // promete una precisión que el intervalo desmiente.
  puntos: Math.round(c.prediccion),
  posicion: i + 1,
  nivel: c.nivel,
  antecedentes: c.antecedentes,
  nota: c.nota_de_la_zona,
  competencia: c.competencia,
  partes: c.partes ?? null,
  // El detalle comprobable: desde cuándo, en qué recintos, cuántos calificados.
  sostiene: c.sostiene ?? null,
  intervalo: c.intervalo ?? null,
  porque: c.porque ?? [],
})

/**
 * La rejilla, normalizada para que el mapa pinte intensidades comparables.
 *
 * `intensidad` va de 0 a 1 **dentro de esta respuesta**, no en una escala
 * absoluta: lo que se está comparando son las zonas entre sí. Las celdas sin
 * evidencia suficiente se dejan pasar con intensidad cero — el mapa las pinta
 * apagadas, que es la forma de decir «acá no sé» sin decir «acá es malo».
 */
const comoRejilla = (celdas = []) => {
  const conDatos = celdas.filter((c) => c.suficiente)
  const mayor = conDatos.reduce((m, c) => Math.max(m, c.prediccion), 0) || 1
  return celdas.map((c) => ({
    celda: celdaDesde(c.celda),
    anillo: c.poligono,
    intensidad: c.suficiente ? Math.min(1, Math.max(0, c.prediccion / mayor)) : 0,
    suficiente: c.suficiente,
    antecedentes: c.antecedentes,
  }))
}

/**
 * El 402: «dónde publicar» es del plan Productora y esta cuenta no lo tiene.
 *
 * No es una avería —es la respuesta a «¿esto entra en mi plan?»— así que va
 * marcado con `sinPlan`, y la pantalla ofrece el plan en vez de enseñar «no se
 * pudo consultar». El texto es el del servidor, que lleva el precio.
 */
async function errorSinPlan(respuesta) {
  const { detail } = await respuesta.json().catch(() => ({}))
  const error = new Error(detail ?? 'Dónde publicar es parte del plan Productora.')
  error.sinPlan = true
  return error
}

/**
 * Le pregunta al servidor dónde conviene publicar.
 *
 * `senal` es un `AbortSignal`: los mandos se pulsan más rápido de lo que tarda
 * una petición, y sin cancelar la anterior la respuesta vieja puede llegar
 * después de la nueva y pisarla. Es el fallo que hace que la pantalla enseñe lo
 * que se pidió hace dos clics.
 */
export async function pedirSpots(
  authenticatedFetch,
  { categoriaId, fecha, franja, escala = 'mediano', verElAno = false, senal } = {},
) {
  const parametros = new URLSearchParams()
  if (categoriaId) parametros.set('category_id', String(categoriaId))
  /*
   * La fecha es parte de la pregunta, no un adorno. La estacionalidad entra en
   * la predicción —diciembre no es septiembre— y la competencia es una
   * afirmación sobre una semana concreta. Sin fecha el servidor contesta igual,
   * pero avisa de que la cifra es la de un mes cualquiera.
   */
  if (fecha) parametros.set('fecha', fecha)
  if (franja) {
    const elegida = FRANJAS.find((f) => f.clave === franja)
    if (elegida) parametros.set('franja', String(elegida.hora))
  }
  parametros.set('escala', escala)
  parametros.set('limite', String(CUANTOS_CANDIDATOS))
  // La rejilla solo se pide cuando se va a pintar: son ~55 polígonos y no hacen
  // falta para la lista.
  if (verElAno) parametros.set('incluir_rejilla', 'true')

  const respuesta = await authenticatedFetch(
    `${API_BASE}/analytics/recomendaciones?${parametros}`,
    { signal: senal },
  )
  if (respuesta.status === 402) throw await errorSinPlan(respuesta)
  if (!respuesta.ok) {
    throw new Error(`El recomendador contestó ${respuesta.status}`)
  }
  const datos = await respuesta.json()

  return {
    estado: datos.estado,
    escala: datos.escala,
    fecha: datos.fecha,
    modelo: datos.modelo,
    candidatos: (datos.candidatos ?? []).map(comoSpot),
    rejilla: comoRejilla(datos.rejilla),
    sinEvidencia: datos.sin_evidencia ?? 0,
    advertencias: datos.advertencias ?? [],
    alimentadoCon: datos.alimentado_con ?? null,
  }
}


/**
 * Lo que escribió la gente sobre los eventos que ya se hicieron en una zona.
 *
 * Devuelve los textos en crudo; agruparlos por aspecto es cosa de
 * `aspectosDeResenas`, que ya existía y **cita en vez de redactar**. Es la
 * pregunta siguiente a «dónde publicar»: una nota de 3,1 no dice si el problema
 * fue el sonido, la comida o el estacionamiento, y esas tres se arreglan de
 * forma distinta.
 */
export async function pedirResenasDeZona(
  authenticatedFetch,
  { celda, categoriaId, senal } = {},
) {
  const parametros = new URLSearchParams({ celda })
  if (categoriaId) parametros.set('category_id', String(categoriaId))
  const respuesta = await authenticatedFetch(
    `${API_BASE}/analytics/zona/resenas?${parametros}`,
    { signal: senal },
  )
  if (respuesta.status === 402) throw await errorSinPlan(respuesta)
  if (!respuesta.ok) throw new Error(`Las reseñas de la zona contestaron ${respuesta.status}`)
  return respuesta.json()
}
