import { useState, useEffect } from 'react'
import { useAuth } from '../context/AuthContext'
import AddressSearch from './AddressSearch'
import { useMountTransition } from '../hooks/useMountTransition'
import { API_BASE } from '../config'
import Modal from '../ui/Modal'
import Button from '../ui/Button'
import Field from '../ui/Field'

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
    <Modal
      title="Crear evento"
      size="lg"
      onClose={onClose}
      className={isOpen ? 'overlay-anim-enter' : 'overlay-anim-exit'}
      footer={
        <>
          <Button variant="ghost" type="button" onClick={onClose} disabled={loading}>
            Cancelar
          </Button>
          {/* `accent` porque publicar es LA acción de esta pantalla, igual que
              en el menú lateral. */}
          <Button variant="accent" type="submit" form="form-crear-evento" icon="plus-circle" loading={loading}>
            {loading ? 'Creando…' : 'Crear evento'}
          </Button>
        </>
      }
    >
      <form id="form-crear-evento" onSubmit={handleSubmit}>
        {error && (
          <div className="alert alert-danger py-2" role="alert">
            <i className="bi bi-exclamation-triangle me-2" aria-hidden="true" />
            {error}
          </div>
        )}

        <Field
          label="Nombre del evento"
          name="name"
          value={formData.name}
          onChange={handleChange}
          placeholder="Ej: Festival de Verano 2026"
          minLength={5}
          maxLength={200}
          requerido
        />

        <Field
          label="Descripción"
          as="textarea"
          name="description"
          rows={3}
          value={formData.description}
          onChange={handleChange}
          minLength={20}
          requerido
          ayuda="Mínimo 20 caracteres"
        />

        <div className="row">
          <div className="col-md-6">
            <Field
              label="Fecha y hora"
              type="datetime-local"
              name="date"
              value={formData.date}
              onChange={handleChange}
              min={minDatetime}
              max={maxDatetime}
              requerido
              ayuda="Desde una hora a partir de ahora"
            />
          </div>
          <div className="col-md-6">
            {/*
              La categoría es obligatoria desde el 24 de agosto de 2026. Aquí
              había una opción «Sin categoría» que el backend ahora rechaza con
              un 422: dejar en un formulario una opción que el servidor no acepta
              es garantizar que alguien la elija y no entienda el error.
            */}
            <Field
              label="Categoría"
              as="select"
              name="category_id"
              value={formData.category_id}
              onChange={handleChange}
              requerido
            >
              <option value="">Selecciona una categoría…</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Field>
          </div>
        </div>

        <div className="ev-field">
          <label className="ev-field__label">
            Ubicación
            <span className="ev-field__requerido" aria-hidden="true">*</span>
            <span className="ev-sr-only">(obligatorio)</span>
          </label>
          <AddressSearch
            value={formData.location}
            onChange={handleAddressSelect}
            placeholder="Busca el lugar del evento…"
          />
          <span className="ev-field__ayuda">
            Escribe el nombre del lugar y elige una sugerencia para fijar la ubicación.
          </span>
        </div>

        {formData.latitude && formData.longitude && (
          <div className="alert alert-success py-2 mb-3 small">
            <i className="bi bi-geo-alt-fill me-2" aria-hidden="true" />
            Ubicación — lat: <strong>{Number(formData.latitude).toFixed(5)}</strong>, lng:{' '}
            <strong>{Number(formData.longitude).toFixed(5)}</strong>
          </div>
        )}

        <div className="row">
          <div className="col-md-6">
            <Field
              label="Aforo máximo"
              type="number"
              name="max_attendees"
              value={formData.max_attendees}
              onChange={handleChange}
              min={1}
              placeholder="Sin límite"
              ayuda="Si lo pones, quien diga que va no podrá pasar de este número"
            />
          </div>
          <div className="col-md-6">
            <Field
              label="URL de imagen"
              type="url"
              name="image_url"
              value={formData.image_url}
              onChange={handleChange}
              placeholder="https://…"
              ayuda="Opcional"
            />
          </div>
        </div>
      </form>
    </Modal>
  )
}

export default CreateEventModal
