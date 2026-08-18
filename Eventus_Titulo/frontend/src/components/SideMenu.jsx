import { useState, useEffect } from 'react'
import { useAuth } from '../context/AuthContext'
import { useMountTransition } from '../hooks/useMountTransition'
import { API_BASE } from '../config'

const SideMenu = ({ isOpen, onClose, onShowLogin, onShowRegister, onOpenSavedEvents, onOpenProfile, onOpenCreateEvent, onOpenMyEvents, onOpenReportIncident, onOpenAdminPanel }) => {
  const { user, logout, isAuthenticated, authenticatedFetch } = useAuth()
  const [savedEventsCount, setSavedEventsCount] = useState(0)
  const shouldRender = useMountTransition(isOpen, 200)

  // Cargar contador de eventos guardados al abrir el menú
  useEffect(() => {
    if (isAuthenticated && isOpen) {
      loadSavedEventsCount()
    }
  }, [isAuthenticated, isOpen])

  const loadSavedEventsCount = async () => {
    try {
      console.log('🔍 Cargando contador de eventos guardados...')
      const response = await authenticatedFetch(`${API_BASE}/saved/my/count`)
      console.log('📡 Respuesta contador:', response.status, response.statusText)
      if (response.ok) {
        const data = await response.json()
        console.log('✅ Contador recibido:', data)
        setSavedEventsCount(data.total_saved)
      } else {
        console.error('❌ Error en contador:', response.status)
        // Si falla, mantener en 0
        setSavedEventsCount(0)
      }
    } catch (error) {
      console.error('❌ Error cargando contador de eventos guardados:', error)
      setSavedEventsCount(0)
    }
  }

  const handleLogout = () => {
    logout()
    onClose()
  }

  if (!shouldRender) return null

  return (
    <>
      {/* Overlay/Backdrop */}
      <div
        className={`position-fixed w-100 h-100 ${isOpen ? 'side-menu-backdrop-enter' : 'side-menu-backdrop-exit'}`}
        style={{
          top: 0,
          left: 0,
          backgroundColor: 'rgba(0,0,0,0.5)',
          zIndex: 1999
        }}
        onClick={onClose}
      ></div>

      {/* Menú lateral */}
      <div
        className={`position-fixed bg-body d-flex flex-column ${isOpen ? 'side-menu-panel-enter' : 'side-menu-panel-exit'}`}
        style={{
          top: 0,
          right: 0,
          height: '100vh',
          width: '300px',
          zIndex: 2000,
          boxShadow: '-2px 0 10px rgba(0,0,0,0.2)',
        }}
      >
        {/* Cabecera fija con botón cerrar */}
        <div className="flex-shrink-0 px-3 pt-3 pb-2 border-bottom d-flex justify-content-end">
          <button className="btn-close" onClick={onClose}></button>
        </div>

        {/* Contenido con scroll */}
        <div style={{ overflowY: 'auto', flex: 1, padding: '16px' }}>

        {isAuthenticated ? (
          // Usuario autenticado
          <div>
            <div className="user-info mb-4 p-3 bg-body-tertiary rounded">
              <i className="bi bi-person-circle fs-2 text-primary"></i>
              <div className="ms-2">
                <h6 className="mb-0">{user?.first_name} {user?.last_name}</h6>
                <small className="text-muted">@{user?.username}</small>
                {user?.is_organizer && (
                  <small className="d-block text-success">
                    <i className="bi bi-star-fill"></i> Organizador
                  </small>
                )}
              </div>
            </div>
            
            <div className="d-grid gap-2">
              <button
                className="btn btn-outline-primary"
                onClick={() => { onClose(); onOpenProfile?.() }}
              >
                <i className="bi bi-person"></i> Mi Perfil
              </button>
              
              <button 
                className="btn btn-outline-primary"
                onClick={() => {
                  onClose()
                  if (onOpenSavedEvents) {
                    onOpenSavedEvents()
                  }
                }}
              >
                <i className="bi bi-bookmark"></i> Eventos guardados
                <span className="badge bg-primary ms-2">{savedEventsCount}</span>
              </button>
              
              {user?.is_organizer && (
                <>
                  <button
                    className="btn btn-outline-success"
                    onClick={() => { onClose(); onOpenCreateEvent?.() }}
                  >
                    <i className="bi bi-plus-circle"></i> Crear evento
                  </button>
                  <button
                    className="btn btn-outline-info"
                    onClick={() => { onClose(); onOpenMyEvents?.() }}
                  >
                    <i className="bi bi-calendar-check"></i> Mis eventos
                  </button>
                </>
              )}
              
              {!user?.is_organizer && (
                <button
                  className="btn btn-outline-success"
                  onClick={() => { onClose(); onOpenProfile?.() }}
                >
                  <i className="bi bi-star"></i> ¿Necesitas organizar un evento?
                </button>
              )}

              <button
                className="btn btn-outline-secondary"
                onClick={() => { onClose(); onOpenReportIncident?.() }}
              >
                <i className="bi bi-flag"></i> Reportar un incidente
              </button>

              {user?.is_admin && (
                <button
                  className="btn btn-outline-dark"
                  onClick={() => { onClose(); onOpenAdminPanel?.() }}
                >
                  <i className="bi bi-shield-check"></i> Panel de Admin
                </button>
              )}

              <hr />
              
              <button 
                className="btn btn-outline-danger"
                onClick={handleLogout}
              >
                <i className="bi bi-box-arrow-right"></i> Cerrar Sesión
              </button>
            </div>
          </div>
        ) : (
          // Usuario no autenticado
          <div>
            <div className="text-center mb-4">
              <i className="bi bi-person-circle fs-1 text-muted"></i>
              <h6 className="mt-2">¡Bienvenido a Eventus!</h6>
              <p className="text-muted small">
                Inicia sesión para guardar eventos, dar likes y comentar
              </p>
            </div>
            
            <div className="d-grid gap-2">
              <button 
                className="btn btn-primary"
                onClick={() => {
                  onClose()
                  onShowRegister()
                }}
              >
                <i className="bi bi-person-plus"></i> Registrarse
              </button>
              <button 
                className="btn btn-outline-primary"
                onClick={() => {
                  onClose()
                  onShowLogin()
                }}
              >
                <i className="bi bi-box-arrow-in-right"></i> Iniciar Sesión
              </button>
            </div>
          </div>
        )}
        </div>{/* fin scroll */}
        </div>
    </>
  )
}

export default SideMenu
