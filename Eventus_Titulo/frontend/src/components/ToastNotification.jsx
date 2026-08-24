import { useEffect } from 'react'

const ICONS = {
  danger:  'bi-exclamation-circle-fill',
  success: 'bi-check-circle-fill',
  warning: 'bi-exclamation-triangle-fill',
  info:    'bi-info-circle-fill',
}

const ToastNotification = ({ message, type = 'danger', onClose }) => {
  useEffect(() => {
    const timer = setTimeout(onClose, 3500)
    return () => clearTimeout(timer)
  }, [onClose])

  return (
    <div style={{ position: 'fixed', top: 24, right: 24, zIndex: 'var(--ev-z-toast)', minWidth: 280, maxWidth: 380 }}>
      <div className={`toast show align-items-center text-white bg-${type} border-0 shadow`} role="alert">
        <div className="d-flex">
          <div className="toast-body d-flex align-items-center gap-2">
            <i className={`bi ${ICONS[type] || ICONS.danger}`}></i>
            {message}
          </div>
          <button type="button" className="btn-close btn-close-white me-2 m-auto" onClick={onClose}></button>
        </div>
      </div>
    </div>
  )
}

export default ToastNotification
