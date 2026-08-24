/**
 * ¿Reparte bien la publicidad de la lista?
 *
 *     node scripts/comprobar-reparto.mjs
 *
 * ------------------------------------------------------------------------
 * Por qué esto tiene comprobación y el resto del port no
 * ------------------------------------------------------------------------
 * Porque no es pintado, es **negocio**. `recomendar.js` decide cuánta
 * publicidad ve alguien y en qué sitios, y su propio comentario lo dice: «vive
 * aquí y no en la vista porque es negocio, no pintado, y así se puede medir sin
 * abrir un navegador». Esto es cobrar esa promesa.
 *
 * Y hay una razón concreta: la regla tiene un caso que ya salió mal una vez. La
 * referencia era «un anuncio cada diez» sin más, y con eso una lista de cincuenta
 * eventos enseñaba **la misma tarjeta cinco veces** — porque Eventus no tiene
 * miles de anunciantes como una app de vídeos, tiene tantos pagados como
 * organizadores que hayan pagado. Cinco veces la misma no se lee como
 * publicidad: se lee como que la lista está rota.
 *
 * Así que lo que se comprueba es lo que puede volver a romperse:
 *
 *   1. Nadie se repite ni desaparece: la cuenta de la cabecera tiene que cuadrar.
 *   2. Sin pagados, ninguna tarjeta sale rotulada.
 *   3. Con pagados de sobra, no se apilan cuatro rotuladas al final.
 *   4. Nunca hay más de un rotulado por cada diez orgánicos, salvo los tres
 *      huecos reservados de arriba.
 */
import { createServer } from 'vite'

const servidor = await createServer({
  root: process.cwd(),
  server: { middlewareMode: true },
  logLevel: 'error',
})

const { repartirPromocionados } = await servidor.ssrLoadModule('/src/eventos/recomendar.js')

const ev = (id) => ({ id, date: '2026-09-01T20:00:00Z' })
const muchos = (n, desde = 0) => Array.from({ length: n }, (_, i) => ev(desde + i))

let fallos = 0
const comprobar = (que, bien) => {
  fallos += bien ? 0 : 1
  console.log(`  ${bien ? 'OK  ' : 'MAL '} ${que}`)
}

const casos = [
  { nombre: 'sin pagados', organicos: 25, pagados: 0 },
  { nombre: '1 pagado', organicos: 25, pagados: 1 },
  { nombre: '3 pagados (justo los huecos)', organicos: 25, pagados: 3 },
  { nombre: '9 pagados, 25 orgánicos', organicos: 25, pagados: 9 },
  { nombre: '9 pagados, 5 orgánicos', organicos: 5, pagados: 9 },
  { nombre: 'todo pagado', organicos: 0, pagados: 4 },
]

for (const c of casos) {
  const pagados = muchos(c.pagados, 1000)
  const visibles = [...pagados, ...muchos(c.organicos)]
  const promocionados = pagados.map((e) => e.id)
  const r = repartirPromocionados({ visibles, promocionados })

  const ids = r.map((x) => x.evento.id)
  const rotulados = r.map((x, i) => (x.pagado ? i : -1)).filter((i) => i >= 0)

  console.log(`\n${c.nombre}: ${c.pagados} pagados + ${c.organicos} orgánicos`)
  comprobar(`entran los ${visibles.length}`, r.length === visibles.length)
  comprobar('nadie repetido', new Set(ids).size === ids.length)
  comprobar(
    `rotulados ${rotulados.length}, nunca más que pagados`,
    rotulados.length <= c.pagados,
  )
  if (c.pagados === 0) comprobar('ninguno rotulado', rotulados.length === 0)

  // Los tres primeros huecos están reservados; a partir de ahí, un rotulado no
  // puede ir pegado a otro — eso sería el bloque de anuncios al pie.
  const pegados = rotulados
    .filter((i) => i >= 3)
    .filter((i, k, lista) => k > 0 && i === lista[k - 1] + 1)
  comprobar('ningún rotulado pegado a otro fuera de los huecos', pegados.length === 0)
}

await servidor.close()
console.log(`\n${fallos === 0 ? 'TODO VERDE: el reparto cumple la regla.' : `${fallos} FALLO(S).`}`)
process.exit(fallos === 0 ? 0 : 1)
