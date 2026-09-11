import { useState } from 'react'

import { Button } from '../ui'
import { correoValido } from './correo'
import { telefonoValido, tieneNombre } from './contacto'

/**
 * Editar mis datos: nombre, apellido, teléfono y correo.
 *
 * ------------------------------------------------------------------------
 * Por qué esta pantalla llega ahora y no antes
 * ------------------------------------------------------------------------
 * `PUT /api/users/me` existe desde el primer día y **no tenía puerta**: el botón
 * «Editar mis datos» del perfil estaba puesto desde que se portó la pantalla y
 * nunca tuvo `onClick`. Es el mismo caso que «Cambiar contraseña» antes del 10
 * de septiembre — API sin pantalla — y se arregla igual, con la misma forma.
 *
 * ------------------------------------------------------------------------
 * Se manda lo que cambió, no el formulario entero
 * ------------------------------------------------------------------------
 * El servidor usa `exclude_unset`, así que un campo ausente se deja como estaba y
 * un campo presente se escribe. Mandar los cuatro siempre funcionaría, pero
 * convierte «no toqué el correo» en «escribe otra vez el mismo correo», y eso
 * **baja `email_verified`** por un cambio que no existió. Aquí se compara contra
 * lo que había y solo viaja la diferencia.
 *
 * El teléfono es el único que se puede vaciar a propósito, y entonces viaja como
 * `null`: es «bórralo», que no es lo mismo que no mandarlo.
 *
 * ------------------------------------------------------------------------
 * Cambiar el correo tiene consecuencia, y se dice antes de pulsar
 * ------------------------------------------------------------------------
 * La cuenta deja de estar verificada, porque `email_verified` significa «alguien
 * demostró que abre este buzón» y el buzón pasó a ser otro. Misma doctrina que
 * el cierre de sesión al cambiar la contraseña: la consecuencia se avisa
 * **antes**, porque descubrirla después se parece demasiado a un fallo.
 *
 * El aviso aparece solo cuando el correo está de verdad tocado. Un aviso
 * permanente debajo de un campo es ruido, y el ruido se deja de leer justo antes
 * de la vez que importaba.
 */
const EditarDatos = ({ usuario, onGuardar, onCerrar, error, guardando = false }) => {
  const [nombre, setNombre] = useState(usuario?.first_name ?? '')
  const [apellido, setApellido] = useState(usuario?.last_name ?? '')
  const [telefono, setTelefono] = useState(usuario?.phone ?? '')
  const [correo, setCorreo] = useState(usuario?.email ?? '')

  const limpio = (v) => String(v ?? '').trim()

  // El teléfono es opcional: vacío es válido —significa «no doy ninguno»— y solo
  // se exige forma cuando hay algo escrito.
  const telefonoVacio = limpio(telefono) === ''
  const nombreOk = tieneNombre(nombre)
  const apellidoOk = tieneNombre(apellido)
  const telefonoOk = telefonoVacio || telefonoValido(telefono)
  const correoOk = correoValido(correo)

  const cambios = {}
  if (limpio(nombre) !== limpio(usuario?.first_name)) cambios.first_name = limpio(nombre)
  if (limpio(apellido) !== limpio(usuario?.last_name)) cambios.last_name = limpio(apellido)
  if (limpio(correo) !== limpio(usuario?.email)) cambios.email = limpio(correo)
  if (limpio(telefono) !== limpio(usuario?.phone)) {
    cambios.phone = telefonoVacio ? null : limpio(telefono)
  }

  const hayCambios = Object.keys(cambios).length > 0
  const valido = nombreOk && apellidoOk && telefonoOk && correoOk
  const puede = hayCambios && valido && !guardando

  /** El pie de un campo: solo habla cuando hay algo escrito y está mal. */
  const pie = (valor, ok, mal) =>
    limpio(valor) !== '' && !ok ? (
      <span className="ev-entrar__ayuda-campo ev-entrar__ayuda-campo--mal">{mal}</span>
    ) : null

  return (
    <>
      <div className="va__ficha-cabecera">
        <div>
          <h2 className="va__ficha-titulo">Editar mis datos</h2>
        </div>
        <button
          type="button"
          className="va__ficha-cerrar"
          onClick={onCerrar}
          aria-label="Cerrar"
        >
          <i className="bi bi-x-lg" aria-hidden="true" />
        </button>
      </div>

      <form
        className="va__ficha-cuerpo ev-entrar"
        onSubmit={(e) => {
          e.preventDefault()
          if (puede) onGuardar?.(cambios)
        }}
      >
        {/* El usuario no se edita y se dice por qué: es con lo que se entra, y
            cambiarlo a mitad de sesión dejaría a la persona sin saber con qué
            vuelve mañana. No es un campo que falte, es uno que no va. */}
        <p className="ev-crear__ayuda">
          Tu nombre de usuario (<strong>{usuario?.username}</strong>) no se cambia:
          es con lo que entras.
        </p>

        <label className="ev-punto__campo">
          <span className="ev-entrar__etiqueta">Nombre</span>
          <input
            type="text"
            value={nombre}
            autoComplete="given-name"
            maxLength={50}
            onChange={(e) => setNombre(e.target.value)}
          />
          {pie(nombre, nombreOk, 'Escribe tu nombre.')}
        </label>

        <label className="ev-punto__campo">
          <span className="ev-entrar__etiqueta">Apellido</span>
          <input
            type="text"
            value={apellido}
            autoComplete="family-name"
            maxLength={50}
            onChange={(e) => setApellido(e.target.value)}
          />
          {pie(apellido, apellidoOk, 'Escribe tu apellido.')}
        </label>

        <label className="ev-punto__campo">
          <span className="ev-entrar__etiqueta">Teléfono</span>
          <input
            type="tel"
            value={telefono}
            autoComplete="tel"
            maxLength={15}
            placeholder="+56 9 1234 5678"
            onChange={(e) => setTelefono(e.target.value)}
          />
          {telefonoVacio ? (
            <span className="ev-entrar__ayuda-campo">Opcional. Déjalo vacío si prefieres.</span>
          ) : (
            pie(telefono, telefonoOk, 'Un teléfono chileno son nueve dígitos.')
          )}
        </label>

        <label className="ev-punto__campo">
          <span className="ev-entrar__etiqueta">Correo</span>
          <input
            type="email"
            value={correo}
            autoComplete="email"
            maxLength={254}
            onChange={(e) => setCorreo(e.target.value)}
          />
          {pie(correo, correoOk, 'Ese correo no tiene forma de correo.')}
        </label>

        {'email' in cambios && correoOk && (
          <p className="ev-crear__ayuda">
            Al cambiar el correo tu cuenta <strong>deja de estar verificada</strong>,
            porque la verificación era del buzón anterior.
          </p>
        )}

        {/* El mismo aviso con el que `Entrar.jsx` y `CambiarClave.jsx` dan la cara
            cuando el servidor dice que no: recuadro, icono y `role="alert"`. */}
        {error && (
          <p className="ev-resenas__aviso ev-entrar__falta" role="alert">
            <i className="bi bi-exclamation-triangle-fill" aria-hidden="true" />
            <span>{error}</span>
          </p>
        )}

        <Button variant="primary" icon="check-lg" block disabled={!puede} type="submit">
          {guardando ? 'Guardando…' : hayCambios ? 'Guardar cambios' : 'Sin cambios'}
        </Button>
      </form>
    </>
  )
}

export default EditarDatos
