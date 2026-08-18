import { useState, useEffect, useRef } from 'react'

// Mantiene un componente montado el tiempo suficiente para que termine su
// animación de salida antes de desaparecer del DOM.
export function useMountTransition(isOpen, duration = 200) {
  const [shouldRender, setShouldRender] = useState(isOpen)
  const timeoutRef = useRef(null)

  useEffect(() => {
    if (isOpen) {
      clearTimeout(timeoutRef.current)
      setShouldRender(true)
    } else if (shouldRender) {
      timeoutRef.current = setTimeout(() => setShouldRender(false), duration)
    }
    return () => clearTimeout(timeoutRef.current)
  }, [isOpen, duration, shouldRender])

  return shouldRender
}
