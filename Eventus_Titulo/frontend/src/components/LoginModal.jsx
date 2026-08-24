import { useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { useMountTransition } from '../hooks/useMountTransition'
import Modal from '../ui/Modal'
import Button from '../ui/Button'
import Field from '../ui/Field'

const LoginModal = ({ isOpen, onClose, onSwitchToRegister }) => {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const shouldRender = useMountTransition(isOpen, 200)

  const { login } = useAuth()

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError('')

    const result = await login(email, password)

    if (result.success) {
      onClose()
      setEmail('')
      setPassword('')
    } else {
      setError(result.error)
    }

    setLoading(false)
  }

  if (!shouldRender) return null

  return (
    /*
     * `useMountTransition` se conserva y la clase de salida se pasa por
     * `className`: `ui/Modal` trae su propia animación de entrada pero no de
     * salida, así que sin esto el modal desaparecería de golpe.
     *
     * Lo que aporta `Modal` y este archivo no tenía: cierre con Escape, foco
     * atrapado en el diálogo, foco devuelto a quien lo abrió, fondo sin scroll y
     * los roles ARIA. Estaba repetido a medias en los nueve modales.
     */
    <Modal
      title="Iniciar sesión"
      onClose={onClose}
      className={isOpen ? 'overlay-anim-enter' : 'overlay-anim-exit'}
    >
      <form onSubmit={handleSubmit}>
        {error && (
          <div className="alert alert-danger" role="alert">
            {error}
          </div>
        )}

        {/*
          El error del formulario va también en el campo del email.

          Es donde el backend lo devuelve —«Credenciales incorrectas»— y donde
          `Field` lo asocia al input con `aria-describedby` y `aria-invalid`, así
          que un lector de pantalla lo anuncia al llegar al campo. Con solo la
          alerta de arriba, quien navega con teclado se enteraba del fallo y
          después llegaba a un campo que no decía nada.
        */}
        <Field
          label="Email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="tu@email.com"
          autoComplete="email"
          requerido
          error={error || undefined}
        />

        <Field
          label="Contraseña"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          requerido
        />
        <div className="d-flex justify-content-between align-items-center gap-2 mt-4 flex-wrap">
          <Button variant="ghost" size="sm" type="button" onClick={onSwitchToRegister}>
            ¿No tienes cuenta? Regístrate
          </Button>
          <div className="d-flex gap-2 ms-auto">
            <Button variant="ghost" type="button" onClick={onClose}>
              Cancelar
            </Button>
            {/* `loading` pinta el isotipo animado y deja el botón inerte, así
                que no hace falta ni el ternario del texto ni `disabled`. */}
            <Button type="submit" loading={loading}>
              {loading ? 'Iniciando…' : 'Iniciar sesión'}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  )
}

export default LoginModal
