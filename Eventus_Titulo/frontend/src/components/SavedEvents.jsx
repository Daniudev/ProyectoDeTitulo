import { useState, useEffect, useMemo } from 'react'
import { useAuth } from '../context/AuthContext'
import { API_BASE } from '../config'
import ToastNotification from './ToastNotification'
import ConfirmModal from './ConfirmModal'
import { useMountTransition } from '../hooks/useMountTransition'
import { Cargando } from '../marca'
import Button from '../ui/Button'
import { TarjetaEvento } from '../eventos'
import { paraElMapa } from '../mapa/adaptador'
import Modal from '../ui/Modal'

const SavedEvents = ({
  isOpen,
  onClose,
  /*
   * Las categorías de la API, para que el adaptador pueda unir cada evento con
   * la suya por id. Ojo: el estado `categories` de más abajo es otra cosa —son
   * los NOMBRES de categoría presentes en los guardados, y alimentan los chips
   * del filtro—. Se llaman parecido y son distintos, así que este viene con
   * nombre propio.
   */
  categoriasApi = [],
  // Abrir la ficha del evento al pulsar la tarjeta.
  onEventSelect,
}) => {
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
      
      const response = await authenticatedFetch(`${API_BASE}/saved/my/events`)
      
      if (response.ok) {
        const data = await response.json()
        if (data && data.length > 0) {
        }
        setSavedEvents(data)
        
        // Extraer categorías únicas - Los eventos están en item.event
        if (data && Array.isArray(data)) {
          const uniqueCategories = [...new Set(data.map(item => item.event?.category?.name).filter(Boolean))]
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

  /*
   * Cada guardado con su evento adaptado a la forma del prototipo.
   *
   * Se guarda dentro del propio elemento en vez de sustituirlo, porque la
   * pantalla necesita las dos cosas: el evento con forma de prototipo para la
   * tarjeta, y `saved_at` del guardado para la línea de «guardado el…».
   */
  const conFormato = useMemo(
    () =>
      (savedEvents ?? []).map((g) => ({
        ...g,
        eventoAdaptado: paraElMapa([g.event], categoriasApi)[0],
      })),
    [savedEvents, categoriasApi],
  )

  const filteredEvents = selectedCategory === 'all' 
    ? conFormato 
    : conFormato.filter(item => item.event?.category?.name === selectedCategory)


  if (!shouldRender) return null

  if (!isAuthenticated) {
    return (
      <Modal
        title="Eventos guardados"
        size="sm"
        onClose={onClose}
        className={isOpen ? 'overlay-anim-enter' : 'overlay-anim-exit'}
      >
        <div className="text-center py-3">
          <i className="bi bi-lock text-muted d-block mb-3" style={{ fontSize: '2rem' }} aria-hidden="true" />
          <h6 className="mb-0">Inicia sesión para ver tus eventos guardados</h6>
        </div>
      </Modal>
    )
  }

  return (
    <>
    <Modal
      title="Mis eventos guardados"
      subtitle={`${filteredEvents.length} ${filteredEvents.length === 1 ? 'evento' : 'eventos'}`}
      size="xl"
      onClose={onClose}
      className={isOpen ? 'overlay-anim-enter' : 'overlay-anim-exit'}
    >
      <div>
            {/* Filtros por categoría */}
            {savedEvents.length > 0 && (
              <div className="mb-4">
                <h6>Filtrar por categoría:</h6>
                <div className="d-flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant={selectedCategory === 'all' ? 'primary' : 'ghost'}
                    onClick={() => setSelectedCategory('all')}
                  >
                    Todas ({savedEvents.length})
                  </Button>
                  {categories.length > 0 && categories.map(category => (
                    <Button
                      key={category}
                      size="sm"
                      variant={selectedCategory === category ? 'primary' : 'ghost'}
                      onClick={() => setSelectedCategory(category)}
                    >
                      {category} ({savedEvents.filter(item => item.event?.category?.name === category).length})
                    </Button>
                  ))}
                </div>
              </div>
            )}

            {/* Lista de eventos guardados */}
            {loading ? (
              <div className="text-center py-5">
                <Cargando size={40} etiqueta="Cargando tus eventos guardados" />
              </div>
            ) : filteredEvents.length > 0 ? (
              <div className="row">
                {filteredEvents.map(savedEvent => (
                  <div key={savedEvent.id} className="col-md-6 col-lg-4 mb-4">
                    {/*
                      La tarjeta del prototipo. `savedEvent.event` es el evento
                      anidado que devuelve `GET /api/saved/my/events`.

                      El botón de quitar de guardados va fuera: la tarjeta del
                      prototipo no lo trae porque allí guardar y dejar de guardar
                      se hace desde la ficha, no desde la lista.
                    */}
                    <TarjetaEvento
                      evento={savedEvent.eventoAdaptado}
                      promocionado={savedEvent.event.destacado}
                      registrado
                      onAbrir={() => onEventSelect?.(savedEvent.event)}
                    />
                    <div className="d-flex justify-content-between align-items-center mt-2">
                      <small className="text-muted">
                        Guardado el {new Date(savedEvent.saved_at).toLocaleDateString('es-ES')}
                      </small>
                      <Button
                        variant="danger"
                        size="sm"
                        icon="trash"
                        onClick={() => handleUnsaveEvent(savedEvent.event.id)}
                        title="Quitar de guardados"
                        aria-label="Quitar de guardados"
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-5">
                <i className="bi bi-bookmark text-muted mb-3" style={{ fontSize: '3rem' }}></i>
                <h6>No tienes eventos guardados</h6>
                <p className="text-muted">
                  {selectedCategory === 'all' 
                    ? 'Explora eventos y guarda los que te interesen usando el botón de bookmark.'
                    : `No tienes eventos guardados en la categoría "${selectedCategory}".`
                  }
                </p>
                {selectedCategory !== 'all' && (
                  <Button variant="outline" onClick={() => setSelectedCategory('all')}>
                    Ver todos los eventos guardados
                  </Button>
                )}
              </div>
            )}
      </div>
    </Modal>

    {/* El aviso y la confirmación van FUERA del Modal, hermanos suyos.
        Dentro quedarían atrapados por su foco y su fondo, y `ConfirmModal` es
        otro modal: uno dentro de otro pelea por el foco con el de fuera. */}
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
    </>
  )
}

export default SavedEvents
