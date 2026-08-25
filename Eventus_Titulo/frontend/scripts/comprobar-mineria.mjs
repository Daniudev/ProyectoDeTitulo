/**
 * ¿La minería de texto encuentra algo, y es lo que dice encontrar?
 *
 *     node scripts/comprobar-mineria.mjs
 *
 * ------------------------------------------------------------------------
 * Por qué existe
 * ------------------------------------------------------------------------
 * Los dos extractores —`aspectos.js` sobre las reseñas y `preguntas.js` sobre los
 * comentarios— son **reglas sobre texto**, y las reglas fallan en silencio: si el
 * léxico no casa con lo que la gente escribe, el bloque sale vacío y la pantalla
 * se ve «bien» porque simplemente no dibuja nada. Nadie se entera.
 *
 * Así que esto los corre contra la base sembrada y enseña el resultado. No
 * comprueba que el análisis sea *bueno* —eso no lo puede saber un script— sino
 * que la tubería está conectada: hay texto, el léxico casa, y los grupos salen.
 *
 * ------------------------------------------------------------------------
 * Y una cosa que este script deja a la vista a propósito
 * ------------------------------------------------------------------------
 * El texto que analiza está **sembrado por nosotros**, así que encontrar lo que
 * plantamos no demuestra nada sobre la realidad. Lo que demuestra es que la
 * pantalla tendrá qué enseñar. Esa distinción va escrita en la salida, para que
 * nadie copie estos números a una diapositiva como si fueran un hallazgo.
 */
import { createServer } from 'vite'

const API = process.env.API_BASE ?? 'http://127.0.0.1:8000/api'

const servidor = await createServer({
  root: process.cwd(),
  server: { middlewareMode: true },
  logLevel: 'error',
})

const { aspectosDeResenas, MINIMO_PARA_RESUMIR } =
  await servidor.ssrLoadModule('/src/eventos/aspectos.js')
const { preguntasRepetidas, MINIMO_PARA_AGRUPAR } =
  await servidor.ssrLoadModule('/src/eventos/preguntas.js')

const entra = async (email) => {
  const cuerpo = new FormData()
  cuerpo.append('username', email)
  cuerpo.append('password', 'eventus2026')
  const r = await fetch(`${API}/users/login`, { method: 'POST', body: cuerpo })
  if (!r.ok) throw new Error(`no se pudo entrar como ${email}`)
  return (await r.json()).access_token
}

let fallos = 0
const token = await entra('organizadora@eventus.cl')
const cab = { Authorization: `Bearer ${token}` }

const mios = await (await fetch(`${API}/events/my/events`, { headers: cab })).json()
const pasados = mios.filter((e) => new Date(e.date) < new Date())

console.log(`Eventos pasados de la cuenta de demostración: ${pasados.length}\n`)

for (const ev of pasados.slice(0, 3)) {
  console.log(`«${ev.name}»`)

  const resenas = await (await fetch(`${API}/reviews/event/${ev.id}`)).json()
  const lista = Array.isArray(resenas) ? resenas : (resenas.resenas ?? [])
  const temas = aspectosDeResenas(lista)
  console.log(`  reseñas leídas: ${temas.leidas} · ¿suficientes para resumir? ` +
    `${temas.suficientes ? 'sí' : `no (hacen falta ${MINIMO_PARA_RESUMIR})`}`)
  if (temas.aspectos.length === 0) {
    fallos += 1
    console.log('  MAL  ningún aspecto encontrado: el léxico no casa con el texto')
  } else {
    for (const a of temas.aspectos) {
      console.log(`    ${a.aspecto.padEnd(16)} ${a.menciones} menciones · ` +
        `${a.negativas} negativas, ${a.positivas} positivas`)
    }
  }

  const comentarios = await (await fetch(`${API}/comments/event/${ev.id}`)).json()
  const cs = (Array.isArray(comentarios) ? comentarios : comentarios.comentarios ?? [])
    .map((c) => ({ ...c, texto: c.texto ?? c.content }))
  const grupos = preguntasRepetidas(cs)
  console.log(`  comentarios: ${cs.length} · grupos de ${MINIMO_PARA_AGRUPAR}+ : ${grupos.length}`)
  if (cs.length > 0 && grupos.length === 0) {
    fallos += 1
    console.log('  MAL  hay comentarios y no se agrupó ninguno')
  }
  for (const g of grupos) {
    console.log(`    ${g.cuantas} preguntaron por [${g.comunes.join(', ')}]`)
    console.log(`      p.ej. «${g.ejemplos[0].texto}»`)
  }
  console.log()
}

await servidor.close()
console.log(
  fallos === 0
    ? 'TODO VERDE: la minería encuentra texto y lo agrupa.\n' +
      '(El texto está SEMBRADO: esto dice que la tubería funciona, no qué opina nadie.)'
    : `${fallos} FALLO(S).`,
)
process.exit(fallos === 0 ? 0 : 1)
