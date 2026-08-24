import { useId, useRef } from 'react'

import usePasador from './usePasador'

/**
 * Carrusel de imágenes de un evento.
 *
 * El mecanismo de pasar láminas —scroll-snap del navegador, lámina activa
 * deducida del scroll— vive en `usePasador`, porque lo comparte con el carrusel
 * de eventos de las sugerencias. Aquí queda lo propio de las imágenes.
 *
 * Con una sola imagen no se dibujan ni flechas ni puntos: un carrusel de un
 * elemento con controles miente sobre lo que hay.
 *
 * Cada imagen tiene su propio respaldo: si una falla, cae al placeholder sin
 * arrastrar a las demás. Es el fallo que dejaba el modal de detalle en blanco.
 */
const Carrusel = ({
  imagenes = [],
  alt = '',
  fallback = '/placeholder-event.svg',
  aspecto = '16 / 9',
  className = '',
}) => {
  const pistaRef = useRef(null)
  const idBase = useId()

  // Sin imágenes, el placeholder es el contenido, no un error.
  const laminas = imagenes.length > 0 ? imagenes : [fallback]
  const { activa, varias, irA, anterior, siguiente, alTeclear, enElPrimero, enElUltimo } =
    usePasador(pistaRef, laminas.length)

  return (
    <div
      className={['ev-carrusel', varias ? '' : 'ev-carrusel--sola', className]
        .filter(Boolean)
        .join(' ')}
      style={{ '--_aspecto': aspecto }}
      role={varias ? 'group' : undefined}
      aria-roledescription={varias ? 'carrusel' : undefined}
      aria-label={varias ? `${alt || 'Imágenes'}: ${laminas.length} imágenes` : undefined}
    >
      <div
        className="ev-carrusel__pista"
        ref={pistaRef}
        tabIndex={varias ? 0 : undefined}
        onKeyDown={alTeclear}
      >
        {laminas.map((src, i) => (
          <div className="ev-carrusel__lamina" key={`${idBase}-${i}`}>
            <img
              src={src}
              alt={varias ? `${alt} (${i + 1} de ${laminas.length})` : alt}
              loading={i === 0 ? 'eager' : 'lazy'}
              draggable={false}
              onError={(e) => {
                // Una vez y no más: si el propio placeholder falla, no se
                // entra en un bucle de errores.
                e.currentTarget.onerror = null
                e.currentTarget.src = fallback
              }}
            />
          </div>
        ))}
      </div>

      {varias && (
        <>
          <button
            type="button"
            className="ev-carrusel__flecha ev-carrusel__flecha--izq"
            onClick={anterior}
            disabled={enElPrimero}
            aria-label="Imagen anterior"
          >
            <i className="bi bi-chevron-left" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="ev-carrusel__flecha ev-carrusel__flecha--der"
            onClick={siguiente}
            disabled={enElUltimo}
            aria-label="Imagen siguiente"
          >
            <i className="bi bi-chevron-right" aria-hidden="true" />
          </button>

          <div className="ev-carrusel__puntos">
            {laminas.map((_, i) => (
              <button
                type="button"
                key={`${idBase}-punto-${i}`}
                className={`ev-carrusel__punto${i === activa ? ' ev-carrusel__punto--activo' : ''}`}
                onClick={(e) => irA(i, e)}
                aria-label={`Ir a la imagen ${i + 1}`}
                aria-current={i === activa || undefined}
              />
            ))}
          </div>

          <span className="ev-carrusel__contador" aria-hidden="true">
            {activa + 1}/{laminas.length}
          </span>
        </>
      )}
    </div>
  )
}

export default Carrusel
