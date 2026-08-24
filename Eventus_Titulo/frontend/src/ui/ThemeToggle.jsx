const OPCIONES = [
  { valor: 'light', icono: 'sun-fill', etiqueta: 'Tema claro' },
  { valor: 'dark', icono: 'moon-stars-fill', etiqueta: 'Tema oscuro' },
  { valor: 'system', icono: 'circle-half', etiqueta: 'Seguir al sistema' },
]

const siguiente = (preferencia, paso = 1) => {
  const i = OPCIONES.findIndex((o) => o.valor === preferencia)
  return OPCIONES[(i + paso + OPCIONES.length) % OPCIONES.length]
}

/**
 * Conmutador de tema: claro / oscuro / sistema.
 *
 * Dos variantes, porque el mismo control no sirve en los dos sitios donde hace
 * falta:
 *
 *   segmentado — los tres botones a la vista. Enseña qué opciones hay y en
 *                cuál estás sin tener que pulsar. Es lo que quiere una pantalla
 *                de ajustes, y es como se documenta en la galería.
 *
 *   ciclo      — un solo botón que avanza a la siguiente opción. Ocupa un
 *                tercio del espacio, que es lo que importa cuando el control
 *                flota sobre el mapa y cada píxel que ocupa es mapa que se
 *                deja de ver.
 */
const ThemeToggle = ({ preferencia, onChange, variante = 'segmentado' }) => {
  if (variante === 'ciclo') {
    const actual = OPCIONES.find((o) => o.valor === preferencia) ?? OPCIONES[0]
    const proxima = siguiente(preferencia)

    return (
      <button
        type="button"
        className="ev-theme-toggle ev-theme-toggle--ciclo"
        // Un botón que cambia de significado con cada pulsación no se puede
        // anunciar solo con su icono: la etiqueta dice en qué tema estás y a
        // cuál pasarías, que es la única forma de que sirva sin ver la
        // pantalla.
        aria-label={`${actual.etiqueta}. Pulsa para cambiar a: ${proxima.etiqueta.toLowerCase()}`}
        title={actual.etiqueta}
        onClick={() => onChange(proxima.valor)}
      >
        <i className={`bi bi-${actual.icono}`} aria-hidden="true" />
      </button>
    )
  }

  return (
    <div className="ev-theme-toggle" role="radiogroup" aria-label="Tema de la interfaz">
      {OPCIONES.map(({ valor, icono, etiqueta }) => (
        <button
          key={valor}
          type="button"
          role="radio"
          aria-checked={preferencia === valor}
          aria-label={etiqueta}
          title={etiqueta}
          className="ev-theme-toggle__opcion"
          // Solo la opción activa entra en el orden de tabulación; dentro del
          // grupo se navega con las flechas.
          tabIndex={preferencia === valor ? 0 : -1}
          onClick={() => onChange(valor)}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
            e.preventDefault()
            onChange(siguiente(preferencia, e.key === 'ArrowRight' ? 1 : -1).valor)
          }}
        >
          <i className={`bi bi-${icono}`} aria-hidden="true" />
        </button>
      ))}
    </div>
  )
}

export default ThemeToggle
