import { useState, useEffect } from 'react'
import { useAuth } from '../context/AuthContext'
import ReportIncidentModal from './ReportIncidentModal'
import ToastNotification from './ToastNotification'
import ConfirmModal from './ConfirmModal'
import { useMountTransition } from '../hooks/useMountTransition'
import { API_BASE } from '../config'

const EventCard = ({ isOpen, event, onClose }) => {
  const { authenticatedFetch, isAuthenticated, user } = useAuth()
  const [eventDetail, setEventDetail] = useState(event)
  const [imgSrc, setImgSrc] = useState(event?.image_url || '/placeholder-event.svg')
  const [likes, setLikes] = useState(0)
  const [isLiked, setIsLiked] = useState(false)
  const [isSaved, setIsSaved] = useState(false)
  const [comments, setComments] = useState([])
  const [newComment, setNewComment] = useState('')
  const [loadingComments, setLoadingComments] = useState(false)
  const [submittingComment, setSubmittingComment] = useState(false)
  const [showReport, setShowReport] = useState(false)
  const [toast, setToast] = useState(null)
  const [confirmDelete, setConfirmDelete] = useState(null)
  const shouldRender = useMountTransition(isOpen, 200)

  const showToast = (message, type = 'danger') => setToast({ message, type })
  const hideToast = () => setToast(null)

  // Sincroniza el detalle mostrado con el evento seleccionado: como el
  // componente ahora permanece montado entre aperturas, el estado inicial
  // (fijado la primera vez con useState) no se actualiza solo cuando cambia
  // el evento seleccionado.
  useEffect(() => {
    if (event) {
      setEventDetail(event)
      setImgSrc(event.image_url || '/placeholder-event.svg')
    }
  }, [event])

  useEffect(() => {
    if (event?.id) {
      loadEventDetail()
      loadComments()
      loadEventStats()
    }
  }, [event?.id])

  const loadEventDetail = async () => {
    try {
      const response = await fetch(`${API_BASE}/events/${event.id}`)
      if (response.ok) {
        const data = await response.json()
        setEventDetail(data)
        if (data.image_url) setImgSrc(data.image_url)
      }
    } catch (error) {
      console.error('Error cargando detalle del evento:', error)
    }
  }

  const loadEventStats = async () => {
    try {
      if (isAuthenticated) {
        const [likesRes, savedRes] = await Promise.all([
          authenticatedFetch(`${API_BASE}/likes/check/${event.id}`),
          authenticatedFetch(`${API_BASE}/saved/check/${event.id}`)
        ])
        if (likesRes.ok) {
          const d = await likesRes.json()
          setIsLiked(d.user_liked)
          setLikes(d.total_likes)
        }
        if (savedRes.ok) {
          const d = await savedRes.json()
          setIsSaved(d.user_saved)
        }
      }
    } catch (error) {
      console.error('Error cargando estadísticas del evento:', error)
    }
  }

  const loadComments = async () => {
    try {
      setLoadingComments(true)
      const response = await fetch(`${API_BASE}/comments/event/${event.id}`)
      if (response.ok) {
        const data = await response.json()
        setComments(data)
      }
    } catch (error) {
      console.error('Error cargando comentarios:', error)
    } finally {
      setLoadingComments(false)
    }
  }

  const handleSubmitComment = async (e) => {
    e.preventDefault()
    if (!newComment.trim() || !isAuthenticated) return

    try {
      setSubmittingComment(true)
      const response = await authenticatedFetch(`${API_BASE}/comments/`, {
        method: 'POST',
        body: JSON.stringify({ event_id: event.id, content: newComment.trim() })
      })
      if (response.ok) {
        const data = await response.json()
        setComments(prev => [data, ...prev])
        setNewComment('')
      }
    } catch {
      showToast('Error al enviar comentario. Inténtalo de nuevo.')
    } finally {
      setSubmittingComment(false)
    }
  }

  const handleDeleteComment = (commentId) => {
    setConfirmDelete({
      message: '¿Estás seguro de que quieres eliminar este comentario?',
      onConfirm: async () => {
        setConfirmDelete(null)
        try {
          const response = await authenticatedFetch(`${API_BASE}/comments/${commentId}`, {
            method: 'DELETE'
          })
          if (response.ok) {
            setComments(prev => prev.filter(c => c.id !== commentId))
            showToast('Comentario eliminado.', 'success')
          }
        } catch {
          showToast('Error al eliminar comentario.')
        }
      }
    })
  }

  const handleLike = async () => {
    if (!isAuthenticated) {
      showToast('Debes iniciar sesión para dar like.', 'warning')
      return
    }
    try {
      const response = await authenticatedFetch(`${API_BASE}/likes/toggle`, {
        method: 'POST',
        body: JSON.stringify({ event_id: event.id })
      })
      if (response.ok) {
        const data = await response.json()
        setIsLiked(data.action === 'liked')
        setLikes(data.total_likes)
      }
    } catch (error) {
      console.error('Error con like:', error)
    }
  }

  const handleSave = async () => {
    if (!isAuthenticated) {
      showToast('Debes iniciar sesión para guardar eventos.', 'warning')
      return
    }
    try {
      const response = await authenticatedFetch(`${API_BASE}/saved/toggle`, {
        method: 'POST',
        body: JSON.stringify({ event_id: event.id })
      })
      if (response.ok) {
        const data = await response.json()
        setIsSaved(data.user_saved)
      }
    } catch (error) {
      console.error('Error guardando evento:', error)
    }
  }

  const formatDate = (dateString) => {
    return new Date(dateString).toLocaleDateString('es-ES', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
    })
  }

  const formatTime = (dateString) => {
    return new Date(dateString).toLocaleTimeString('es-ES', {
      hour: '2-digit', minute: '2-digit'
    })
  }

  if (!shouldRender || !event || !eventDetail) return null

  const organizerName = eventDetail.organizer
    ? `${eventDetail.organizer.first_name} ${eventDetail.organizer.last_name}`
    : 'Organizador'

  return (
    <div
      className={`modal fade show d-block ${isOpen ? 'overlay-anim-enter' : 'overlay-anim-exit'}`}
      tabIndex="-1"
      style={{ backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 2000 }}
    >
      <div className="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
        <div className="modal-content">
          <div className="modal-header">
            <h5 className="modal-title">{eventDetail.name}</h5>
            <button type="button" className="btn-close" onClick={onClose}></button>
          </div>

          <div className="modal-body">
            <div className="row">
              <div className="col-md-6">
                <img
                  src={imgSrc}
                  alt={eventDetail.name}
                  className="img-fluid rounded mb-3"
                  style={{width: '100%', height: '250px', objectFit: 'cover', backgroundColor: '#e9ecef'}}
                  onError={(e) => { e.target.onerror = null; e.target.src = '/placeholder-event.svg' }}
                />

                <div className="d-flex gap-2 mb-3">
                  <button
                    className={`btn ${isLiked ? 'btn-danger' : 'btn-outline-danger'} flex-fill`}
                    onClick={handleLike}
                  >
                    <i className="fas fa-heart me-1"></i>
                    {likes} Me gusta
                  </button>
                  <button
                    className={`btn ${isSaved ? 'btn-warning' : 'btn-outline-warning'} flex-fill`}
                    onClick={handleSave}
                  >
                    <i className="fas fa-bookmark me-1"></i>
                    {isSaved ? 'Guardado' : 'Guardar'}
                  </button>
                </div>

                {isAuthenticated && (
                  <button
                    className="btn btn-outline-secondary btn-sm w-100"
                    onClick={() => setShowReport(true)}
                  >
                    <i className="bi bi-flag me-1"></i>Reportar este evento
                  </button>
                )}
              </div>

              <div className="col-md-6">
                <div className="mb-3">
                  <h6 className="text-primary">
                    <i className="fas fa-info-circle me-2"></i>
                    Información del Evento
                  </h6>
                  <p className="mb-0">{eventDetail.description}</p>
                </div>

                <div className="mb-3">
                  <h6 className="text-primary">
                    <i className="fas fa-calendar me-2"></i>
                    Fecha y Hora
                  </h6>
                  <p className="mb-1"><strong>Fecha:</strong> {formatDate(eventDetail.date)}</p>
                  <p className="mb-0"><strong>Hora:</strong> {formatTime(eventDetail.date)}</p>
                </div>

                <div className="mb-3">
                  <h6 className="text-primary">
                    <i className="fas fa-map-marker-alt me-2"></i>
                    Ubicación
                  </h6>
                  <p className="mb-0">{eventDetail.location}</p>
                </div>

                <div className="mb-3">
                  <h6 className="text-primary">
                    <i className="fas fa-tag me-2"></i>
                    Categoría
                  </h6>
                  <span className="badge bg-secondary">
                    {eventDetail.category?.name || 'Sin categoría'}
                  </span>
                </div>

                <div className="mb-3">
                  <h6 className="text-primary">
                    <i className="fas fa-user me-2"></i>
                    Organizador
                  </h6>
                  <p className="mb-0">{organizerName}</p>
                </div>

                {eventDetail.max_attendees && (
                  <div className="mb-3">
                    <h6 className="text-primary">
                      <i className="fas fa-users me-2"></i>
                      Capacidad
                    </h6>
                    <p className="mb-0">{eventDetail.max_attendees} personas</p>
                  </div>
                )}
              </div>
            </div>

            {/* Comentarios */}
            <div className="mt-4">
              <h5 className="mb-3">
                <i className="fas fa-comments me-2"></i>
                Comentarios ({comments.length})
              </h5>

              {isAuthenticated ? (
                <form onSubmit={handleSubmitComment} className="mb-4">
                  <div className="input-group">
                    <input
                      type="text"
                      className="form-control"
                      placeholder="Escribe un comentario..."
                      value={newComment}
                      onChange={(e) => setNewComment(e.target.value)}
                      disabled={submittingComment}
                    />
                    <button
                      className="btn btn-primary"
                      type="submit"
                      disabled={!newComment.trim() || submittingComment}
                    >
                      {submittingComment ? (
                        <div className="spinner-border spinner-border-sm" role="status">
                          <span className="visually-hidden">Enviando...</span>
                        </div>
                      ) : (
                        <i className="fas fa-paper-plane"></i>
                      )}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="alert alert-info">
                  <i className="fas fa-info-circle me-2"></i>
                  Inicia sesión para comentar
                </div>
              )}

              {loadingComments ? (
                <div className="text-center py-3">
                  <div className="spinner-border" role="status">
                    <span className="visually-hidden">Cargando comentarios...</span>
                  </div>
                </div>
              ) : comments.length > 0 ? (
                <div className="comments-list">
                  {comments.map(comment => (
                    <div key={comment.id} className="card mb-2">
                      <div className="card-body py-2">
                        <div className="d-flex justify-content-between align-items-start">
                          <div className="flex-grow-1">
                            <div className="d-flex align-items-center mb-1">
                              <strong className="text-primary me-2">
                                <i className="fas fa-user-circle me-1"></i>
                                {comment.user?.full_name || comment.user?.username || 'Usuario'}
                              </strong>
                              <small className="text-muted">
                                {new Date(comment.created_at).toLocaleString('es-ES')}
                              </small>
                            </div>
                            <p className="mb-0">{comment.content}</p>
                          </div>
                          {isAuthenticated && user && user.id === comment.user_id && (
                            <button
                              className="btn btn-sm btn-outline-danger ms-2"
                              onClick={() => handleDeleteComment(comment.id)}
                              title="Eliminar comentario"
                            >
                              <i className="fas fa-trash-alt"></i>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-3 text-muted">
                  <i className="fas fa-comment-slash me-2"></i>
                  No hay comentarios aún. ¡Sé el primero en comentar!
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {toast && <ToastNotification message={toast.message} type={toast.type} onClose={hideToast} />}

      {confirmDelete && (
        <ConfirmModal
          message={confirmDelete.message}
          confirmText="Eliminar"
          variant="danger"
          onConfirm={confirmDelete.onConfirm}
          onCancel={() => setConfirmDelete(null)}
        />
      )}

      <ReportIncidentModal
        isOpen={showReport}
        onClose={() => setShowReport(false)}
        eventName={eventDetail.name}
      />
    </div>
  )
}

export default EventCard
