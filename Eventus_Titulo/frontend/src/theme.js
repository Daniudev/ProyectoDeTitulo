/**
 * Gestión del tema claro / oscuro.
 *
 * Se apoya en el soporte nativo de Bootstrap 5.3: el atributo
 * `data-bs-theme` en <html> es lo único que hace falta para que todos los
 * componentes de Bootstrap y nuestros tokens cambien de tema a la vez.
 *
 * Tres valores posibles: 'light', 'dark' y 'system'. 'system' no se escribe
 * en el DOM — se resuelve contra la preferencia del sistema operativo y sigue
 * sus cambios en vivo.
 */

const CLAVE = 'ev-theme'

/** Preferencia guardada, o 'system' si nunca se eligió una. */
export function leerPreferencia() {
  try {
    const guardada = localStorage.getItem(CLAVE)
    return guardada === 'light' || guardada === 'dark' ? guardada : 'system'
  } catch {
    // Modo privado o almacenamiento bloqueado: seguimos al sistema.
    return 'system'
  }
}

/** El tema que el sistema operativo pide ahora mismo. */
export function temaDelSistema() {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

/** Traduce una preferencia al tema concreto que hay que pintar. */
export function resolverTema(preferencia) {
  return preferencia === 'system' ? temaDelSistema() : preferencia
}

/** Escribe el tema en <html>. Es el único punto que toca el DOM. */
export function aplicarTema(preferencia) {
  document.documentElement.setAttribute('data-bs-theme', resolverTema(preferencia))
}

/** Guarda la preferencia y la aplica. */
export function guardarPreferencia(preferencia) {
  try {
    if (preferencia === 'system') localStorage.removeItem(CLAVE)
    else localStorage.setItem(CLAVE, preferencia)
  } catch {
    // Si no se puede persistir, al menos que el cambio se vea en esta sesión.
  }
  aplicarTema(preferencia)
}

/**
 * Avisa cuando el sistema cambia de tema, para que 'system' se mantenga al día.
 * Devuelve la función de limpieza.
 */
export function escucharSistema(alCambiar) {
  const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
  if (!mq) return () => {}
  const handler = () => alCambiar(temaDelSistema())
  mq.addEventListener('change', handler)
  return () => mq.removeEventListener('change', handler)
}
