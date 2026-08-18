import { useState, useEffect } from 'react'
import { useAuth } from '../context/AuthContext'
import { API_BASE } from '../config'
import ToastNotification from './ToastNotification'
import ConfirmModal from './ConfirmModal'
import { useMountTransition } from '../hooks/useMountTransition'

const SavedEvents = ({ isOpen, onClose }) => {
  const { authenticatedFetch, isAuthenticated, user } = useAuth()
  const [savedEvents, setSavedEvents] = useState([])
  const [categories, setCategories] = useState([])
  const [loading, setLoading] = useState(false)
  const [selectedCategory, setSelectedCategory] = useState('all')
  const [toast, setToast] = useState(null)
  const [confirmUnsave, setConfirmUnsave] = useState(null)
  const shouldRender = useMountTransition(isOpen, 200)

  useEffect(() => {
    if (isAuthenticated && isOpen) {
      loadSavedEvents()
    }
  }, [isAuthenticated, isOpen])

  const loadSavedEvents = async () => {
    try {
      setLoading(true)
      console.log('🔍 Intentando cargar eventos guardados...')
      console.log('🔑 Usuario autenticado:', isAuthenticated)
      console.log('👤 Usuario actual:', user)
      
      const response = await authenticatedFetch(`${API_BASE}/saved/my/events`)
      console.log('📡 Respuesta del servidor:', response.status, response.statusText)
      
      if (response.ok) {
        const data = await response.json()
        console.log('✅ Datos recibidos completos:', JSON.stringify(data, null, 2))
        console.log('📋 Estructura primer elemento:', data[0])
        if (data && data.length > 0) {
          console.log('🎯 Evento anidado:', data[0].event)
        }
        setSavedEvents(data)
        
        // Extraer categorías únicas - Los eventos están en item.event
        if (data && Array.isArray(data)) {
          const uniqueCategories = [...new Set(data.map(item => item.event?.category?.name).filter(Boolean))]
          console.log('🏷️ Categorías extraídas:', uniqueCategories)
          setCategories(uniqueCategories)
        }
      } else {
        console.error('❌ Error en la respuesta:', response.status, response.statusText)
        const errorText = await response.text()
        console.error('❌ Texto del error:', errorText)
      }
    } catch (error) {
      console.error('❌ Error cargando eventos guardados:', error)
    } finally {
      setLoading(false)
    }
  }

  const handleUnsaveEvent = (eventId) => {
    setConfirmUnsave({
      onConfirm: async () => {
        setConfirmUnsave(null)
        try {
          const response = await authenticatedFetch(`${API_BASE}/saved/toggle`, {
            method: 'POST',
            body: JSON.stringify({ event_id: eventId })
          })
          if (response.ok) {
            const data = await response.json()
            if (!data.user_saved) {
              setSavedEvents(prev => prev.filter(item => item.event.id !== eventId))
            }
          }
        } catch {
          setToast({ message: 'Error al quitar evento. Inténtalo de nuevo.', type: 'danger' })
        }
      }
    })
  }

  const formatDate = (dateString) => {
    const date = new Date(dateString)
    return date.toLocaleDateString('es-ES', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    })
  }

  const formatTime = (dateString) => {
    return new Date(dateString).toLocaleTimeString('es-ES', {
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  const filteredEvents = selectedCategory === 'all' 
    ? savedEvents 
    : savedEvents.filter(item => item.event?.category?.name === selectedCategory)

  // Debug para ver qué categorías tenemos  
  console.log('📊 Debug SavedEvents COMPLETO:', { 
    savedEvents: savedEvents.length,
    categories: categories,
    filteredEvents: filteredEvents.length,
    selectedCategory: selectedCategory
  })

  if (!shouldRender) return null

  if (!isAuthenticated) {
    return (
      <div
        className={`modal fade show d-block ${isOpen ? 'overlay-anim-enter' : 'overlay-anim-exit'}`}
        tabIndex="-1"
        style={{ backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 2000 }}
      >
        <div className="modal-dialog modal-dialog-centered">
          <div className="modal-content">
            <div className="modal-header">
              <h5 className="modal-title">Eventos Guardados</h5>
              <button type="button" className="btn-close" onClick={onClose}></button>
            </div>
            <div className="modal-body text-center">
              <i className="fas fa-lock fa-3x text-muted mb-3"></i>
              <h6>Inicia sesión para ver tus eventos guardados</h6>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div
      className={`modal fade show d-block ${isOpen ? 'overlay-anim-enter' : 'overlay-anim-exit'}`}
      tabIndex="-1"
      style={{ backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 2000 }}
    >
      <div className="modal-dialog modal-xl modal-dialog-centered modal-dialog-scrollable">
        <div className="modal-content">
          <div className="modal-header">
            <h5 className="modal-title">
              <i className="fas fa-bookmark me-2"></i>
              Mis Eventos Guardados ({filteredEvents.length})
            </h5>
            <button type="button" className="btn-close" onClick={onClose}></button>
          </div>
          
          <div className="modal-body">
            {/* Filtros por categoría */}
            {savedEvents.length > 0 && (
              <div className="mb-4">
                <h6>Filtrar por categoría:</h6>
                <div className="d-flex flex-wrap gap-2">
                  <button
                    className={`btn btn-sm ${selectedCategory === 'all' ? 'btn-primary' : 'btn-outline-primary'}`}
                    onClick={() => setSelectedCategory('all')}
                  >
                    Todas ({savedEvents.length})
                  </button>
                  {categories.length > 0 && categories.map(category => (
                    <button
                      key={category}
                      className={`btn btn-sm ${selectedCategory === category ? 'btn-primary' : 'btn-outline-primary'}`}
                      onClick={() => setSelectedCategory(category)}
                    >
                      {category} ({savedEvents.filter(item => item.event?.category?.name === category).length})
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Lista de eventos guardados */}
            {loading ? (
              <div className="text-center py-5">
                <div className="spinner-border" role="status">
                  <span className="visually-hidden">Cargando...</span>
                </div>
                <p className="mt-2">Cargando tus eventos guardados...</p>
              </div>
            ) : filteredEvents.length > 0 ? (
              <div className="row">
                {filteredEvents.map(savedEvent => (
                  <div key={savedEvent.id} className="col-md-6 col-lg-4 mb-4">
                    <div className="card h-100">
                      <img
                        src={savedEvent.event.image_url || '/assets/img/default-event.jpg'}
                        className="card-img-top"
                        alt={savedEvent.event.name}
                        style={{height: '200px', objectFit: 'cover'}}
                        onError={(e) => { e.target.onerror = null; e.target.src = '/placeholder-event.svg' }}
                      />
                      <div className="card-body d-flex flex-column">
                        <h6 className="card-title">{savedEvent.event.name}</h6>
                        <p className="card-text text-muted small flex-grow-1">
                          {savedEvent.event.description.length > 100 
                            ? savedEvent.event.description.substring(0, 100) + '...'
                            : savedEvent.event.description
                          }
                        </p>
                        
                        <div className="mb-2">
                          <small className="text-muted">
                            <i className="fas fa-calendar me-1"></i>
                            {formatDate(savedEvent.event.date)}
                          </small><br/>
                          <small className="text-muted">
                            <i className="fas fa-clock me-1"></i>
                            {formatTime(savedEvent.event.date)}
                          </small><br/>
                          <small className="text-muted">
                            <i className="fas fa-map-marker-alt me-1"></i>
                            {savedEvent.event.location}
                          </small>
                        </div>

                        <div className="d-flex justify-content-between align-items-center mt-auto">
                          <span className="badge bg-secondary">{savedEvent.event.category?.name}</span>
                          <div>
                            <small className="text-muted me-2">
                              Guardado: {new Date(savedEvent.saved_at).toLocaleDateString('es-ES')}
                            </small>
                            <button
                              className="btn btn-sm btn-outline-danger"
                              onClick={() => handleUnsaveEvent(savedEvent.event.id)}
                              title="Quitar de guardados"
                            >
                              <i className="fas fa-trash-alt"></i>
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-5">
                <i className="fas fa-bookmark-o fa-3x text-muted mb-3"></i>
                <h6>No tienes eventos guardados</h6>
                <p className="text-muted">
                  {selectedCategory === 'all' 
                    ? 'Explora eventos y guarda los que te interesen usando el botón de bookmark.'
                    : `No tienes eventos guardados en la categoría "${selectedCategory}".`
                  }
                </p>
                {selectedCategory !== 'all' && (
                  <button 
                    className="btn btn-outline-primary"
                    onClick={() => setSelectedCategory('all')}
                  >
                    Ver todos los eventos guardados
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {toast && <ToastNotification message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      {confirmUnsave && (
        <ConfirmModal
          message="¿Quitar este evento de guardados?"
          confirmText="Quitar"
          variant="danger"
          onConfirm={confirmUnsave.onConfirm}
          onCancel={() => setConfirmUnsave(null)}
        />
      )}
    </div>
  )
}

export default SavedEvents
