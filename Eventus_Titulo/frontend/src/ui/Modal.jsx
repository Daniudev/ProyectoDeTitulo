import { useCallback, useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import Button from './Button'

const FOCUSABLES = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

/**
 * Modal accesible.
 *
 * Resuelve de una vez lo que hoy está repetido —y a medias— en los nueve
 * modales de la app: cierre con Escape, foco atrapado dentro del diálogo,
 * foco devuelto al elemento que lo abrió, bloqueo del scroll de fondo y
 * roles ARIA.
 *
 * Se renderiza en un portal sobre <body> para que ningún `overflow: hidden`
 * ni `transform` de un ancestro lo recorte.
 */
const Modal = ({
  children,
  title,
  subtitle,
  onClose,
  size,
  footer,
  cerrarConBackdrop = true,
  className = '',
  ...props
}) => {
  const dialogoRef = useRef(null)
  const disparadorRef = useRef(null)
  const tituloId = useId()

  // Guardar quién abrió el modal para devolverle el foco al cerrar.
  useEffect(() => {
    disparadorRef.current = document.activeElement
    return () => disparadorRef.current?.focus?.()
  }, [])

  // Bloquear el scroll del fondo compensando el ancho de la barra, para que
  // el contenido no se desplace de golpe al abrir.
  useEffect(() => {
    const { body, documentElement } = document
    const previo = body.style.overflow
    const previoPad = body.style.paddingRight
    const ancho = window.innerWidth - documentElement.clientWidth
    body.style.overflow = 'hidden'
    if (ancho > 0) body.style.paddingRight = `${ancho}px`
    return () => {
      body.style.overflow = previo
      body.style.paddingRight = previoPad
    }
  }, [])

  // Foco inicial: el primer elemento útil, o el diálogo si no hay ninguno.
  useEffect(() => {
    const nodo = dialogoRef.current
    if (!nodo) return
    const primero = nodo.querySelector(FOCUSABLES)
    ;(primero ?? nodo).focus()
  }, [])

  const alPulsarTecla = useCallback(
    (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose?.()
        return
      }
      if (e.key !== 'Tab') return

      // Atrapar el foco: sin esto, tabular saca al usuario del diálogo hacia
      // la página de fondo, que está inerte a la vista pero no al teclado.
      const nodos = dialogoRef.current?.querySelectorAll(FOCUSABLES)
      if (!nodos?.length) return
      const primero = nodos[0]
      const ultimo = nodos[nodos.length - 1]
      if (e.shiftKey && document.activeElement === primero) {
        e.preventDefault()
        ultimo.focus()
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault()
        primero.focus()
      }
    },
    [onClose],
  )

  return createPortal(
    <div
      className="ev-modal-backdrop"
      onMouseDown={(e) => {
        // Solo el backdrop mismo cierra: si el gesto empezó dentro del
        // diálogo (al seleccionar texto, por ejemplo) no debe cerrarse.
        if (cerrarConBackdrop && e.target === e.currentTarget) onClose?.()
      }}
    >
      <div
        ref={dialogoRef}
        className={['ev-modal', size ? `ev-modal--${size}` : '', className]
          .filter(Boolean)
          .join(' ')}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? tituloId : undefined}
        tabIndex={-1}
        onKeyDown={alPulsarTecla}
        {...props}
      >
        {title && (
          <header className="ev-modal__header">
            <div style={{ flex: 1, minWidth: 0 }}>
              <h2 className="ev-modal__title" id={tituloId}>
                {title}
              </h2>
              {subtitle && <p className="ev-modal__subtitle">{subtitle}</p>}
            </div>
            {onClose && (
              <Button
                variant="ghost"
                size="sm"
                icon="x-lg"
                onClick={onClose}
                aria-label="Cerrar"
              />
            )}
          </header>
        )}

        <div className="ev-modal__body">{children}</div>

        {footer && <footer className="ev-modal__footer">{footer}</footer>}
      </div>
    </div>,
    document.body,
  )
}

export default Modal
