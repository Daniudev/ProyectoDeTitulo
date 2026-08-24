import { useState, useEffect } from 'react'
import { useAuth } from '../context/AuthContext'
import AddressSearch from './AddressSearch'
import { useMountTransition } from '../hooks/useMountTransition'
import { API_BASE } from '../config'
import { Cargando } from '../marca'

const EMPTY_FORM = {
  name: '',
  description: '',
  date: '',
  location: '',
  latitude: null,
  longitude: null,
  max_attendees: '',
  category_id: '',
  image_url: '',
}

const CreateEventModal = ({ isOpen, onClose, onEventCreated, categories }) => {
  const { authenticatedFetch } = useAuth()
  const [formData, setFormData] = useState(EMPTY_FORM)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const shouldRender = useMountTransition(isOpen, 200)

  // Formulario limpio cada vez que se abre el modal
  useEffect(() => {
    if (isOpen) {
      setFormData(EMPTY_FORM)
      setError('')
    }
  }, [isOpen])

  const handleChange = (e) => {
    const { name, value } = e.target
    setFormData(prev => ({ ...prev, [name]: value }))
  }

  const handleAddressSelect = (location, lat, lng) => {
    setFormData(prev => ({ ...prev, location, latitude: lat, longitude: lng }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')

    if (!formData.latitude || !formData.longitude) {
      setError('Debes seleccionar una ubicación de la lista de sugerencias.')
      return
    }

    setLoading(true)
    try {
      const payload = {
        name: formData.name.trim(),
        description: formData.description.trim(),
        date: new Date(formData.date).toISOString(),
        location: formData.location.trim(),
        latitude: formData.latitude,
        longitude: formData.longitude,
        max_attendees: formData.max_attendees ? parseInt(formData.max_attendees) : null,
        category_id: formData.category_id ? parseInt(formData.category_id) : null,
        image_url: formData.image_url.trim() || null,
      }

      const response = await authenticatedFetch(`${API_BASE}/events/`, {
        method: 'POST',
        body: JSON.stringify(payload),
      })

      if (response.ok) {
        onEventCreated?.()
        onClose()
      } else {
        const data = await response.json()
        setError(data.detail || 'Error al crear el evento')
      }
    } catch {
      setError('Error de conexión. Intenta de nuevo.')
    } finally {
      setLoading(false)
    }
  }

  // Límites de fecha: mínimo ahora+1h, máximo 2 años adelante
  const minDatetime = new Date(Date.now() + 60 * 60 * 1000).toISOString().slice(0, 16)
  const maxDatetime = new Date(Date.now() + 2 * 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16)

  if (!shouldRender) return null

  return (
    <div
      className={`modal d-block ${isOpen ? 'overlay-anim-enter' : 'overlay-anim-exit'}`}
      style={{ backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 2000 }}
    >
      <div className="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
        <div className="modal-content" style={{ maxHeight: '90vh' }}>

          <div className="modal-header flex-shrink-0">
            <h5 className="modal-title">
              <i className="bi bi-plus-circle me-2"></i>Crear Evento
            </h5>
            <button type="button" className="btn-close" onClick={onClose}></button>
          </div>

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', flex: 1 }}>
            <div className="modal-body" style={{ overflowY: 'auto' }}>
              {error && (
                <div className="alert alert-danger py-2">
                  <i className="bi bi-exclamation-triangle me-2"></i>{error}
                </div>
              )}

              <div className="mb-3">
                <label className="form-label fw-semibold">
                  Nombre del evento <span className="text-danger">*</span>
                </label>
                <input
                  type="text" className="form-control" name="name"
                  value={formData.name} onChange={handleChange}
                  placeholder="Ej: Festival de Verano 2026"
                  minLength={5} maxLength={200} required
                />
              </div>

              <div className="mb-3">
                <label className="form-label fw-semibold">
                  Descripción <span className="text-danger">*</span>
                </label>
                <textarea
                  className="form-control" name="description" rows={3}
                  value={formData.description} onChange={handleChange}
                  placeholder="Describe el evento, qué incluye, a quién va dirigido..."
                  minLength={20} required
                />
                <div className={`form-text ${formData.description.length < 20 && formData.description.length > 0 ? 'text-danger' : 'text-muted'}`}>
                  {formData.description.length}/20 mínimo
                </div>
              </div>

              <div className="row mb-3">
                <div className="col-md-6">
                  <label className="form-label fw-semibold">
                    Fecha y hora <span className="text-danger">*</span>
                  </label>
                  <input
                    type="datetime-local" className="form-control" name="date"
                    value={formData.date} onChange={handleChange}
                    min={minDatetime} max={maxDatetime} required
                  />
                </div>
                <div className="col-md-6">
                  <label className="form-label fw-semibold">Categoría</label>
                  <select
                    className="form-select" name="category_id"
                    value={formData.category_id} onChange={handleChange}
                  >
                    <option value="">Sin categoría</option>
                    {categories.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="mb-3">
                <label className="form-label fw-semibold">
                  Ubicación <span className="text-danger">*</span>
                </label>
                <AddressSearch
                  value={formData.location}
                  onChange={handleAddressSelect}
                  placeholder="Ej: Estadio Nacional, Parque Bustamante..."
                />
                <div className="form-text text-muted">
                  Escribe el nombre del lugar y selecciona una sugerencia para fijar la ubicación en el mapa.
                </div>
              </div>

              {/* Confirmación de coordenadas */}
              {formData.latitude && formData.longitude && (
                <div className="alert alert-success py-2 mb-3 small">
                  <i className="bi bi-geo-alt-fill me-2"></i>
                  Ubicación fijada — lat: <strong>{formData.latitude.toFixed(5)}</strong>, lng: <strong>{formData.longitude.toFixed(5)}</strong>
                </div>
              )}

              <div className="row mb-3">
                <div className="col-md-6">
                  <label className="form-label fw-semibold">
                    Capacidad máxima <span className="text-muted fw-normal">(opcional)</span>
                  </label>
                  <input
                    type="number" className="form-control" name="max_attendees"
                    value={formData.max_attendees} onChange={handleChange}
                    placeholder="Sin límite" min={1}
                  />
                </div>
                <div className="col-md-6">
                  <label className="form-label fw-semibold">
                    URL de imagen <span className="text-muted fw-normal">(opcional)</span>
                  </label>
                  <input
                    type="url" className="form-control" name="image_url"
                    value={formData.image_url} onChange={handleChange}
                    placeholder="https://..."
                  />
                </div>
              </div>
            </div>

            <div className="modal-footer flex-shrink-0">
              <button type="button" className="btn btn-secondary" onClick={onClose} disabled={loading}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary" disabled={loading}>
                {loading
                  ? <><Cargando size="1.15em" className="me-2" />Creando...</>
                  : <><i className="bi bi-plus-circle me-2"></i>Crear Evento</>
                }
              </button>
            </div>
          </form>

        </div>
      </div>
    </div>
  )
}

export default CreateEventModal
