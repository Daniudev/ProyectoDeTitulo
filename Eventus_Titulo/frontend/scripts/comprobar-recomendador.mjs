/**
 * ¿Cumple el recomendador de la apertura su propia regla?
 *
 *     node scripts/comprobar-recomendador.mjs
 *
 * ------------------------------------------------------------------------
 * Qué se comprueba, y por qué justo esto
 * ------------------------------------------------------------------------
 * La tarjeta del principio **es publicidad**: aquí solo entran eventos pagados,
 * así que no pasa la prueba de «si se quitara lo pagado, ¿quedaría algo útil?».
 * Lo que la mantiene aceptable son cuatro condiciones, y tres se pueden medir sin
 * abrir un navegador — así que se miden:
 *
 *   1. **Exige coincidir.** Un evento pagado que no encaja con los intereses ni
 *      con la zona **no entra**, aunque no haya nada más. El dinero ordena entre
 *      los que coinciden; no mete a los que no. Si esto se cae, «promocionado»
 *      pasa a significar «pagando sales aunque no tenga nada que ver contigo», y
 *      ahí la recomendación deja de valer para quien la lee — que es quien la
 *      sostiene.
 *   2. **Si nada coincide, no hay tarjeta.** No se rellena con orgánicos para que
 *      salga algo: una superficie de anuncios vacía es no tener anuncios.
 *   3. **Solo pagados, y con tope.** Un orgánico que encaja perfectamente no
 *      entra aquí; su sitio es la lista.
 *
 * La cuarta —que no bloquea el mapa y se descarta— es de la pantalla y se ve
 * mirando.
 *
 * Y se comprueba el **porqué**, porque una recomendación que no dice de dónde
 * sale no se puede evaluar ni corregir.
 */
import { createServer } from 'vite'
const s = await createServer({ root: process.cwd(), server: { middlewareMode: true }, logLevel: 'error' })
const { paraTi, coincide } = await s.ssrLoadModule('/src/eventos/recomendar.js')

const ev = (id, cat, destacado, lat = -33.44, lng = -70.66) => ({
  id, category_id: cat, category: { name: `Cat${cat}` }, destacado,
  latitude: lat, longitude: lng, starts_at: '2026-09-01T20:00:00Z',
  date: '2026-09-01T20:00:00Z', description: 'algo', images: [],
})

const usuario = { intereses: [2], zona: { centro: { lat: -33.44, lng: -70.66 }, radioKm: 8, comuna: 'ti' } }
const sinZona = { intereses: [2], zona: null }
const sinNada = { intereses: [], zona: null }

const casos = [
  ['pagado que coincide por interes', [ev(1, 2, true)], usuario, 1],
  ['pagado que NO coincide (otra categoria, lejos)', [ev(1, 9, true, -20, -60)], sinZona, 0],
  ['pagado que coincide solo por cercania', [ev(1, 9, true)], usuario, 1],
  ['organico que coincide: NO entra (solo pagados)', [ev(1, 2, false)], usuario, 0],
  ['sin intereses ni zona: no hay tarjeta', [ev(1, 2, true)], sinNada, 0],
  ['tope de 3 aunque haya 6', Array.from({length:6},(_,i)=>ev(i,2,true)), usuario, 3],
]
let mal = 0
for (const [nombre, eventos, u, esperado] of casos) {
  const r = paraTi({ eventos, usuario: u, promocionados: eventos.filter(e=>e.destacado).map(e=>e.id) })
  const ok = r.length === esperado
  mal += ok ? 0 : 1
  console.log(`  ${ok ? 'OK  ' : 'MAL '} ${nombre}: ${r.length} (esperado ${esperado})${r[0]?.porQue ? ' | porque: "'+r[0].porQue+'"' : ''}`)
}
console.log(`\n  el porqué, con interés y cercanía: "${coincide(ev(1, 2, true), usuario)}"`)
await s.close()
console.log(
  `\n${mal === 0 ? 'TODO VERDE: el recomendador exige coincidir.' : `${mal} FALLO(S).`}`,
)
process.exit(mal ? 1 : 0)
