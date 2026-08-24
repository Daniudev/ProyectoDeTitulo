import { useCallback, useEffect, useState } from 'react'
import {
  aplicarTema,
  escucharSistema,
  guardarPreferencia,
  leerPreferencia,
  resolverTema,
} from '../theme'

/**
 * Estado del tema para React.
 *
 * Devuelve la preferencia elegida ('light' | 'dark' | 'system') y el tema
 * realmente aplicado ('light' | 'dark'), que es el que necesitan los
 * componentes que no pueden leer CSS — el mapa, por ejemplo, tiene que
 * cargar un estilo distinto por tema.
 */
export function useTheme() {
  const [preferencia, setPreferencia] = useState(leerPreferencia)
  const [tema, setTema] = useState(() => resolverTema(leerPreferencia()))

  // Si la preferencia es 'system', seguir al sistema en vivo.
  useEffect(() => {
    if (preferencia !== 'system') return undefined
    return escucharSistema(() => {
      aplicarTema('system')
      setTema(resolverTema('system'))
    })
  }, [preferencia])

  const cambiar = useCallback((nueva) => {
    guardarPreferencia(nueva)
    setPreferencia(nueva)
    setTema(resolverTema(nueva))
  }, [])

  return { preferencia, tema, cambiar }
}
