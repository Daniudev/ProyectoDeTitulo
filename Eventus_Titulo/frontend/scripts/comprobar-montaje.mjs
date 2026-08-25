/**
 * ¿Monta la app, o deja la página en blanco?
 *
 *     node scripts/comprobar-montaje.mjs
 *
 * ------------------------------------------------------------------------
 * Por qué existe
 * ------------------------------------------------------------------------
 * El 24 de agosto de 2026, al montar el mapa portado, la app quedó en blanco.
 * Y lo peor no fue el error, fue lo callado que era:
 *
 *   - `vite build` compilaba sin una queja
 *   - el servidor de desarrollo no imprimía nada
 *   - el HTML se servía correctamente, con su `<div id="root">`
 *
 * El motivo solo aparecía en la consola del navegador: un `useMemo` colocado
 * unas líneas por encima del `useState` del que leía, o sea un acceso en la zona
 * muerta temporal de un `const`. React desmontaba el árbol entero y dejaba el
 * `root` vacío.
 *
 * Este script encuentra esa clase de fallo **sin abrir un navegador**: carga los
 * módulos con el transformador de Vite y renderiza el árbol con
 * `react-dom/server`. Si algo lanza al montar, sale aquí con su pila.
 *
 * ------------------------------------------------------------------------
 * Qué NO comprueba, y esto ya falló dos veces
 * ------------------------------------------------------------------------
 * **El árbol principal.** `App` arranca con `loading = true` y devuelve solo la
 * pantalla de carga, así que `renderToString` nunca llega al mapa, a la barra ni
 * a los modales. Un error dentro de ese JSX —una variable que no existe, un
 * componente `undefined`— pasa por aquí en verde.
 *
 * Pasó el 24 de agosto de 2026: al cambiar al tema de tres estados quedó un
 * `onClick={toggleTheme}` con `toggleTheme` ya inexistente. Este script dijo
 * VERDE y la página se quedó en blanco.
 *
 * **La lección es que para eso ya había una herramienta mejor y no se estaba
 * usando: el linter.** `npm run lint` lo caza con `no-undef`, sin renderizar
 * nada, y además encuentra imports y variables muertas. Así que
 * `npm run comprobar` corre los dos, y este script es el complemento —lo que un
 * linter no puede saber: que el árbol se monta de verdad— y no la red principal.
 *
 * Y el linter también tenía un hueco, encontrado el 24 de agosto de 2026 al
 * reescribir `MyEventsPage`: `no-undef` **no ve el nombre de un elemento JSX**,
 * porque para espree un `JSXIdentifier` no es una referencia. Un `<Button/>` sin
 * su import pasaba limpio por el linter y VERDE por aquí, que es literalmente el
 * fallo de la página en blanco con las dos redes puestas. Se cierra con
 * `react/jsx-no-undef`, ya activa en `eslint.config.js`.
 *
 * El otro agujero se cerró de otra forma: el retorno temprano de `loading` en
 * `App.jsx` se quitó al portar la portada del prototipo, así que ahora
 * `renderToString` **sí** recorre el árbol principal. Antes pintaba unos
 * cientos de caracteres —la pantalla de carga— y ahora unos 4.400.
 *
 * Tampoco comprueba nada que dependa del navegador: WebGL —o sea que el mapa
 * **pinte**—, el diseño, los estilos, los eventos de ratón, ni las peticiones a
 * la API. Que esto pase en verde significa «los módulos cargan y el árbol se
 * monta», no «la app funciona».
 */
import { createServer } from 'vite'

/*
 * Mínimos del navegador que el código lee al montar. Se ponen a mano en vez de
 * usar jsdom para no añadir una dependencia de 3 MB a un script de diagnóstico.
 */
globalThis.window = globalThis
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} }
globalThis.matchMedia = () => ({
  matches: false,
  addEventListener() {}, removeEventListener() {},
  addListener() {}, removeListener() {},
})
globalThis.location = {
  href: 'http://localhost:5173/', protocol: 'http:',
  host: 'localhost:5173', origin: 'http://localhost:5173',
}
globalThis.document = {
  location: globalThis.location,
  createElement: () => ({ setAttribute() {}, style: {} }),
  documentElement: {
    setAttribute() {}, removeAttribute() {}, getAttribute: () => null,
    classList: { add() {}, remove() {} },
  },
  addEventListener() {}, removeEventListener() {},
}

// Módulos que solo tienen que cargarse sin lanzar. Cubre el otro fallo silencioso
// de la familia: un `export default` que falta y deja el componente en undefined.
const MODULOS = [
  '/src/App.jsx',
  '/src/mapa/MapaEventos.jsx',
  '/src/mapa/MapaPortado.jsx',
  '/src/mapa/adaptador.js',
  '/src/mapa/categorias.js',
  '/src/ui/Button.jsx',
  '/src/marca/index.js',
  // El panel del organizador y su módulo de la brecha. Van aquí porque solo se
  // montan detrás de un overlay abierto, así que el render del árbol de abajo no
  // los toca: sin esta línea, un `export default` que falte aparecería recién al
  // pulsar el menú.
  '/src/eventos/PanelOrganizador.jsx',
  '/src/eventos/EvaluacionEvento.jsx',
  '/src/eventos/PerfilAsistente.jsx',
  '/src/eventos/PerfilOrganizador.jsx',
  '/src/eventos/CalendarioLugar.jsx',
  '/src/crecer/Planes.jsx',
  '/src/cuenta/CambiarClave.jsx',
  '/src/eventos/aspectos.js',
  '/src/eventos/preguntas.js',
  '/src/eventos/brecha.js',
  // El panel del equipo. Es una entrada de Vite aparte (`admin.html`), así que
  // **nada de lo que comprueba la app llega hasta aquí**: podría estar roto del
  // todo y `npm run comprobar` seguiría diciendo TODO VERDE. Una segunda entrada
  // es una segunda superficie que se rompe en silencio.
  '/src/admin/Admin.jsx',
  '/src/admin/api.js',
]

const servidor = await createServer({
  root: process.cwd(),
  server: { middlewareMode: true },
  logLevel: 'error',
})

let fallos = 0

console.log('Carga de módulos:')
for (const ruta of MODULOS) {
  try {
    const mod = await servidor.ssrLoadModule(ruta)
    const tipo = typeof mod.default
    const esComponente = ruta.endsWith('.jsx')
    // Un .jsx sin `export default` deja el componente en undefined, y usarlo da
    // «Element type is invalid» en tiempo de render, lejos de la causa.
    const mal = esComponente && tipo !== 'function'
    fallos += mal
    console.log(`  ${mal ? 'MAL ' : 'OK  '} ${ruta}${esComponente ? `  (default: ${tipo})` : ''}`)
  } catch (e) {
    fallos += 1
    console.log(`  MAL  ${ruta}`)
    console.log(`       ${String(e.message).split('\n')[0].slice(0, 160)}`)
  }
}

console.log('\nMontaje del árbol completo:')
try {
  const { renderToString } = await import('react-dom/server')
  const React = (await import('react')).default
  const App = (await servidor.ssrLoadModule('/src/App.jsx')).default
  const { AuthProvider } = await servidor.ssrLoadModule('/src/context/AuthContext.jsx')

  // Sin `ThemeProvider`: se borró el 24 de agosto de 2026 porque ya no lo
  // consumía nadie y su efecto peleaba por `data-bs-theme` con `theme.js`.
  const html = renderToString(
    React.createElement(AuthProvider, null, React.createElement(App)),
  )
  if (!html.trim()) {
    fallos += 1
    console.log('  MAL  monta pero no pinta nada: HTML vacío')
  } else {
    console.log(`  OK   monta y pinta ${html.length} caracteres de HTML`)
  }
} catch (e) {
  fallos += 1
  console.log('  MAL  lanza al montar:')
  console.log(
    String(e.stack)
      .split('\n')
      .filter((l) => !/node_modules|node:internal/.test(l))
      .slice(0, 6)
      .map((l) => `       ${l.trim()}`)
      .join('\n'),
  )
}

/*
 * El panel del equipo, que es la otra entrada.
 *
 * Se monta **sin sesión**, que es el estado en que llega cualquiera que abra la
 * dirección: `AuthProvider` arranca sin token —el `localStorage` de arriba
 * devuelve siempre null— así que lo que se renderiza es la pantalla de entrada.
 * Con eso basta para lo que este script sabe encontrar: que los módulos cargan y
 * que el árbol se monta sin lanzar.
 *
 * Lo que NO cubre, y conviene tenerlo escrito para no confiarse: las cuatro
 * secciones del panel solo se montan con sesión de administrador y datos del
 * servidor, así que un fallo dentro de `Pulso`, `EventosEnRevision`,
 * `Solicitudes` o `Bandeja` pasa por aquí en verde. Es el mismo agujero que tenía
 * `App.jsx` con su retorno temprano de `loading`, y la red para eso es el linter.
 */
console.log('\nMontaje del panel del equipo (sin sesión):')
try {
  const { renderToString } = await import('react-dom/server')
  const React = (await import('react')).default
  const Admin = (await servidor.ssrLoadModule('/src/admin/Admin.jsx')).default
  const { AuthProvider } = await servidor.ssrLoadModule('/src/context/AuthContext.jsx')

  const html = renderToString(
    React.createElement(AuthProvider, null, React.createElement(Admin)),
  )
  if (!html.trim()) {
    fallos += 1
    console.log('  MAL  monta pero no pinta nada: HTML vacío')
  } else {
    console.log(`  OK   monta y pinta ${html.length} caracteres de HTML`)
  }
} catch (e) {
  fallos += 1
  console.log('  MAL  lanza al montar:')
  console.log(
    String(e.stack)
      .split('\n')
      .filter((l) => !/node_modules|node:internal/.test(l))
      .slice(0, 6)
      .map((l) => `       ${l.trim()}`)
      .join('\n'),
  )
}

await servidor.close()
console.log(`\n${fallos === 0 ? 'TODO VERDE: la app y el panel montan.' : `${fallos} FALLO(S).`}`)
process.exit(fallos === 0 ? 0 : 1)
