import { useState, useEffect } from 'react'
import { useAuth } from '../context/AuthContext'
import { useMountTransition } from '../hooks/useMountTransition'
import { API_BASE } from '../config'
import { Logo } from '../marca'
import Button from '../ui/Button'
import Badge from '../ui/Badge'
import ConfirmModal from './ConfirmModal'

const SideMenu = ({ isOpen, onClose, onShowLogin, onShowRegister, onOpenSavedEvents, onOpenProfile, onOpenCreateEvent, onOpenMyEvents, onOpenReportIncident, onOpenAdminPanel }) => {
  const { user, logout, isAuthenticated, authenticatedFetch } = useAuth()
  const [savedEventsCount, setSavedEventsCount] = useState(0)
  const [confirmarSalida, setConfirmarSalida] = useState(false)
  const shouldRender = useMountTransition(isOpen, 200)

  // Cargar contador de eventos guardados al abrir el menú
  useEffect(() => {
    if (isAuthenticated && isOpen) {
      loadSavedEventsCount()
    }
  }, [isAuthenticated, isOpen])

  const loadSavedEventsCount = async () => {
    try {
      const response = await authenticatedFetch(`${API_BASE}/saved/my/count`)
      if (response.ok) {
        const data = await response.json()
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

  /*
   * Cerrar sesión pide confirmación.
   *
   * No es paranoia: el botón está en una lista de acciones donde todos los demás
   * son navegación, así que pulsarlo por error es fácil — y el coste es perder lo
   * que estuvieras haciendo y tener que volver a escribir la contraseña.
   *
   * Es la misma clase de acción que borrar un evento, y esa ya preguntaba.
   */
  const handleLogout = () => {
    setConfirmarSalida(true)
  }

  const salir = () => {
    setConfirmarSalida(false)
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
          // Escala de tokens, no números al azar: ver la nota de App.jsx.
          zIndex: 'var(--ev-z-drawer-backdrop)'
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
          zIndex: 'var(--ev-z-drawer)',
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
              <Button variant="ghost" icon="person" onClick={() => { onClose(); onOpenProfile?.() }}>
                Mi perfil
              </Button>
              
              <Button
                variant="ghost"
                icon="bookmark"
                onClick={() => { onClose(); onOpenSavedEvents?.() }}
              >
                Eventos guardados
                <Badge className="ms-auto">{savedEventsCount}</Badge>
              </Button>
              
              {user?.is_organizer && (
                <>
                  {/* La única `accent` del menú: publicar es LA acción de un
                      organizador, y el resto son navegación. */}
                  <Button variant="accent" icon="plus-circle" onClick={() => { onClose(); onOpenCreateEvent?.() }}>
                    Crear evento
                  </Button>
                  <Button variant="ghost" icon="calendar-check" onClick={() => { onClose(); onOpenMyEvents?.() }}>
                    Mis eventos
                  </Button>
                </>
              )}
              
              {!user?.is_organizer && (
                <Button variant="outline" icon="star" onClick={() => { onClose(); onOpenProfile?.() }}>
                  ¿Necesitas organizar un evento?
                </Button>
              )}

              <Button variant="ghost" icon="flag" onClick={() => { onClose(); onOpenReportIncident?.() }}>
                Reportar un incidente
              </Button>

              {user?.is_admin && (
                <Button variant="ghost" icon="shield-check" onClick={() => { onClose(); onOpenAdminPanel?.() }}>
                  Panel de administración
                </Button>
              )}

              <hr />
              
              <Button variant="danger" icon="box-arrow-right" onClick={handleLogout}>
                Cerrar sesión
              </Button>
            </div>
          </div>
        ) : (
          // Usuario no autenticado
          <div>
            <div className="text-center mb-4">
              <i className="bi bi-person-circle fs-1 text-muted"></i>
              <Logo variante="horizontal" size={22} className="mt-2" />
              <p className="text-muted small">
                Inicia sesión para guardar eventos, dar likes y comentar
              </p>
            </div>
            
            <div className="d-grid gap-2">
              {/* Registrarse es `accent` y entrar es `outline`: para quien llega
                  sin cuenta, la acción principal es crearla. */}
              <Button variant="accent" icon="person-plus" onClick={() => { onClose(); onShowRegister() }}>
                Registrarse
              </Button>
              <Button variant="outline" icon="box-arrow-in-right" onClick={() => { onClose(); onShowLogin() }}>
                Iniciar sesión
              </Button>
            </div>
          </div>
        )}
        </div>{/* fin scroll */}
        </div>

      {/* Hermano del panel, no hijo: dentro quedaría recortado por su scroll. */}
      {confirmarSalida && (
        <ConfirmModal
          message="¿Cerrar tu sesión? Tendrás que volver a iniciarla para guardar eventos o comentar."
          confirmText="Cerrar sesión"
          variant="danger"
          onConfirm={salir}
          onCancel={() => setConfirmarSalida(false)}
        />
      )}
    </>
  )
}

export default SideMenu
