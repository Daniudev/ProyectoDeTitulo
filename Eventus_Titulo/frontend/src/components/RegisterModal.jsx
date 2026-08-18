import { useState } from 'react'
import { useAuth } from '../context/AuthContext'
import OrganizerFormModal from './OrganizerFormModal'
import { useMountTransition } from '../hooks/useMountTransition'

// Formatea el RUT mientras el usuario escribe: 12345678 → 12.345.678-9
const formatRut = (value) => {
  const clean = value.replace(/[^0-9kK]/g, '').toUpperCase()
  if (clean.length <= 1) return clean
  const body = clean.slice(0, -1)
  const dv = clean.slice(-1)
  const formatted = body.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return `${formatted}-${dv}`
}

// Valida el dígito verificador del RUT chileno
const validarRut = (rut) => {
  const clean = rut.replace(/\./g, '').replace(/-/g, '').toUpperCase()
  if (clean.length < 2 || !/^\d+[0-9K]$/.test(clean)) return false
  const body = clean.slice(0, -1)
  const dv = clean.slice(-1)
  let sum = 0, mult = 2
  for (let i = body.length - 1; i >= 0; i--) {
    sum += parseInt(body[i]) * mult
    mult = mult === 7 ? 2 : mult + 1
  }
  const rem = 11 - (sum % 11)
  const expected = rem === 11 ? '0' : rem === 10 ? 'K' : String(rem)
  return dv === expected
}

const RegisterModal = ({ isOpen, onClose, onSwitchToLogin }) => {
  const [formData, setFormData] = useState({
    username: '',
    email: '',
    password: '',
    password_confirm: '',
    first_name: '',
    last_name: '',
    phone: '',
    rut: '',
    is_organizer: false
  })
  const [rutError, setRutError] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const [showOrganizerForm, setShowOrganizerForm] = useState(false)
  const [pendingRegistrationData, setPendingRegistrationData] = useState(null)
  const shouldRender = useMountTransition(isOpen, 200)

  const { register } = useAuth()

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target
    if (name === 'rut') {
      const formatted = formatRut(value)
      setFormData(prev => ({ ...prev, rut: formatted }))
      if (formatted.length > 3) {
        setRutError(validarRut(formatted) ? '' : 'RUT inválido')
      } else {
        setRutError('')
      }
      return
    }
    setFormData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value
    }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError('')

    if (formData.password !== formData.password_confirm) {
      setError('Las contraseñas no coinciden')
      setLoading(false)
      return
    }

    if (!formData.rut) {
      setError('El RUT es obligatorio')
      setLoading(false)
      return
    }
    if (!validarRut(formData.rut)) {
      setError('El RUT ingresado no es válido')
      setLoading(false)
      return
    }

    const { password_confirm, is_organizer, ...userData } = formData

    // Si quiere ser organizador, mostramos el formulario de organización
    // antes de hacer el registro (el OrganizerFormModal hará el register + login + become-organizer)
    if (is_organizer) {
      setPendingRegistrationData({ userData, password: formData.password })
      setLoading(false)
      setShowOrganizerForm(true)
      return
    }

    const result = await register(userData)

    if (result.success) {
      setSuccess(true)
      setTimeout(() => {
        onSwitchToLogin()
        setSuccess(false)
        setFormData({
          username: '',
          email: '',
          password: '',
          password_confirm: '',
          first_name: '',
          last_name: '',
          phone: '',
          rut: '',
          is_organizer: false
        })
        setRutError('')
      }, 2000)
    } else {
      setError(result.error)
    }

    setLoading(false)
  }

  if (!shouldRender) return null

  if (showOrganizerForm && pendingRegistrationData) {
    return (
      <OrganizerFormModal
        registrationData={pendingRegistrationData}
        onClose={() => { setShowOrganizerForm(false); onClose() }}
        onSuccess={() => {
          setShowOrganizerForm(false)
          setSuccess(true)
          setTimeout(() => { onClose(); setSuccess(false) }, 2000)
        }}
      />
    )
  }

  if (success) {
    return (
      <div
        className="modal d-block overlay-anim-enter"
        style={{ backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 2000 }}
      >
        <div className="modal-dialog">
          <div className="modal-content">
            <div className="modal-body text-center p-4">
              <i className="bi bi-check-circle-fill text-success fs-1 mb-3"></i>
              <h5>¡Registro exitoso!</h5>
              <p>Tu cuenta ha sido creada correctamente. Serás redirigido al login...</p>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div
      className={`modal d-block ${isOpen ? 'overlay-anim-enter' : 'overlay-anim-exit'}`}
      style={{ backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 2000 }}
    >
      <div className="modal-dialog modal-lg">
        <div className="modal-content">
          <div className="modal-header">
            <h5 className="modal-title">Registro en Eventus</h5>
            <button 
              type="button" 
              className="btn-close" 
              onClick={onClose}
            ></button>
          </div>
          <form onSubmit={handleSubmit}>
            <div className="modal-body">
              {error && (
                <div className="alert alert-danger" role="alert">
                  {error}
                </div>
              )}

              {/* Información Personal */}
              <div className="card mb-3">
                <div className="card-header bg-body-tertiary">
                  <h6 className="mb-0">Información Personal</h6>
                </div>
                <div className="card-body">
                  <div className="row">
                    <div className="col-md-6 mb-3">
                      <label htmlFor="first_name" className="form-label">Nombre</label>
                      <input
                        type="text"
                        className="form-control"
                        id="first_name"
                        name="first_name"
                        value={formData.first_name}
                        onChange={handleChange}
                        required
                      />
                    </div>
                    <div className="col-md-6 mb-3">
                      <label htmlFor="last_name" className="form-label">Apellido</label>
                      <input
                        type="text"
                        className="form-control"
                        id="last_name"
                        name="last_name"
                        value={formData.last_name}
                        onChange={handleChange}
                        required
                      />
                    </div>
                  </div>
                  
                  <div className="mb-3">
                    <label htmlFor="username" className="form-label">Usuario</label>
                    <input
                      type="text"
                      className="form-control"
                      id="username"
                      name="username"
                      value={formData.username}
                      onChange={handleChange}
                      required
                    />
                    <div className="form-text">Nombre único para identificarte en la plataforma</div>
                  </div>
                </div>
              </div>

              {/* Información de Contacto */}
              <div className="card mb-3">
                <div className="card-header bg-body-tertiary">
                  <h6 className="mb-0">Información de Contacto</h6>
                </div>
                <div className="card-body">
                  <div className="mb-3">
                    <label htmlFor="email" className="form-label">Email</label>
                    <input
                      type="email"
                      className="form-control"
                      id="email"
                      name="email"
                      value={formData.email}
                      onChange={handleChange}
                      required
                    />
                  </div>
                  
                  <div className="mb-3">
                    <label htmlFor="rut" className="form-label">RUT</label>
                    <input
                      type="text"
                      className={`form-control ${rutError ? 'is-invalid' : formData.rut && !rutError ? 'is-valid' : ''}`}
                      id="rut"
                      name="rut"
                      value={formData.rut}
                      onChange={handleChange}
                      placeholder="12.345.678-9"
                      maxLength={12}
                      required
                    />
                    {rutError && <div className="invalid-feedback">{rutError}</div>}
                    {!rutError && formData.rut && <div className="valid-feedback">RUT válido</div>}
                  </div>

                  <div className="mb-3">
                    <label htmlFor="phone" className="form-label">Teléfono (opcional)</label>
                    <input
                      type="tel"
                      className="form-control"
                      id="phone"
                      name="phone"
                      value={formData.phone}
                      onChange={handleChange}
                      placeholder="+56 9 XXXX XXXX"
                    />
                  </div>
                </div>
              </div>

              {/* Seguridad */}
              <div className="card mb-3">
                <div className="card-header bg-body-tertiary">
                  <h6 className="mb-0">Seguridad</h6>
                </div>
                <div className="card-body">
                  <div className="row">
                    <div className="col-md-6 mb-3">
                      <label htmlFor="password" className="form-label">Contraseña</label>
                      <input
                        type="password"
                        className="form-control"
                        id="password"
                        name="password"
                        value={formData.password}
                        onChange={handleChange}
                        required
                      />
                    </div>
                    <div className="col-md-6 mb-3">
                      <label htmlFor="password_confirm" className="form-label">Confirmar Contraseña</label>
                      <input
                        type="password"
                        className="form-control"
                        id="password_confirm"
                        name="password_confirm"
                        value={formData.password_confirm}
                        onChange={handleChange}
                        required
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Tipo de Usuario */}
              <div className="card">
                <div className="card-body">
                  <div className="form-check">
                    <input
                      className="form-check-input"
                      type="checkbox"
                      id="is_organizer"
                      name="is_organizer"
                      checked={formData.is_organizer}
                      onChange={handleChange}
                    />
                    <label className="form-check-label" htmlFor="is_organizer">
                      <strong>Quiero ser organizador de eventos</strong>
                    </label>
                    <div className="form-text">
                      Los organizadores pueden crear y gestionar eventos en la plataforma
                    </div>
                  </div>
                </div>
              </div>
            </div>
            
            <div className="modal-footer">
              <div className="d-flex justify-content-between w-100">
                <button 
                  type="button" 
                  className="btn btn-link"
                  onClick={onSwitchToLogin}
                >
                  ¿Ya tienes cuenta? Inicia sesión
                </button>
                <div>
                  <button 
                    type="button" 
                    className="btn btn-secondary me-2" 
                    onClick={onClose}
                  >
                    Cancelar
                  </button>
                  <button 
                    type="submit" 
                    className="btn btn-primary"
                    disabled={loading}
                  >
                    {loading ? 'Registrando...' : 'Registrarse'}
                  </button>
                </div>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}

export default RegisterModal
