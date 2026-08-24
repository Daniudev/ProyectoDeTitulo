import { useId } from 'react'

/**
 * Etiqueta + control + mensaje de error.
 *
 * Hoy este bloque está repetido a mano en los seis formularios de la app, cada
 * uno con su propio markup y sin asociar el error al input. Aquí el vínculo
 * con `aria-describedby` y `aria-invalid` viene de serie, así que un lector de
 * pantalla anuncia el error al llegar al campo.
 *
 * `as` permite input, textarea o select sin duplicar el componente.
 */
const Field = ({
  label,
  error,
  ayuda,
  requerido = false,
  as = 'input',
  children,
  className = '',
  id: idExterno,
  ...props
}) => {
  const idAuto = useId()
  const id = idExterno ?? idAuto
  const idError = `${id}-error`
  const idAyuda = `${id}-ayuda`

  const Control = as
  const descrito = [error ? idError : null, ayuda ? idAyuda : null].filter(Boolean).join(' ')

  return (
    <div className={['ev-field', error ? 'ev-field--error' : '', className].filter(Boolean).join(' ')}>
      {label && (
        <label className="ev-field__label" htmlFor={id}>
          {label}
          {requerido && (
            <>
              <span className="ev-field__requerido" aria-hidden="true">
                *
              </span>
              <span className="ev-sr-only">(obligatorio)</span>
            </>
          )}
        </label>
      )}

      <Control
        id={id}
        className="ev-field__control"
        required={requerido || undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={descrito || undefined}
        {...props}
      >
        {children}
      </Control>

      {ayuda && !error && (
        <span className="ev-field__ayuda" id={idAyuda}>
          {ayuda}
        </span>
      )}

      {error && (
        <span className="ev-field__error" id={idError} role="alert">
          <i className="bi bi-exclamation-circle-fill" aria-hidden="true" />
          {error}
        </span>
      )}
    </div>
  )
}

export default Field
