import { useState } from 'react'
import { useAuth } from '../context/AuthContext'
import Modal from '../ui/Modal'
import Button from '../ui/Button'
import Field from '../ui/Field'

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
    <Modal
      title="Convertirme en organizador"
      size="sm"
      onClose={onClose}
      className="overlay-anim-enter"
      footer={
        <>
          <Button variant="ghost" size="sm" type="button" onClick={onClose} disabled={loading}>
            {registrationData ? 'Omitir por ahora' : 'Cancelar'}
          </Button>
          <Button size="sm" type="submit" form="form-organizador" icon="star" loading={loading}>
            {loading ? 'Procesando…' : 'Confirmar'}
          </Button>
        </>
      }
    >
      <form id="form-organizador" onSubmit={handleSubmit}>
        {error && (
          <div className="alert alert-danger py-2 small" role="alert">
            <i className="bi bi-exclamation-triangle me-2" aria-hidden="true" />
            {error}
          </div>
        )}

        <Field
          label="Nombre de la organización"
          name="organization_name"
          value={formData.organization_name}
          onChange={handleChange}
          placeholder="Ej: Festival Santiago, Colectivo Artes Vivas…"
          minLength={3}
          requerido
        />

        <Field
          label="Tipo de organización"
          as="select"
          name="organization_type"
          value={formData.organization_type}
          onChange={handleChange}
          requerido
        >
          <option value="">Selecciona un tipo…</option>
          {ORGANIZATION_TYPES.map((t) => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </Field>

        <Field
          label="Descripción"
          as="textarea"
          name="organization_description"
          value={formData.organization_description}
          onChange={handleChange}
          rows={3}
          placeholder="Qué tipo de eventos organizas, tu experiencia…"
          minLength={20}
          requerido
          error={
            formData.organization_description.length > 0 && formData.organization_description.length < 20
              ? `Faltan ${20 - formData.organization_description.length} caracteres (mínimo 20)`
              : undefined
          }
          ayuda={`${formData.organization_description.length} caracteres`}
        />

        <Field
          label="Sitio web o red social"
          type="url"
          name="organization_website"
          value={formData.organization_website}
          onChange={handleChange}
          placeholder="https://tusitio.cl"
          ayuda="Opcional, pero ayuda a que te acrediten antes"
        />

        {/*
          Este texto decía «Podrás crear, editar y eliminar tus propios eventos
          una vez confirmado», y desde el 23 de agosto de 2026 **es falso**:
          rellenar este formulario ya no da permiso para publicar, porque
          `require_organizador_acreditado` exige además que un administrador
          acredite la cuenta.

          Prometer un permiso que no se va a dar es peor que no prometer nada:
          quien lo lea va a intentar publicar, va a recibir un 403, y va a creer
          que la aplicación está rota.
        */}
        <div className="alert alert-info py-2 mb-0 small">
          <i className="bi bi-info-circle me-1" aria-hidden="true" />
          Al enviarlo, tu cuenta queda <strong>pendiente de acreditación</strong>. Cuando
          revisemos los datos de tu organización podrás <strong>publicar tus propios
          eventos</strong>.
        </div>
      </form>
    </Modal>
  )
}

export default OrganizerFormModal
