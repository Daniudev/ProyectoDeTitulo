/**
 * La guía de una pantalla, plegada.
 *
 * Las pantallas de quien organiza explicaban todo a la vista: por qué existe cada
 * cosa, qué no cambia, cómo se calcula. Servía de guía y era demasiado. Daniel lo
 * pidió así el 9 de noviembre de 2026: que en cada pantalla se sepa qué se hace,
 * con texto simple, y que se vea amable.
 *
 * Así que lo de arriba dice **qué es** en una línea, y el **cómo funciona** queda
 * aquí, cerrado: quien ya sabe no lo lee, y quien duda lo abre. Es un `<details>`
 * nativo a propósito: se abre con el teclado y el lector de pantalla lo anuncia
 * como desplegable sin que haya que programarlo.
 */
const ComoFunciona = ({ titulo = '¿Cómo funciona?', icono = 'question-circle', children, className = '' }) => (
  <details className={`ev-ayuda${className ? ` ${className}` : ''}`}>
    <summary className="ev-ayuda__titulo">
      <i className={`bi bi-${icono}`} aria-hidden="true" />
      <span>{titulo}</span>
      <i className="bi bi-chevron-down ev-ayuda__flecha" aria-hidden="true" />
    </summary>
    <div className="ev-ayuda__cuerpo">{children}</div>
  </details>
)

export default ComoFunciona
