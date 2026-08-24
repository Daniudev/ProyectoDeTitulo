import { useEffect, useId, useRef, useState } from 'react'

import Button from './Button'

/**
 * Un botón que despliega un menú pequeño encima de sí mismo.
 *
 * Existe porque compartir y «cómo llegar» lo necesitan idéntico, y dos de sus
 * reglas son fáciles de olvidar y rompen cosas de formas que no se parecen a un
 * error de menú:
 *
 * 1. **Se despliega hacia arriba, siempre.** No es una preferencia estética.
 *    `.ev-card` y `.va__ficha` llevan las dos `overflow: hidden`, y los dos
 *    sitios donde vive esto son sus pies: lo que asome por debajo se recorta y
 *    desaparece sin dejar rastro de que estaba.
 *
 * 2. **Detiene la propagación del clic.** Una tarjeta con `interactive` es un
 *    `role="button"` con su propio `onClick` (ver `Card.jsx`), así que sin esto
 *    abrir el menú abriría además la ficha del evento. Es el mismo tropiezo que
 *    ya costó una tarde con los marcadores del mapa, donde el clic en un pin
 *    burbujeaba hasta MapLibre y el abanico se cerraba solo al abrirse.
 *
 * Se cierra al pulsar fuera y con Escape. Lo de fuera va en `pointerdown` y no
 * en `click` para que se cierre al empezar a arrastrar la hoja de eventos y no
 * al soltarla.
 */
const MenuFlotante = ({
  icono,
  etiqueta,
  // Con `texto` el disparador deja de ser solo icono y se lee. Se usa donde hay
  // sitio y el icono solo no bastaría para explicarse.
  texto,
  variant = 'ghost',
  size,
  // Devuelve `false` para quedarse abierto: es lo que necesita copiar al
  // portapapeles, que tiene que poder enseñar su acuse en el propio menú.
  alPulsar,
  className = '',
  children,
}) => {
  const [abierto, setAbierto] = useState(false)
  const raiz = useRef(null)
  const id = useId()

  useEffect(() => {
    if (!abierto) return undefined

    const fuera = (e) => {
      if (!raiz.current?.contains(e.target)) setAbierto(false)
    }
    const tecla = (e) => {
      if (e.key === 'Escape') setAbierto(false)
    }

    document.addEventListener('pointerdown', fuera)
    document.addEventListener('keydown', tecla)
    return () => {
      document.removeEventListener('pointerdown', fuera)
      document.removeEventListener('keydown', tecla)
    }
  }, [abierto])

  const pulsar = async () => {
    // Quien lo use puede resolverlo por su cuenta —compartir lo hace con la
    // hoja del sistema— y entonces el menú no llega a abrirse.
    if (alPulsar && (await alPulsar()) === true) return
    setAbierto((v) => !v)
  }

  const cerrar = () => setAbierto(false)

  return (
    <div
      className={`ev-menuf${className ? ` ${className}` : ''}`}
      ref={raiz}
      // Ver la regla 2 de la cabecera.
      onClick={(e) => e.stopPropagation()}
    >
      <Button
        variant={variant}
        size={size}
        icon={icono}
        onClick={pulsar}
        // Con texto visible el `aria-label` sobra y además taparía lo que se
        // lee, que es peor que no ponerlo.
        aria-label={texto ? undefined : etiqueta}
        title={texto ? undefined : etiqueta}
        aria-haspopup="menu"
        aria-expanded={abierto}
        aria-controls={abierto ? id : undefined}
      >
        {texto}
      </Button>

      {abierto && (
        <div className="ev-menuf__panel" role="menu" id={id} aria-label={etiqueta}>
          {typeof children === 'function' ? children({ cerrar }) : children}
        </div>
      )}
    </div>
  )
}

export default MenuFlotante
