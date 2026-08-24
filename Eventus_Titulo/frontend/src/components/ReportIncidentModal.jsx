import { useState, useEffect } from 'react'
import { useAuth } from '../context/AuthContext'
import { useMountTransition } from '../hooks/useMountTransition'
import { API_BASE } from '../config'
import { Cargando } from '../marca'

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
    <div
      className={`modal d-block ${isOpen ? 'overlay-anim-enter' : 'overlay-anim-exit'}`}
      style={{ backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 2100 }}
    >
      <div className="modal-dialog modal-dialog-centered" style={{ maxWidth: 520 }}>
        <div className="modal-content">
          <div className="modal-header">
            <h5 className="modal-title">
              <i className="bi bi-flag me-2"></i>Reportar un incidente
            </h5>
            <button type="button" className="btn-close" onClick={onClose}></button>
          </div>

          <div className="modal-body">
            {!isAuthenticated ? (
              <div className="alert alert-warning mb-0">
                <i className="bi bi-exclamation-triangle me-2"></i>
                Debes iniciar sesión para reportar un incidente.
              </div>
            ) : success ? (
              <div className="text-center py-4">
                <i className="bi bi-check-circle-fill text-success d-block mb-3" style={{ fontSize: '3rem' }}></i>
                <h6 className="mb-1">¡Reporte enviado!</h6>
                <p className="text-muted small mb-3">Nuestro equipo revisará tu reporte a la brevedad.</p>
                <button className="btn btn-primary btn-sm" onClick={onClose}>Cerrar</button>
              </div>
            ) : (
              <form onSubmit={handleSubmit}>
                {error && (
                  <div className="alert alert-danger py-2 small">
                    <i className="bi bi-exclamation-triangle me-1"></i>{error}
                  </div>
                )}

                <div className="mb-3">
                  <label className="form-label fw-semibold">
                    Tipo de incidente <span className="text-danger">*</span>
                  </label>
                  <select
                    className="form-select form-select-sm" name="ticket_type"
                    value={formData.ticket_type} onChange={handleChange} required
                  >
                    {INCIDENT_TYPES.map(t => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </div>

                <div className="mb-3">
                  <label className="form-label fw-semibold">
                    Asunto <span className="text-danger">*</span>
                  </label>
                  <input
                    type="text" className="form-control form-control-sm" name="subject"
                    value={formData.subject} onChange={handleChange}
                    minLength={5} maxLength={200} required
                    placeholder='Ej: El evento "Festival X" parece fraudulento'
                  />
                </div>

                <div className="mb-3">
                  <label className="form-label fw-semibold">
                    Descripción <span className="text-danger">*</span>
                  </label>
                  <textarea
                    className="form-control form-control-sm" name="description" rows={4}
                    value={formData.description} onChange={handleChange}
                    minLength={10} required
                    placeholder="Describe con detalle qué ocurrió o qué encontraste..."
                  />
                  <div className={`form-text ${formData.description.length > 0 && formData.description.length < 10 ? 'text-danger' : 'text-muted'}`}>
                    {formData.description.length}/10 mínimo
                  </div>
                </div>

                <div className="d-flex gap-2 justify-content-end">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={onClose} disabled={loading}>
                    Cancelar
                  </button>
                  <button type="submit" className="btn btn-danger btn-sm" disabled={loading}>
                    {loading
                      ? <><Cargando size="1.15em" className="me-1" />Enviando...</>
                      : <><i className="bi bi-flag me-1"></i>Enviar reporte</>
                    }
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default ReportIncidentModal
