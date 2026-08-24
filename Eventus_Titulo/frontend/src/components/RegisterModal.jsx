import { useState } from 'react'
import { useAuth } from '../context/AuthContext'
import OrganizerFormModal from './OrganizerFormModal'
import { useMountTransition } from '../hooks/useMountTransition'
import Modal from '../ui/Modal'
import Button from '../ui/Button'
import Field from '../ui/Field'
import Card, { CardBody, CardTitle } from '../ui/Card'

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

    /*
     * `password_confirm` se descarta a propósito: es una comprobación del
     * formulario, no un dato de la cuenta, y el backend no lo espera. Se nombra
     * con guion bajo para que el linter no lo lea como un olvido.
     */
    const { password_confirm: _noSeEnvia, is_organizer, ...userData } = formData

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
      <Modal size="sm" className="overlay-anim-enter">
        <div className="text-center py-3">
          <i
            className="bi bi-check-circle-fill d-block mb-3"
            style={{ fontSize: '3rem', color: 'var(--ev-success)' }}
            aria-hidden="true"
          />
          <h5>¡Registro exitoso!</h5>
          <p className="mb-0">Tu cuenta se creó correctamente. En un momento te llevamos al inicio de sesión…</p>
        </div>
      </Modal>
    )
  }

  return (
    <Modal
      title="Crear tu cuenta en Eventus"
      size="lg"
      onClose={onClose}
      className={isOpen ? 'overlay-anim-enter' : 'overlay-anim-exit'}
      footer={
        <div className="d-flex justify-content-between align-items-center w-100 gap-2 flex-wrap">
          <Button variant="ghost" size="sm" type="button" onClick={onSwitchToLogin}>
            ¿Ya tienes cuenta? Inicia sesión
          </Button>
          <div className="d-flex gap-2 ms-auto">
            <Button variant="ghost" type="button" onClick={onClose}>
              Cancelar
            </Button>
            <Button variant="accent" type="submit" form="form-registro" loading={loading}>
              {loading ? 'Registrando…' : 'Registrarse'}
            </Button>
          </div>
        </div>
      }
    >
      <form id="form-registro" onSubmit={handleSubmit}>
        {error && (
          <div className="alert alert-danger" role="alert">
            {error}
          </div>
        )}

        <Card className="mb-3">
          <CardBody>
            <CardTitle as="h3">Datos personales</CardTitle>
            <div className="row">
              <div className="col-md-6">
                <Field
                  label="Nombre"
                  name="first_name"
                  value={formData.first_name}
                  onChange={handleChange}
                  autoComplete="given-name"
                  requerido
                />
              </div>
              <div className="col-md-6">
                <Field
                  label="Apellido"
                  name="last_name"
                  value={formData.last_name}
                  onChange={handleChange}
                  autoComplete="family-name"
                  requerido
                />
              </div>
            </div>
            <Field
              label="Usuario"
              name="username"
              value={formData.username}
              onChange={handleChange}
              autoComplete="username"
              requerido
              ayuda="Nombre único para identificarte en la plataforma"
            />
          </CardBody>
        </Card>

        <Card className="mb-3">
          <CardBody>
            <CardTitle as="h3">Contacto</CardTitle>
            <Field
              label="Email"
              type="email"
              name="email"
              value={formData.email}
              onChange={handleChange}
              autoComplete="email"
              requerido
              ayuda="Con este email inicias sesión, no con el usuario"
            />
            {/*
              El RUT valida formato y dígito verificador en el propio componente,
              y el error va por `error` de `Field`, que lo asocia al input con
              `aria-describedby`. Antes era un `invalid-feedback` de Bootstrap:
              se veía en rojo pero no lo anunciaba un lector de pantalla.

              La ayuda dice el formato exacto porque el backend lo exige
              (`schemas/user.py`) y un RUT mal puntuado devuelve 422.
            */}
            <Field
              label="RUT"
              name="rut"
              value={formData.rut}
              onChange={handleChange}
              placeholder="12.345.678-9"
              maxLength={12}
              requerido
              error={rutError || undefined}
              ayuda={
                !rutError && formData.rut
                  ? 'RUT válido'
                  : 'Con puntos y guion, como 12.345.678-9'
              }
            />
            <Field
              label="Teléfono"
              type="tel"
              name="phone"
              value={formData.phone}
              onChange={handleChange}
              autoComplete="tel"
              placeholder="+56 9 XXXX XXXX"
              ayuda="Opcional"
            />
          </CardBody>
        </Card>

        <Card className="mb-3">
          <CardBody>
            <CardTitle as="h3">Contraseña</CardTitle>
            <div className="row">
              <div className="col-md-6">
                <Field
                  label="Contraseña"
                  type="password"
                  name="password"
                  value={formData.password}
                  onChange={handleChange}
                  autoComplete="new-password"
                  minLength={8}
                  requerido
                  ayuda="Mínimo 8 caracteres"
                />
              </div>
              <div className="col-md-6">
                <Field
                  label="Repetir contraseña"
                  type="password"
                  name="password_confirm"
                  value={formData.password_confirm}
                  onChange={handleChange}
                  autoComplete="new-password"
                  requerido
                  error={
                    formData.password_confirm && formData.password !== formData.password_confirm
                      ? 'Las dos contraseñas no coinciden'
                      : undefined
                  }
                />
              </div>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <label className="ev-field__label d-flex align-items-start gap-2" htmlFor="is_organizer">
              <input
                className="mt-1"
                type="checkbox"
                id="is_organizer"
                name="is_organizer"
                checked={formData.is_organizer}
                onChange={handleChange}
              />
              <span>
                <strong>Quiero organizar eventos</strong>
                {/*
                  Este texto decía «Los organizadores pueden crear y gestionar
                  eventos en la plataforma», y desde el guard de acreditación del
                  23 de agosto de 2026 **es falso**: marcar la casilla no da
                  permiso para publicar, hace falta que un administrador acredite
                  la cuenta.

                  Es el mismo texto engañoso que había en OrganizerFormModal.
                  Prometer un permiso que no se va a dar garantiza que la persona
                  intente publicar, reciba un 403 y crea que la app está rota.
                */}
                <span className="ev-field__ayuda d-block">
                  Te pediremos los datos de tu organización. Tu cuenta queda
                  pendiente de acreditación, y podrás publicar cuando la revisemos.
                </span>
              </span>
            </label>
          </CardBody>
        </Card>
      </form>
    </Modal>
  )
}

export default RegisterModal
