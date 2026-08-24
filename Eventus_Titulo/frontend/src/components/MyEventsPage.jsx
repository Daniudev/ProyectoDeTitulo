import { useState, useEffect } from 'react'
import { useAuth } from '../context/AuthContext'
import EditEventModal from './EditEventModal'
import { API_BASE } from '../config'
import ConfirmModal from './ConfirmModal'
import { useMountTransition } from '../hooks/useMountTransition'
import { Cargando } from '../marca'
import Button from '../ui/Button'
import Badge from '../ui/Badge'
import Modal from '../ui/Modal'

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
    <>
    <Modal
      title="Mis eventos"
      subtitle={`${events.length} ${events.length === 1 ? 'evento' : 'eventos'}`}
      size="xl"
      onClose={onClose}
      className={isOpen ? 'overlay-anim-enter' : 'overlay-anim-exit'}
      footer={
        <Button variant="ghost" onClick={onClose}>
          Cerrar
        </Button>
      }
    >
      <div>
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
                            <Badge className="align-self-center">Pasado</Badge>
                          )}
                          <Button size="sm" variant="outline" icon="pencil" className="flex-fill" onClick={() => setEditingEvent(event)}>
                            Editar
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            icon="trash"
                            className="flex-fill"
                            loading={deletingId === event.id}
                            onClick={() => handleDelete(event.id)}
                          >
                            Eliminar
                          </Button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
    </Modal>

    {/* Fuera del Modal: un modal dentro de otro pelea por el foco. */}
    {confirmDelete && (
      <ConfirmModal
        /*
         * Decía «Esta acción no se puede deshacer», y desde el borrado suave del
         * 23 de agosto de 2026 eso es impreciso: el evento **sigue en la base**
         * con su fecha de baja, y sus me gusta, guardados y RSVP no se pierden.
         * Lo que no hay es forma de recuperarlo desde la aplicación.
         *
         * El texto dice las dos cosas que le importan a quien pulsa: que
         * desaparece para todo el mundo, y que desde aquí no vuelve.
         */
        message="El evento dejará de aparecer para todo el mundo, y no podrás recuperarlo desde aquí."
        confirmText="Eliminar"
        variant="danger"
        onConfirm={confirmDelete.onConfirm}
        onCancel={() => setConfirmDelete(null)}
      />
    )}
    </>
  )
}

export default MyEventsPage
