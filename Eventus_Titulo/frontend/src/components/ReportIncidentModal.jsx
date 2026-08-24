import { useState, useEffect } from 'react'
import { useAuth } from '../context/AuthContext'
import { useMountTransition } from '../hooks/useMountTransition'
import { API_BASE } from '../config'
import Modal from '../ui/Modal'
import Button from '../ui/Button'
import Field from '../ui/Field'

const INCIDENT_TYPES = [
  { value: 'fraude',       label: 'Evento fraudulento o engañoso' },
  { value: 'inapropiado',  label: 'Contenido inapropiado' },
  { value: 'tecnico',      label: 'Error técnico en la plataforma' },
  { value: 'otro',         label: 'Otro' },
]

const ReportIncidentModal = ({ isOpen, onClose, eventName = '' }) => {
  const { authenticatedFetch, isAuthenticated } = useAuth()
  const [formData, setFormData] = useState({
    ticket_type: 'fraude',
    subject: eventName ? `Reporte sobre: ${eventName}` : '',
    description: '',
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const shouldRender = useMountTransition(isOpen, 200)

  useEffect(() => {
    if (isOpen) {
      setFormData({
        ticket_type: 'fraude',
        subject: eventName ? `Reporte sobre: ${eventName}` : '',
        description: '',
      })
      setError('')
      setSuccess(false)
    }
  }, [isOpen, eventName])

  const handleChange = (e) => {
    const { name, value } = e.target
    setFormData(prev => ({ ...prev, [name]: value }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const payload = {
        ticket_type: formData.ticket_type,
        subject: formData.subject.trim(),
        description: formData.description.trim(),
        priority: 'medium',
      }
      const response = await authenticatedFetch(`${API_BASE}/support/`, {
        method: 'POST',
        body: JSON.stringify(payload),
      })
      if (response.ok) {
        setSuccess(true)
      } else {
        const data = await response.json()
        setError(data.detail || 'Error al enviar el reporte.')
      }
    } catch {
      setError('Error de conexión. Intenta de nuevo.')
    } finally {
      setLoading(false)
    }
  }

  if (!shouldRender) return null

  return (
    <Modal
      title="Reportar un incidente"
      size="sm"
      onClose={onClose}
      className={isOpen ? 'overlay-anim-enter' : 'overlay-anim-exit'}
    >
      {!isAuthenticated ? (
        <div className="alert alert-warning mb-0">
          <i className="bi bi-exclamation-triangle me-2" aria-hidden="true" />
          Debes iniciar sesión para reportar un incidente.
        </div>
      ) : success ? (
        <div className="text-center py-4">
          <i
            className="bi bi-check-circle-fill d-block mb-3"
            style={{ fontSize: '3rem', color: 'var(--ev-success)' }}
            aria-hidden="true"
          />
          <h6 className="mb-1">¡Reporte enviado!</h6>
          <p className="text-muted small mb-3">Nuestro equipo revisará tu reporte a la brevedad.</p>
          <Button size="sm" onClick={onClose}>Cerrar</Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit}>
          {error && (
            <div className="alert alert-danger py-2 small" role="alert">
              <i className="bi bi-exclamation-triangle me-1" aria-hidden="true" />
              {error}
            </div>
          )}

          <Field
            label="Tipo de incidente"
            as="select"
            name="ticket_type"
            value={formData.ticket_type}
            onChange={handleChange}
            requerido
          >
            {INCIDENT_TYPES.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </Field>

          <Field
            label="Asunto"
            name="subject"
            value={formData.subject}
            onChange={handleChange}
            minLength={5}
            maxLength={200}
            requerido
            placeholder={'Ej: El evento "Festival X" parece fraudulento'}
          />

          {/*
            El contador de mínimo pasa a `error` cuando falta, y a `ayuda`
            cuando no. Antes era un `form-text` que se pintaba de rojo y no
            estaba asociado al campo, así que un lector de pantalla no lo
            anunciaba: se veía el problema pero no se oía.
          */}
          <Field
            label="Descripción"
            as="textarea"
            name="description"
            rows={4}
            value={formData.description}
            onChange={handleChange}
            minLength={10}
            requerido
            placeholder="Describe con detalle qué ocurrió o qué encontraste…"
            error={
              formData.description.length > 0 && formData.description.length < 10
                ? `Faltan ${10 - formData.description.length} caracteres (mínimo 10)`
                : undefined
            }
            ayuda={`${formData.description.length} caracteres`}
          />

          <div className="d-flex gap-2 justify-content-end mt-4">
            <Button variant="ghost" size="sm" type="button" onClick={onClose} disabled={loading}>
              Cancelar
            </Button>
            <Button variant="danger" size="sm" type="submit" icon="flag" loading={loading}>
              {loading ? 'Enviando…' : 'Enviar reporte'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  )
}

export default ReportIncidentModal
