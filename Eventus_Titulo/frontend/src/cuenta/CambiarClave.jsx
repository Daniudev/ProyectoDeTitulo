import { useState } from 'react'

import { Button } from '../ui'
import { CONDICIONES_ENUMERADAS, REQUISITOS_CLAVE, claveValida } from './clave'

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
 *
 * ------------------------------------------------------------------------
 * Viste como los demás formularios de la app, no como el panel
 * ------------------------------------------------------------------------
 * Nació con las clases `ad-campo`, que son las del panel del equipo. El panel es
 * una entrada aparte que **no carga `eventos.css`** a propósito, y por eso
 * `admin.css` se define sus propios campos; esta pantalla, en cambio, vive
 * dentro de la app y sí lo carga. Heredaba la tipografía y los recuadros del
 * panel estando rodeada de la app, y se notaba.
 *
 * Ahora usa lo mismo que `Entrar.jsx`: `ev-entrar` de contenedor,
 * `ev-punto__campo` por campo, `ev-entrar__etiqueta` de rótulo y
 * `ev-entrar__ayuda-campo` para la letra pequeña. Ni una regla de CSS nueva —el
 * problema era el juego de clases, no que faltara estilo.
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
          <h2 className="va__ficha-titulo">Cambiar contraseña</h2>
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
          if (puede) onCambiar?.(actual, nueva)
        }}
      >
        <p className="ev-crear__ayuda">
          Al cambiarla se cierran <strong>todas</strong> las sesiones abiertas,
          también esta.
        </p>

        <label className="ev-punto__campo">
          <span className="ev-entrar__etiqueta">Tu contraseña actual</span>
          <input
            type="password"
            value={actual}
            autoComplete="current-password"
            onChange={(e) => setActual(e.target.value)}
          />
        </label>

        <label className="ev-punto__campo">
          <span className="ev-entrar__etiqueta">La nueva</span>
          <input
            type="password"
            value={nueva}
            autoComplete="new-password"
            onChange={(e) => setNueva(e.target.value)}
          />
          {/*
            Las cinco condiciones marcándose mientras se escribe, igual que al
            crear la cuenta. Antes eran una frase que decía cuál faltaba; se
            cambian por la lista porque **son la misma exigencia y tienen que
            enseñarse igual**, y porque una lista que se va poniendo en verde
            dice cuánto queda, que una frase no.

            Salen las dos de `REQUISITOS_CLAVE`, así que no pueden contradecirse
            ni desincronizarse con el servidor.
          */}
          {nueva.length > 0 ? (
            <ul className="ev-entrar__requisitos">
              {REQUISITOS_CLAVE.map((requisito) => {
                const cumple = requisito.cumple(nueva)
                return (
                  <li
                    key={requisito.clave}
                    className={`ev-entrar__requisito${cumple ? ' ev-entrar__requisito--ok' : ''}`}
                  >
                    <i
                      className={`bi bi-${cumple ? 'check-circle-fill' : 'circle'}`}
                      aria-hidden="true"
                    />
                    <span>{requisito.texto}</span>
                  </li>
                )
              })}
            </ul>
          ) : (
            <span className="ev-entrar__ayuda-campo">
              La contraseña necesita {CONDICIONES_ENUMERADAS}.
            </span>
          )}
        </label>

        <label className="ev-punto__campo">
          <span className="ev-entrar__etiqueta">La nueva otra vez</span>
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

            Vacío no dice nada —ni el pie ni el rojo—: un campo que no se ha tocado
            no tiene todavía nada que corregir, y una línea de texto reservando su
            hueco debajo de cada campo es ruido por campo.
          */}
          {repetida.length > 0 && (
            <span
              className={`ev-entrar__ayuda-campo${coinciden ? '' : ' ev-entrar__ayuda-campo--mal'}`}
            >
              {coinciden ? 'Coinciden.' : 'No coinciden.'}
            </span>
          )}
        </label>

        {/* El mismo aviso con el que `Entrar.jsx` da la cara cuando el servidor
            dice que no: recuadro, icono y `role="alert"`. */}
        {error && (
          <p className="ev-resenas__aviso ev-entrar__falta" role="alert">
            <i className="bi bi-exclamation-triangle-fill" aria-hidden="true" />
            <span>{error}</span>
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
