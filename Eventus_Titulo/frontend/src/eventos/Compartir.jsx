import { useEffect, useState } from 'react'

import MenuFlotante from '../ui/MenuFlotante'
import { enlaceDelEvento } from './enlaces'

/**
 * Compartir un evento.
 *
 * Híbrido a propósito. Donde el navegador trae `navigator.share` —los celulares,
 * que es donde de verdad se comparte— se abre la hoja del sistema: es la única
 * vía a Instagram y a WhatsApp con un toque, y no obliga a mantener ningún
 * enlace. Donde no la trae —el Firefox de escritorio con el que se revisa este
 * prototipo— cae a una hilera de iconos propia.
 *
 * **No pide cuenta**, y es la única acción de la tarjeta que no la pide. Las
 * demás —guardar, me gusta, avisar de que vas, cómo llegar— actúan sobre tu
 * cuenta; esta actúa sobre alguien que todavía no está en Eventus. Quien reciba
 * el enlace puede ver la ficha sin registrarse, que es la decisión del
 * 29-07-2026, así que exigir sesión para mandarlo cerraría la puerta justo por
 * donde entra gente nueva. Tampoco escribe ningún dato: no hay nada que
 * proteger.
 */

const textoDeCompartir = (evento) => `${evento.name} — ${evento.location}`

/**
 * Instagram va el primero y es un caso aparte: **no existe ninguna URL que abra
 * su publicador con contenido puesto**. Lo único que se puede hacer de verdad
 * por web es dejar el enlace copiado para pegarlo en la historia, así que eso
 * es lo que hace, y el menú lo dice en vez de fingir que abrió algo.
 *
 * En celular esta hilera ni llega a verse: allí manda la hoja del sistema, que
 * sí abre Instagram de verdad si está instalado.
 */
const REDES = [
  { id: 'instagram', nombre: 'Instagram', icono: 'instagram', copia: true },
  {
    id: 'whatsapp',
    nombre: 'WhatsApp',
    icono: 'whatsapp',
    enlace: (url, texto) => `https://wa.me/?text=${encodeURIComponent(`${texto} ${url}`)}`,
  },
  {
    id: 'x',
    nombre: 'X',
    icono: 'twitter-x',
    enlace: (url, texto) =>
      `https://x.com/intent/post?text=${encodeURIComponent(texto)}&url=${encodeURIComponent(url)}`,
  },
  { id: 'copiar', nombre: 'Copiar enlace', icono: 'link-45deg', copia: true },
]

/*
 * `alInicio`: el menú se abre hacia dentro desde el borde izquierdo del botón, en
 * vez de centrado sobre él. Hace falta en el pie de la ficha, donde el botón va
 * pegado al borde: centrado, la mitad del menú quedaba fuera de la ficha y su
 * `overflow: hidden` se llevaba la primera opción, que es Instagram.
 */
const Compartir = ({ evento, size, alInicio = false }) => {
  // Qué se acaba de copiar, para saber qué acuse enseñar: el de Instagram dice
  // dónde pegarlo, que es la mitad de la utilidad.
  const [copiado, setCopiado] = useState(null)

  const url = enlaceDelEvento(evento)
  const texto = textoDeCompartir(evento)

  // El acuse se borra solo: es un aviso de que pasó algo, no un estado.
  useEffect(() => {
    if (!copiado) return undefined
    const t = setTimeout(() => setCopiado(null), 2600)
    return () => clearTimeout(t)
  }, [copiado])

  /** Devuelve `true` cuando la hoja del sistema se hizo cargo. */
  const intentarNativo = async () => {
    if (typeof navigator.share !== 'function') return false
    try {
      await navigator.share({ title: evento.name, text: texto, url })
      return true
    } catch (error) {
      // Cerrar la hoja del sistema no es un fallo: el usuario ya dijo que no, y
      // abrirle la hilera detrás sería insistir. Cualquier otro error sí cae al
      // menú propio.
      return error?.name === 'AbortError'
    }
  }

  const copiar = async (red) => {
    try {
      await navigator.clipboard.writeText(url)
      setCopiado(red.id)
    } catch {
      // Sin portapapeles no se finge que funcionó.
      setCopiado(null)
    }
  }

  return (
    <MenuFlotante
      icono="share"
      etiqueta="Compartir el evento"
      size={size}
      className={alInicio ? 'ev-menuf--al-inicio' : ''}
      alPulsar={intentarNativo}
    >
      {({ cerrar }) => (
        <>
          <div className="ev-menuf__fila">
            {REDES.map((red, i) =>
              red.copia ? (
                /* Copiar no cierra el menú: si se cerrara, el acuse se iría con
                   él y no quedaría ni rastro de que pasó algo. */
                <button
                  key={red.id}
                  type="button"
                  className="ev-menuf__icono"
                  role="menuitem"
                  style={{ '--_i': i }}
                  onClick={() => copiar(red)}
                  aria-label={red.nombre}
                  title={red.nombre}
                >
                  <i
                    className={`bi bi-${copiado === red.id ? 'check2' : red.icono}`}
                    aria-hidden="true"
                  />
                </button>
              ) : (
                <a
                  key={red.id}
                  className="ev-menuf__icono"
                  role="menuitem"
                  style={{ '--_i': i }}
                  href={red.enlace(url, texto)}
                  target="_blank"
                  rel="noreferrer"
                  onClick={cerrar}
                  aria-label={red.nombre}
                  title={red.nombre}
                >
                  <i className={`bi bi-${red.icono}`} aria-hidden="true" />
                </a>
              ),
            )}
          </div>

          {copiado && (
            <p className="ev-menuf__acuse" role="status">
              {copiado === 'instagram' ? 'Copiado, pégalo en tu historia' : 'Enlace copiado'}
            </p>
          )}
        </>
      )}
    </MenuFlotante>
  )
}

export default Compartir
