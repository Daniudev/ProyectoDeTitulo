import { useEffect, useState } from 'react'

/**
 * Dónde está quien mira, si nos deja saberlo.
 *
 * ------------------------------------------------------------------------
 * Se pide **una vez y con motivo**, no al abrir
 * ------------------------------------------------------------------------
 * `navigator.geolocation` dispara el diálogo de permiso del navegador, y ese
 * diálogo aparecido sin contexto se deniega casi siempre — y una vez denegado no
 * se vuelve a preguntar. Así que se pide cuando hay algo que hacer con la
 * respuesta, no al montar la aplicación.
 *
 * `pedir` es explícito por eso: el hook no llama a nada por su cuenta.
 *
 * ------------------------------------------------------------------------
 * Que lo denieguen no es un error
 * ------------------------------------------------------------------------
 * Es una respuesta, y la recomendación tiene que seguir funcionando sin ella. El
 * prototipo exige **una** de las dos condiciones —interés o cercanía—, no las
 * dos, así que sin ubicación la tarjeta sigue apareciendo por intereses. Lo que
 * se pierde es el porqué «Cerca de Ñuñoa», que es el más convincente de los
 * cuatro.
 *
 * Por eso `estado` distingue `denegado` de `error`: denegado es una decisión de
 * la persona y no se vuelve a molestar; un error de posicionamiento sí se puede
 * reintentar.
 *
 * ------------------------------------------------------------------------
 * Y no se guarda en ningún sitio
 * ------------------------------------------------------------------------
 * La coordenada vive en memoria mientras la pestaña está abierta y no se manda al
 * backend. La cercanía se calcula en el cliente con `distanciaKm`, así que el
 * servidor nunca ve dónde está nadie — que es lo correcto para un dato que no
 * hace falta guardar para lo que se usa.
 */

/** Lo recordado entre montajes, para no repetir el diálogo en la misma sesión. */
let recordado = null

export function useUbicacion() {
  const [ubicacion, setUbicacion] = useState(recordado)
  const [estado, setEstado] = useState(recordado ? 'listo' : 'sin pedir')

  useEffect(() => {
    if (recordado && !ubicacion) setUbicacion(recordado)
  }, [ubicacion])

  const pedir = () => {
    if (recordado) {
      setUbicacion(recordado)
      setEstado('listo')
      return
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setEstado('no disponible')
      return
    }
    setEstado('pidiendo')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        recordado = { lat: pos.coords.latitude, lng: pos.coords.longitude }
        setUbicacion(recordado)
        setEstado('listo')
      },
      (error) => {
        // 1 es PERMISSION_DENIED. Se distingue porque es una decisión y no un
        // fallo: reintentar sería volver a poner el diálogo delante de alguien
        // que ya dijo que no.
        setEstado(error?.code === 1 ? 'denegado' : 'error')
      },
      // Sin alta precisión: para «¿está a menos de 8 km?» sobra la red, y pedir
      // GPS enciende la antena y tarda segundos.
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 5 * 60 * 1000 },
    )
  }

  return { ubicacion, estado, pedir }
}

export default useUbicacion
