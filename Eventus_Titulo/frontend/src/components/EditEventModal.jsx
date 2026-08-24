import { useState } from 'react'
import { useAuth } from '../context/AuthContext'
import AddressSearch from './AddressSearch'
import { API_BASE } from '../config'
import Modal from '../ui/Modal'
import Button from '../ui/Button'
import Field from '../ui/Field'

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
    <Modal
      title="Editar evento"
      size="lg"
      onClose={onClose}
      /*
       * Sin `isOpen`: el padre monta y desmonta este modal, así que si está en el
       * árbol es porque está abierto. Mi migración puso aquí un ternario con
       * `isOpen`, que no es prop de este componente — y era un «isOpen is not
       * defined» que tumbaba la app al abrir «Editar».
       *
       * Lo cazó `npm run lint` con `no-undef`, no el render: el árbol principal
       * nunca se ejercita en `comprobar-montaje` porque `loading` empieza en true.
       */
      className="overlay-anim-enter"
      footer={
        <>
          <Button variant="ghost" type="button" onClick={onClose} disabled={loading}>
            Cancelar
          </Button>
          <Button type="submit" form="form-editar-evento" icon="check-lg" loading={loading}>
            {loading ? 'Guardando…' : 'Guardar cambios'}
          </Button>
        </>
      }
    >
      <form id="form-editar-evento" onSubmit={handleSubmit}>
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
      />

      <div className="row">
        <div className="col-md-6">
          <Field
            label="Fecha y hora"
            type="datetime-local"
            name="date"
            value={formData.date}
            onChange={handleChange}
            max={maxDatetime}
            requerido
          />
        </div>
        <div className="col-md-6">
          {/*
            La categoría es obligatoria desde el 24 de agosto de 2026, y aquí
            había una opción «Sin categoría» que el backend ahora rechaza con
            un 422. Dejar en un formulario una opción que el servidor no acepta
            es garantizar que alguien la elija y no entienda el error.

            Y no es un capricho del backend: la categoría gobierna el ícono y
            el color del pin en el mapa, el filtro de la búsqueda, y es una de
            las variables del modelo de recomendación.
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

export default EditEventModal
