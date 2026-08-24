import { useState } from 'react'
import { useAuth } from '../context/AuthContext'
import AddressSearch from './AddressSearch'
import { API_BASE } from '../config'
import { Cargando } from '../marca'

// Convierte un datetime ISO a formato datetime-local (YYYY-MM-DDTHH:MM)
const toDatetimeLocal = (isoString) => {
  if (!isoString) return ''
  return new Date(isoString).toISOString().slice(0, 16)
}

const EditEventModal = ({ event, onClose, onEventUpdated, categories }) => {
  const { authenticatedFetch } = useAuth()
  const [formData, setFormData] = useState({
    name: event.name || '',
    description: event.description || '',
    date: toDatetimeLocal(event.date),
    location: event.location || '',
    latitude: event.latitude ?? null,
    longitude: event.longitude ?? null,
    max_attendees: event.max_attendees ?? '',
    category_id: event.category_id ?? '',
    image_url: event.image_url || '',
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleChange = (e) => {
    const { name, value } = e.target
    setFormData(prev => ({ ...prev, [name]: value }))
  }

  const handleAddressSelect = (location, lat, lng) => {
    setFormData(prev => ({ ...prev, location, latitude: lat, longitude: lng }))
  }

  const maxDatetime = new Date(Date.now() + 2 * 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      const payload = {}
      if (formData.name.trim())        payload.name        = formData.name.trim()
      if (formData.description.trim()) payload.description = formData.description.trim()
      if (formData.date)               payload.date        = new Date(formData.date).toISOString()
      if (formData.location.trim())    payload.location    = formData.location.trim()
      if (formData.latitude != null)   payload.latitude    = formData.latitude
      if (formData.longitude != null)  payload.longitude   = formData.longitude
      payload.max_attendees = formData.max_attendees ? parseInt(formData.max_attendees) : null
      payload.category_id   = formData.category_id  ? parseInt(formData.category_id)   : null
      payload.image_url     = formData.image_url.trim() || null

      const response = await authenticatedFetch(`${API_BASE}/events/${event.id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      })

      if (response.ok) {
        onEventUpdated?.()
        onClose()
      } else {
        const data = await response.json()
        setError(data.detail || 'Error al actualizar el evento')
      }
    } catch {
      setError('Error de conexión. Intenta de nuevo.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="modal d-block overlay-anim-enter" style={{ backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 2100 }}>
      <div className="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
        <div className="modal-content" style={{ maxHeight: '90vh' }}>

          <div className="modal-header flex-shrink-0">
            <h5 className="modal-title">
              <i className="bi bi-pencil me-2"></i>Editar Evento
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
                <label className="form-label fw-semibold">Nombre del evento <span className="text-danger">*</span></label>
                <input
                  type="text" className="form-control" name="name"
                  value={formData.name} onChange={handleChange}
                  minLength={5} maxLength={200} required
                />
              </div>

              <div className="mb-3">
                <label className="form-label fw-semibold">Descripción <span className="text-danger">*</span></label>
                <textarea
                  className="form-control" name="description" rows={3}
                  value={formData.description} onChange={handleChange}
                  minLength={20} required
                />
              </div>

              <div className="row mb-3">
                <div className="col-md-6">
                  <label className="form-label fw-semibold">Fecha y hora <span className="text-danger">*</span></label>
                  <input
                    type="datetime-local" className="form-control" name="date"
                    value={formData.date} onChange={handleChange}
                    max={maxDatetime} required
                  />
                </div>
                <div className="col-md-6">
                  <label className="form-label fw-semibold">Categoría</label>
                  <select className="form-select" name="category_id" value={formData.category_id} onChange={handleChange}>
                    <option value="">Sin categoría</option>
                    {categories.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="mb-3">
                <label className="form-label fw-semibold">Ubicación <span className="text-danger">*</span></label>
                <AddressSearch
                  value={formData.location}
                  onChange={handleAddressSelect}
                  placeholder="Busca el lugar del evento..."
                />
                <div className="form-text text-muted">
                  Escribe el nombre del lugar y selecciona una sugerencia para actualizar la ubicación.
                </div>
              </div>

              {formData.latitude && formData.longitude && (
                <div className="alert alert-success py-2 mb-3 small">
                  <i className="bi bi-geo-alt-fill me-2"></i>
                  Ubicación — lat: <strong>{Number(formData.latitude).toFixed(5)}</strong>, lng: <strong>{Number(formData.longitude).toFixed(5)}</strong>
                </div>
              )}

              <div className="row mb-3">
                <div className="col-md-6">
                  <label className="form-label fw-semibold">Capacidad máxima <span className="text-muted fw-normal">(opcional)</span></label>
                  <input
                    type="number" className="form-control" name="max_attendees"
                    value={formData.max_attendees} onChange={handleChange} min={1}
                    placeholder="Sin límite"
                  />
                </div>
                <div className="col-md-6">
                  <label className="form-label fw-semibold">URL de imagen <span className="text-muted fw-normal">(opcional)</span></label>
                  <input
                    type="url" className="form-control" name="image_url"
                    value={formData.image_url} onChange={handleChange}
                    placeholder="https://..."
                  />
                </div>
              </div>
            </div>

            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={onClose} disabled={loading}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary" disabled={loading}>
                {loading
                  ? <><Cargando size="1.15em" className="me-2" />Guardando...</>
                  : <><i className="bi bi-check-lg me-2"></i>Guardar cambios</>
                }
              </button>
            </div>
          </form>

        </div>
      </div>
    </div>
  )
}

export default EditEventModal
