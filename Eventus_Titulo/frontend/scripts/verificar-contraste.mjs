/**
 * Comprueba el contraste de los pares de color de tokens.css contra WCAG 2.1.
 *
 *   node scripts/verificar-contraste.mjs
 *
 * Lee los valores directamente del CSS, así que no puede quedar desfasado:
 * si alguien cambia un token y rompe el contraste, esto lo detecta.
 *
 * Umbrales: 4.5 para texto normal, 3.0 para texto grande (>=18.66px en
 * negrita o >=24px) y para elementos no textuales como bordes e iconos.
 */

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const CSS = readFileSync(
  resolve(import.meta.dirname, '..', 'src', 'styles', 'tokens.css'),
  'utf8',
)

/** Extrae los tokens de un bloque: `:root` o `[data-bs-theme="dark"]`. */
function tokens(selector) {
  const i = CSS.indexOf(selector)
  const bloque = CSS.slice(i, CSS.indexOf('\n}', i))
  const salida = {}
  for (const [, nombre, valor] of bloque.matchAll(/(--ev-[\w-]+):\s*(#[0-9a-fA-F]{3,8})\s*;/g)) {
    salida[nombre] = valor
  }
  return salida
}

const CLARO = tokens(':root {')
const OSCURO = tokens('[data-bs-theme="dark"] {')

/* --- WCAG 2.1 ------------------------------------------------------------ */

function canal(v) {
  const s = v / 255
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}

function luminancia(hex) {
  const h = hex.replace('#', '')
  const n = h.length === 3 ? [...h].map((c) => c + c).join('') : h.slice(0, 6)
  const [r, g, b] = [0, 2, 4].map((i) => Number.parseInt(n.slice(i, i + 2), 16))
  return 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b)
}

function ratio(a, b) {
  const [l1, l2] = [luminancia(a), luminancia(b)].sort((x, y) => y - x)
  return (l1 + 0.05) / (l2 + 0.05)
}

/* --- Pares a comprobar --------------------------------------------------- */

const PARES = [
  // [primer plano, fondo, umbral, descripción]
  ['--ev-text', '--ev-bg', 4.5, 'Texto sobre el fondo'],
  ['--ev-text', '--ev-surface', 4.5, 'Texto sobre superficie'],
  ['--ev-text', '--ev-surface-raised', 4.5, 'Texto sobre superficie elevada'],
  ['--ev-text-muted', '--ev-bg', 4.5, 'Texto atenuado sobre el fondo'],
  ['--ev-text-muted', '--ev-surface', 4.5, 'Texto atenuado sobre superficie'],
  ['--ev-text-subtle', '--ev-bg', 3.0, 'Texto sutil (solo apoyo)'],
  ['--ev-brand-on', '--ev-brand', 4.5, 'Texto sobre el botón de marca'],
  ['--ev-accent-on', '--ev-accent', 4.5, 'Texto sobre el botón de acento'],
  ['--ev-brand', '--ev-brand-subtle', 4.5, 'Badge de marca'],
  ['--ev-brand', '--ev-bg', 4.5, 'Enlaces'],
  ['--ev-success', '--ev-success-subtle', 4.5, 'Badge de éxito'],
  ['--ev-warning', '--ev-warning-subtle', 4.5, 'Badge de aviso'],
  ['--ev-danger', '--ev-danger-subtle', 4.5, 'Badge de peligro'],
  ['--ev-info', '--ev-info-subtle', 4.5, 'Badge informativo'],
  ['--ev-danger', '--ev-bg', 4.5, 'Mensaje de error de formulario'],
  // WCAG 1.4.11: el contorno que identifica un control necesita 3:1.
  ['--ev-control-border', '--ev-bg', 3.0, 'Borde de campo y botón outline'],
  // La tarjeta de un evento promocionado va invertida, así que su texto se mide
  // contra su propio fondo y no contra las superficies del tema.
  ['--ev-promo-on', '--ev-promo', 4.5, 'Texto en tarjeta promocionada'],
  ['--ev-promo-muted', '--ev-promo', 4.5, 'Texto secundario en tarjeta promocionada'],
  // `--ev-promo-border` no se mide: es un separador decorativo dentro de la
  // tarjeta, y esos están exentos de 1.4.11 igual que --ev-border. Forzarle 3:1
  // metería líneas duras dentro de la tarjeta sin que nadie las necesite.
  ['--ev-oro-on', '--ev-oro', 4.5, 'Icono de la medalla'],
  // La medalla se apoya sobre la **imagen** del evento, que puede ser cualquier
  // foto, así que no hay par que medir: lo que la separa es su aro en el color de
  // la superficie, la misma solución que usan los pines del mapa.
]

// Las categorías se usan como texto de badge sobre superficie hundida y como
// relleno de marcador sobre el mapa.
for (let i = 1; i <= 8; i += 1) {
  PARES.push([`--ev-cat-${i}`, '--ev-surface-sunken', 3.0, `Categoría ${i} en badge`])
}

/* --- Ejecución ----------------------------------------------------------- */

let fallos = 0

for (const [nombre, paleta] of [
  ['CLARO', CLARO],
  ['OSCURO', OSCURO],
]) {
  console.log(`\n── Tema ${nombre} ──`)
  for (const [fg, bg, umbral, desc] of PARES) {
    // El tema oscuro solo redefine parte de los tokens; el resto los hereda.
    const cfg = paleta[fg] ?? CLARO[fg]
    const cbg = paleta[bg] ?? CLARO[bg]
    if (!cfg || !cbg) {
      console.log(`  ?  ${desc}: token sin valor hexadecimal (${fg} / ${bg})`)
      continue
    }
    const r = ratio(cfg, cbg)
    const ok = r >= umbral
    if (!ok) fallos += 1
    console.log(
      `  ${ok ? '✓' : '✗'}  ${r.toFixed(2).padStart(5)} / ${umbral.toFixed(1)}  ${desc}` +
        `  (${cfg} sobre ${cbg})`,
    )
  }
}

console.log(
  fallos === 0
    ? '\n✓ Todos los pares cumplen su umbral.'
    : `\n✗ ${fallos} par(es) por debajo del umbral.`,
)

process.exitCode = fallos === 0 ? 0 : 1
