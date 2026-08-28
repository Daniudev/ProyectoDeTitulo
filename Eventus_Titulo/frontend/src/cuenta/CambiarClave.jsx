import { useState } from 'react'

import { Button } from '../ui'
import { CONDICIONES_ENUMERADAS, claveValida, queLeFaltaALaClave } from './clave'

/**
 * Cambiar la propia contraseña.
 *
 * ------------------------------------------------------------------------
 * Por qué esta pantalla no venía del prototipo
 * ------------------------------------------------------------------------
 * Porque allí no había backend que la sostuviera. Aquí sí desde el 24 de agosto
 * de 2026, y hasta hoy era una de las cuatro cosas que existían **en la API y no
 * en pantalla** — se podía cambiar la contraseña llamando a `POST
 * /api/users/me/password` a mano, y de ninguna otra forma.
 *
 * ------------------------------------------------------------------------
 * Cambiar la contraseña **te echa**, y se avisa antes de pulsar
 * ------------------------------------------------------------------------
 * El servidor invalida todas las sesiones abiertas, incluida la que hace el
 * cambio: el token lleva su instante de emisión, la cuenta lleva el del último
 * cambio, y cualquiera anterior se rechaza.
 *
 * Es incómodo a propósito —es la única forma de que cambiar la contraseña sirva
 * para echar a alguien de una sesión que no controlas— y por eso se dice **antes**
 * y no después. Descubrir que te han cerrado la sesión sin haberlo pedido se
 * parece demasiado a un fallo.
 */
const CambiarClave = ({ onCambiar, onCerrar, error, cambiando = false }) => {
  const [actual, setActual] = useState('')
  const [nueva, setNueva] = useState('')
  const [repetida, setRepetida] = useState('')

  const coinciden = nueva.length > 0 && nueva === repetida
  /*
   * Las mismas cinco condiciones que al crear la cuenta, y **tienen que ser las
   * mismas**: si aquí se pidiera menos, se podría rebajar una contraseña buena
   * cambiándola. El servidor las valida igual en `CambioContrasena.validar_nueva`;
   * se comprueban aquí para no gastar una ida y vuelta en decir algo que se sabe
   * antes de salir, y para poder enseñar cuál falta mientras se escribe.
   */
  const fuerte = claveValida(nueva)
  const puede = actual.length > 0 && fuerte && coinciden && !cambiando

  return (
    <>
      <div className="va__ficha-cabecera">
        <div>
          <h2 className="va__ficha-titulo">Cambiar tu contraseña</h2>
          <p className="va__ficha-lugar">Vas a tener que volver a entrar</p>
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
        className="va__ficha-cuerpo ev-perfil__cuerpo"
        onSubmit={(e) => {
          e.preventDefault()
          if (puede) onCambiar?.(actual, nueva)
        }}
      >
        <p className="ev-crear__ayuda">
          Al cambiarla se cierran <strong>todas</strong> las sesiones abiertas,
          también esta. Es lo que hace que sirva para echar a alguien de un
          dispositivo que ya no tienes.
        </p>

        <label className="ad-campo">
          <span>Tu contraseña actual</span>
          <input
            type="password"
            value={actual}
            autoComplete="current-password"
            onChange={(e) => setActual(e.target.value)}
          />
        </label>

        <label className="ad-campo">
          <span>La nueva</span>
          <input
            type="password"
            value={nueva}
            autoComplete="new-password"
            onChange={(e) => setNueva(e.target.value)}
          />
          {/* Antes decía «faltan tres caracteres», porque la única regla era el
              largo. Ahora son cinco y se enseñan enteras: contar caracteres que
              faltan sirve cuando falta una cosa, y desorienta cuando faltan tres. */}
          <span className="ad-campo__pie">
            {nueva.length === 0
              ? `La contraseña necesita ${CONDICIONES_ENUMERADAS}.`
              : (queLeFaltaALaClave(nueva) ?? 'Sirve.')}
          </span>
        </label>

        <label className="ad-campo">
          <span>La nueva otra vez</span>
          <input
            type="password"
            value={repetida}
            autoComplete="new-password"
            onChange={(e) => setRepetida(e.target.value)}
          />
          {/*
            Se pide dos veces porque no se puede leer lo que se escribe. Y el aviso
            de que no coinciden aparece **mientras** se escribe y no al enviar: al
            enviar ya se perdió el tiempo de escribirla entera.
          */}
          <span className="ad-campo__pie">
            {repetida.length === 0
              ? 'Para asegurarnos de que no hay una errata.'
              : coinciden
                ? 'Coinciden.'
                : 'No coinciden.'}
          </span>
        </label>

        {error && (
          <p className="ad-entrada__error" role="alert">
            <i className="bi bi-exclamation-circle" aria-hidden="true" /> {error}
          </p>
        )}

        <Button variant="primary" icon="shield-lock" block disabled={!puede} type="submit">
          {cambiando ? 'Cambiando…' : 'Cambiar y cerrar sesión'}
        </Button>
      </form>
    </>
  )
}

export default CambiarClave
