import { useState, useEffect, useMemo } from 'react'
import { useAuth } from '../context/AuthContext'
import ReportIncidentModal from './ReportIncidentModal'
import ToastNotification from './ToastNotification'
import ConfirmModal from './ConfirmModal'
import { useMountTransition } from '../hooks/useMountTransition'
import { API_BASE } from '../config'
import { Cargando } from '../marca'
import Button from '../ui/Button'
import Card, { CardBody } from '../ui/Card'
import Modal from '../ui/Modal'
import { Comentarios, haceCuanto } from '../eventos'
import { comentariosParaElPrototipo } from '../mapa/adaptador'

const EventCard = ({
  isOpen,
  event,
  onClose,
  /*
   * Abrir el inicio de sesión desde dentro de la ficha.
   *
   * Hace falta porque `Comentarios` dice «disponible al entrar con tu cuenta» y
   * solo pinta el botón de entrar si le llega un manejador. Sin esta prop, el
   * mensaje prometía una acción que no estaba en ninguna parte.
   */
  onRequireLogin,
}) => {
  const { authenticatedFetch, isAuthenticated, user, token } = useAuth()
  const [eventDetail, setEventDetail] = useState(event)
  const [imgSrc, setImgSrc] = useState(event?.image_url || '/placeholder-event.svg')
  const [likes, setLikes] = useState(0)
  const [isLiked, setIsLiked] = useState(false)
  const [isSaved, setIsSaved] = useState(false)
  // RSVP. `dijeronQueIran` y nunca «asistentes»: una intención declarada
  // sobreestima siempre, y un organizador que monta logística creyendo que este
  // número es aforo comprometido fue dañado por la pantalla.
  const [dijeronQueIran, setDijeronQueIran] = useState(0)
  const [voyAIr, setVoyAIr] = useState(false)
  const [cupos, setCupos] = useState(null)
  const [aforo, setAforo] = useState(null)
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
      cargarAsistencia()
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

  const cargarAsistencia = async () => {
    /*
     * Este endpoint es **público**, así que la carga va fuera del `if
     * (isAuthenticated)` de abajo.
     *
     * Es deliberado y corrige el patrón que tiene al lado:
     * `GET /api/likes/check/{id}` exige token, así que un visitante anónimo ve
     * siempre «0 Me gusta». Cuánta gente dijo que irá es información del evento,
     * no del usuario, y esconderla a quien todavía está decidiendo si le
     * interesa solo hace que la pantalla mienta.
     *
     * Con sesión, la misma respuesta marca además si esta persona dijo que iba.
     */
    try {
      const r = await fetch(`${API_BASE}/attendance/event/${event.id}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      })
      if (r.ok) {
        const d = await r.json()
        setDijeronQueIran(d.dijeron_que_iran)
        setVoyAIr(d.usuario_dijo_que_iba)
        setCupos(d.cupos_disponibles)
        setAforo(d.aforo)
      }
    } catch (error) {
      console.error('Error cargando asistencia:', error)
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

  // Los comentarios con la forma que espera el componente del prototipo.
  const comentariosParaLaFicha = useMemo(
    () => comentariosParaElPrototipo(comments, haceCuanto),
    [comments],
  )

  const enviarComentario = async (texto) => {
    if (!isAuthenticated) {
      showToast('Debes iniciar sesión para comentar.', 'warning')
      return
    }
    setSubmittingComment(true)
    try {
      const response = await authenticatedFetch(`${API_BASE}/comments/`, {
        method: 'POST',
        body: JSON.stringify({ event_id: event.id, content: texto }),
      })
      if (response.ok) {
        setNewComment('')
        loadComments()
      } else {
        showToast('No se pudo publicar tu comentario.', 'danger')
      }
    } catch (error) {
      console.error('Error publicando comentario:', error)
    } finally {
      setSubmittingComment(false)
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

  const handleRsvp = async () => {
    if (!isAuthenticated) {
      showToast('Debes iniciar sesión para decir que vas a ir.', 'warning')
      return
    }
    try {
      const response = await authenticatedFetch(`${API_BASE}/attendance/toggle`, {
        method: 'POST',
        body: JSON.stringify({ event_id: event.id }),
      })
      const data = await response.json()

      // 409: el aforo se llenó mientras la persona lo pensaba. Es el único caso
      // en que el backend dice «no» a algo que la pantalla ofrecía, así que hay
      // que contarlo con sus palabras y refrescar la cifra.
      if (response.status === 409) {
        showToast(data.detail ?? 'Este evento ya alcanzó su aforo.', 'warning')
        cargarAsistencia()
        return
      }
      if (!response.ok) {
        showToast('No se pudo registrar tu asistencia.', 'danger')
        return
      }

      setVoyAIr(data.usuario_dijo_que_iba)
      setDijeronQueIran(data.dijeron_que_iran)
      setCupos(data.cupos_disponibles)
      showToast(data.message, data.usuario_dijo_que_iba ? 'success' : 'secondary')
    } catch (error) {
      console.error('Error con el RSVP:', error)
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
    <>
    <Modal
      title={eventDetail.name}
      subtitle={eventDetail.category?.name ?? undefined}
      size="lg"
      onClose={onClose}
      className={isOpen ? 'overlay-anim-enter' : 'overlay-anim-exit'}
    >
      <div>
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
                  <Button
                    variant={isLiked ? 'primary' : 'outline'}
                    icon={isLiked ? 'heart-fill' : 'heart'}
                    className="flex-fill"
                    onClick={handleLike}
                  >
                    {likes} Me gusta
                  </Button>
                  <Button
                    variant={isSaved ? 'primary' : 'outline'}
                    icon={isSaved ? 'bookmark-fill' : 'bookmark'}
                    className="flex-fill"
                    onClick={handleSave}
                  >
                    {isSaved ? 'Guardado' : 'Guardar'}
                  </Button>
                </div>

                {/*
                  El RSVP. El backend lo tiene desde el 23 de agosto y la pantalla
                  no lo ofrecía: era funcionalidad construida y sin usar.

                  `accent` cuando no has dicho que vas, porque es LA acción de
                  esta ficha —decidir si vas es más que dar un me gusta— y baja a
                  `outline` cuando ya lo dijiste, que es cuando deja de ser una
                  decisión pendiente.

                  Si el aforo está lleno el botón queda inerte y lo dice, en vez
                  de ofrecerlo y recibir un 409. Y quien ya dijo que va puede
                  cancelar aunque esté lleno: liberar un cupo no puede estar
                  prohibido por falta de cupos.
                */}
                <div className="mb-3">
                  <Button
                    variant={voyAIr ? 'outline' : 'accent'}
                    icon={voyAIr ? 'check-circle-fill' : 'calendar-check'}
                    block
                    disabled={!voyAIr && cupos === 0}
                    onClick={handleRsvp}
                  >
                    {voyAIr
                      ? 'Dijiste que irás'
                      : cupos === 0
                        ? 'Aforo completo'
                        : 'Voy a ir'}
                  </Button>

                  {/*
                    «Dijeron que irán» y nunca «asistentes». Una intención
                    declarada sobreestima siempre, y quien monte logística
                    creyendo que esto es aforo comprometido fue dañado por la
                    pantalla. El texto lo dice con esas palabras a propósito.
                  */}
                  <div className="ev-field__ayuda mt-1 text-center">
                    {dijeronQueIran === 0
                      ? 'Nadie ha dicho que irá todavía'
                      : `${dijeronQueIran} ${dijeronQueIran === 1 ? 'persona dijo' : 'personas dijeron'} que irá${dijeronQueIran === 1 ? '' : 'n'}`}
                    {aforo !== null && cupos !== null && (
                      <> · {cupos} de {aforo} {cupos === 1 ? 'cupo' : 'cupos'} libres</>
                    )}
                  </div>
                </div>

                {isAuthenticated && (
                  <Button variant="ghost" size="sm" icon="flag" block onClick={() => setShowReport(true)}>
                    Reportar este evento
                  </Button>
                )}
              </div>

              <div className="col-md-6">
                <div className="mb-3">
                  <h6 className="text-primary">
                    <i className="bi bi-info-circle me-2"></i>
                    Información del Evento
                  </h6>
                  <p className="mb-0">{eventDetail.description}</p>
                </div>

                <div className="mb-3">
                  <h6 className="text-primary">
                    <i className="bi bi-calendar-event me-2"></i>
                    Fecha y Hora
                  </h6>
                  <p className="mb-1"><strong>Fecha:</strong> {formatDate(eventDetail.date)}</p>
                  <p className="mb-0"><strong>Hora:</strong> {formatTime(eventDetail.date)}</p>
                </div>

                <div className="mb-3">
                  <h6 className="text-primary">
                    <i className="bi bi-geo-alt me-2"></i>
                    Ubicación
                  </h6>
                  <p className="mb-0">{eventDetail.location}</p>
                </div>

                <div className="mb-3">
                  <h6 className="text-primary">
                    <i className="bi bi-tag me-2"></i>
                    Categoría
                  </h6>
                  <span className="badge bg-secondary">
                    {eventDetail.category?.name || 'Sin categoría'}
                  </span>
                </div>

                <div className="mb-3">
                  <h6 className="text-primary">
                    <i className="bi bi-person me-2"></i>
                    Organizador
                  </h6>
                  <p className="mb-0">{organizerName}</p>
                </div>

                {eventDetail.max_attendees && (
                  <div className="mb-3">
                    <h6 className="text-primary">
                      <i className="bi bi-people me-2"></i>
                      Capacidad
                    </h6>
                    <p className="mb-0">{eventDetail.max_attendees} personas</p>
                  </div>
                )}
              </div>
            </div>

            {/*
              Los comentarios, con el componente del prototipo.
              Sustituye a las ~80 líneas que se armaban aquí a mano.

              Su docstring explica dos decisiones que se respetan tal cual:

              - Solo se ven con sesión iniciada, y **se dice que existen** en vez
                de esconderlos. Ocultar una función sin explicarla no convence a
                nadie de registrarse, y esconderlos haría pensar que este evento
                no tiene conversación.
              - Con sesión, el campo de escribir está siempre, haya comentarios o
                no. Antes vivía dentro de la rama «hay comentarios», así que un
                evento sin conversación invitaba a ser el primero en preguntar y
                no daba con qué.

              `onAbrirAutor` no se pasa: el perfil de una persona todavía no está
              portado, y el componente pinta el nombre como texto en vez de un
              botón que promete una pantalla que no existe.

              Borrar el propio comentario se pierde por ahora — el componente del
              prototipo no lo trae. `handleDeleteComment` sigue aquí para cuando
              se añada.
            */}
            <Comentarios
              comentarios={comentariosParaLaFicha}
              registrado={isAuthenticated}
              onEntrar={onRequireLogin}
              texto={newComment}
              onTexto={setNewComment}
              enviando={submittingComment}
              onEnviar={enviarComentario}
            />
      </div>
    </Modal>

    {/* Hermanos del Modal, no hijos: un modal dentro de otro pelea por el foco,
        y el aviso quedaría atrapado por el fondo del diálogo. */}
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
    </>
  )
}

export default EventCard
