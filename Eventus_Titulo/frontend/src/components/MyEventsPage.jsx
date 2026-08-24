import { useState, useEffect } from 'react'
import { useAuth } from '../context/AuthContext'
import EditEventModal from './EditEventModal'
import { API_BASE } from '../config'
import ConfirmModal from './ConfirmModal'
import { useMountTransition } from '../hooks/useMountTransition'
import { Cargando } from '../marca'

const MyEventsPage = ({ isOpen, onClose, categories, onEventsChanged }) => {
  const { authenticatedFetch } = useAuth()
  const [events, setEvents] = useState([])
  const [loading, setLoading] = useState(true)
  const [editingEvent, setEditingEvent] = useState(null)
  const [deletingId, setDeletingId] = useState(null)
  const [confirmDelete, setConfirmDelete] = useState(null)
  const shouldRender = useMountTransition(isOpen, 200)

  useEffect(() => {
    if (isOpen) {
      loadMyEvents()
      setEditingEvent(null)
      setConfirmDelete(null)
    }
  }, [isOpen])

  const loadMyEvents = async () => {
    try {
      setLoading(true)
      const response = await authenticatedFetch(`${API_BASE}/events/my/events`)
      if (response.ok) {
        const data = await response.json()
        setEvents(data)
      }
    } catch (error) {
      console.error('Error cargando eventos:', error)
    } finally {
      setLoading(false)
    }
  }

  const handleDelete = (eventId) => {
    setConfirmDelete({
      onConfirm: async () => {
        setConfirmDelete(null)
        setDeletingId(eventId)
        try {
          const response = await authenticatedFetch(`${API_BASE}/events/${eventId}`, {
            method: 'DELETE'
          })
          if (response.ok) {
            setEvents(prev => prev.filter(e => e.id !== eventId))
            onEventsChanged?.()
          }
        } catch (error) {
          console.error('Error eliminando evento:', error)
        } finally {
          setDeletingId(null)
        }
      }
    })
  }

  const handleEditSuccess = () => {
    setEditingEvent(null)
    loadMyEvents()
    onEventsChanged?.()
  }

  const formatDate = (dateString) => {
    const d = new Date(dateString)
    return d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })
      + ' · ' + d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
  }

  if (!shouldRender) return null

  if (editingEvent) {
    return (
      <EditEventModal
        event={editingEvent}
        categories={categories}
        onClose={() => setEditingEvent(null)}
        onEventUpdated={handleEditSuccess}
      />
    )
  }

  return (
    <div
      className={`modal d-block ${isOpen ? 'overlay-anim-enter' : 'overlay-anim-exit'}`}
      style={{ backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 2000 }}
    >
      <div className="modal-dialog modal-xl modal-dialog-centered modal-dialog-scrollable">
        <div className="modal-content">

          <div className="modal-header">
            <h5 className="modal-title">
              <i className="bi bi-calendar-check me-2"></i>
              Mis Eventos ({events.length})
            </h5>
            <button type="button" className="btn-close" onClick={onClose}></button>
          </div>

          <div className="modal-body">
            {loading ? (
              <div className="text-center py-5">
                <Cargando size={40} etiqueta="Cargando tus eventos" />
                <p className="mt-2 text-muted">Cargando tus eventos...</p>
              </div>
            ) : events.length === 0 ? (
              <div className="text-center py-5">
                <i className="bi bi-calendar-x text-muted" style={{ fontSize: 48 }}></i>
                <h6 className="mt-3">Aún no has creado ningún evento</h6>
                <p className="text-muted">Usa "Crear evento" para publicar tu primer evento.</p>
              </div>
            ) : (
              <div className="row g-3">
                {events.map(event => (
                  <div key={event.id} className="col-md-6 col-lg-4">
                    <div className="card h-100">
                      <img
                        src={event.image_url || '/placeholder-event.svg'}
                        className="card-img-top"
                        alt={event.name}
                        style={{ height: 160, objectFit: 'cover' }}
                        onError={(e) => { e.target.onerror = null; e.target.src = '/placeholder-event.svg' }}
                      />
                      <div className="card-body d-flex flex-column">
                        <h6 className="card-title">{event.name}</h6>
                        <p className="card-text text-muted small flex-grow-1">
                          {event.description.length > 80
                            ? event.description.slice(0, 80) + '...'
                            : event.description}
                        </p>
                        <div className="mb-2">
                          <small className="text-muted d-block">
                            <i className="bi bi-calendar me-1"></i>{formatDate(event.date)}
                          </small>
                          <small className="text-muted d-block">
                            <i className="bi bi-geo-alt me-1"></i>{event.location}
                          </small>
                        </div>
                        <div className="d-flex gap-2 mt-auto">
                          {event.is_past && (
                            <span className="badge bg-secondary align-self-center">Pasado</span>
                          )}
                          <button
                            className="btn btn-sm btn-outline-primary flex-fill"
                            onClick={() => setEditingEvent(event)}
                          >
                            <i className="bi bi-pencil me-1"></i>Editar
                          </button>
                          <button
                            className="btn btn-sm btn-outline-danger flex-fill"
                            onClick={() => handleDelete(event.id)}
                            disabled={deletingId === event.id}
                          >
                            {deletingId === event.id
                              ? <Cargando size="1.15em" />
                              : <><i className="bi bi-trash me-1"></i>Eliminar</>
                            }
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cerrar
            </button>
          </div>

        </div>
      </div>

      {confirmDelete && (
        <ConfirmModal
          message="¿Eliminar este evento? Esta acción no se puede deshacer."
          confirmText="Eliminar"
          variant="danger"
          onConfirm={confirmDelete.onConfirm}
          onCancel={() => setConfirmDelete(null)}
        />
      )}
    </div>
  )
}

export default MyEventsPage
