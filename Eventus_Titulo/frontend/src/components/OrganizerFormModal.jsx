import { useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { Cargando } from '../marca'

const ORGANIZATION_TYPES = [
  { value: 'empresa', label: 'Empresa' },
  { value: 'ong', label: 'ONG / Fundación' },
  { value: 'colectivo', label: 'Colectivo artístico' },
  { value: 'independiente', label: 'Organizador independiente' },
]

/**
 * Props:
 * - onClose: cerrar el modal
 * - onSuccess: callback al completar (recibe el usuario actualizado)
 * - registrationData: si viene del flujo de registro, contiene {userData, password}
 *   para hacer register→login→become-organizer en secuencia.
 *   Si es null, el usuario ya está autenticado.
 */
const OrganizerFormModal = ({ onClose, onSuccess, registrationData = null }) => {
  const { becomeOrganizer, register, login } = useAuth()
  const [formData, setFormData] = useState({
    organization_name: '',
    organization_type: '',
    organization_description: '',
    organization_website: '',
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleChange = (e) => {
    const { name, value } = e.target
    setFormData(prev => ({ ...prev, [name]: value }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')

    if (formData.organization_description.trim().length < 20) {
      setError('La descripción debe tener al menos 20 caracteres')
      return
    }

    setLoading(true)

    try {
      // Flujo desde registro: primero crear cuenta, luego login, luego become-organizer
      if (registrationData) {
        const regResult = await register(registrationData.userData)
        if (!regResult.success) {
          setError(regResult.error)
          setLoading(false)
          return
        }

        const loginResult = await login(registrationData.userData.email, registrationData.password)
        if (!loginResult.success) {
          setError('Cuenta creada, pero no se pudo iniciar sesión automáticamente. Inicia sesión manualmente.')
          setLoading(false)
          return
        }
      }

      // Flujo común: llamar become-organizer (el token ya está en contexto)
      const payload = {
        organization_name: formData.organization_name.trim(),
        organization_type: formData.organization_type,
        organization_description: formData.organization_description.trim(),
        organization_website: formData.organization_website.trim() || null,
      }

      const result = await becomeOrganizer(payload)
      if (result.success) {
        onSuccess?.()
      } else {
        setError(result.error)
      }
    } catch {
      setError('Error inesperado. Inténtalo de nuevo.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="modal d-block overlay-anim-enter" style={{ backgroundColor: 'rgba(0,0,0,0.6)', zIndex: 2100 }}>
      <div className="modal-dialog modal-dialog-centered modal-dialog-scrollable" style={{ maxWidth: 520 }}>
        <div className="modal-content">

          <div className="modal-header bg-primary text-white py-2">
            <h6 className="modal-title mb-0">
              <i className="bi bi-star me-2"></i>Convertirme en Organizador
            </h6>
            <button type="button" className="btn-close btn-close-white" onClick={onClose}></button>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="modal-body py-3">
              {error && (
                <div className="alert alert-danger py-2 small">
                  <i className="bi bi-exclamation-triangle me-2"></i>{error}
                </div>
              )}

              <div className="mb-2">
                <label className="form-label form-label-sm fw-semibold mb-1">
                  Nombre de la organización <span className="text-danger">*</span>
                </label>
                <input
                  type="text"
                  className="form-control form-control-sm"
                  name="organization_name"
                  value={formData.organization_name}
                  onChange={handleChange}
                  placeholder="Ej: Festival Santiago, Colectivo Artes Vivas..."
                  required
                  minLength={3}
                />
              </div>

              <div className="mb-2">
                <label className="form-label form-label-sm fw-semibold mb-1">
                  Tipo de organización <span className="text-danger">*</span>
                </label>
                <select
                  className="form-select form-select-sm"
                  name="organization_type"
                  value={formData.organization_type}
                  onChange={handleChange}
                  required
                >
                  <option value="">Selecciona un tipo...</option>
                  {ORGANIZATION_TYPES.map(t => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
              </div>

              <div className="mb-2">
                <label className="form-label form-label-sm fw-semibold mb-1">
                  Descripción <span className="text-danger">*</span>
                </label>
                <textarea
                  className="form-control form-control-sm"
                  name="organization_description"
                  value={formData.organization_description}
                  onChange={handleChange}
                  rows={3}
                  placeholder="Qué tipo de eventos organizas, tu experiencia..."
                  required
                  minLength={20}
                />
                <div className={`form-text ${formData.organization_description.length < 20 && formData.organization_description.length > 0 ? 'text-danger' : 'text-muted'}`} style={{ fontSize: '0.75rem' }}>
                  {formData.organization_description.length}/20 mínimo
                </div>
              </div>

              <div className="mb-2">
                <label className="form-label form-label-sm fw-semibold mb-1">
                  Sitio web o red social <span className="text-muted fw-normal">(opcional)</span>
                </label>
                <input
                  type="url"
                  className="form-control form-control-sm"
                  name="organization_website"
                  value={formData.organization_website}
                  onChange={handleChange}
                  placeholder="https://tusitio.cl"
                />
              </div>

              <div className="alert alert-info py-2 mb-0 small">
                <i className="bi bi-info-circle me-1"></i>
                Podrás <strong>crear, editar y eliminar tus propios eventos</strong> una vez confirmado.
              </div>
            </div>

            <div className="modal-footer py-2">
              <button type="button" className="btn btn-sm btn-secondary" onClick={onClose} disabled={loading}>
                {registrationData ? 'Omitir por ahora' : 'Cancelar'}
              </button>
              <button type="submit" className="btn btn-sm btn-primary" disabled={loading}>
                {loading
                  ? <><Cargando size="1.15em" className="me-2" />Procesando...</>
                  : <><i className="bi bi-star me-2"></i>Confirmar</>
                }
              </button>
            </div>
          </form>

        </div>
      </div>
    </div>
  )
}

export default OrganizerFormModal
