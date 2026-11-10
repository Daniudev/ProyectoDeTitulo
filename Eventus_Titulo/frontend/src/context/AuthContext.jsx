import { createContext, useContext, useState, useEffect } from 'react'
import { API_BASE } from '../config'

const AuthContext = createContext()

/**
 * Cómo se llama cada campo en pantalla. Sin esto, un error de validación del
 * servidor llega diciendo «email» y «password», que son los nombres de la API y no
 * los de las etiquetas que la persona tiene delante.
 */
const NOMBRES_DE_CAMPO = {
  email: 'El correo',
  password: 'La contraseña',
  username: 'El nombre de usuario',
  first_name: 'El nombre',
  last_name: 'El apellido',
  phone: 'El teléfono',
  rut: 'El RUT',
  terms_accepted: 'Los términos',
  organization_name: 'El nombre de la organización',
  organization_type: 'El tipo de organización',
  organization_description: 'La descripción de la organización',
  organization_website: 'La web o Instagram',
}

/**
 * El `detail` de FastAPI, convertido en algo que se pueda enseñar.
 *
 * ------------------------------------------------------------------------
 * Por qué hacía falta
 * ------------------------------------------------------------------------
 * `error.detail || 'Error en el registro'` sirve mientras el servidor conteste con
 * una frase —«El email ya está registrado»—, y **se rompe con un 422**: ahí el
 * `detail` de Pydantic es una lista de objetos `{loc, msg, type}`. Como una lista
 * no vacía es un valor con verdad, el respaldo nunca entraba y lo que salía era la
 * lista tal cual. En React eso no se puede pintar: un objeto como hijo revienta el
 * árbol, así que un correo mal escrito o una contraseña floja podían tumbar la
 * pantalla en vez de explicarse.
 *
 * Y era justo el caso que más importa contar. Un 422 es «no puedes registrarte
 * **por esto**»; convertirlo en «Error en el registro» —o en una pantalla en
 * blanco— deja a la persona sin saber qué corregir. Es lo que reportó Daniel el
 * 27-08-2026: el mensaje era demasiado genérico para saber por qué no podía.
 *
 * `Value error, ` se recorta porque es un prefijo que Pydantic añade a lo que
 * escribimos nosotros en el validador; el texto de detrás ya está en castellano y
 * ya está escrito para leerse.
 *
 * Lo que Pydantic escribe por su cuenta viene en inglés, así que las frases que se
 * pueden llegar a ver se traducen (`EN_CASTELLANO`) — y **son las únicas que llevan
 * el nombre del campo delante**, porque son trozos sueltos: «está sin rellenar» no
 * dice de qué.
 *
 * A las nuestras no se les pone nada. Están escritas para sostenerse solas —«El
 * teléfono tiene que ser chileno», «Escribe una dirección como miorg.cl»— y
 * prefijarlas daba frases sin gramática: «La web o Instagram Escribe una dirección
 * como miorg.cl». Cuando se añada un validador nuevo en el backend, que su mensaje
 * se pueda leer solo.
 */
const EN_CASTELLANO = [
  [/^value is not a valid email address.*/i, 'no parece una dirección válida'],
  [/^field required$/i, 'está sin rellenar'],
  [/^input should be a valid string$/i, 'tiene que ser texto'],
  [/^string should have at least (\d+) characters?$/i, 'necesita al menos $1 caracteres'],
  [/^string should have at most (\d+) characters?$/i, 'no puede pasar de $1 caracteres'],
]
const textoDelError = (detalle, respaldo) => {
  if (typeof detalle === 'string' && detalle.trim()) return detalle

  if (Array.isArray(detalle)) {
    const frases = detalle
      .map((fallo) => {
        const campo = Array.isArray(fallo?.loc) ? fallo.loc[fallo.loc.length - 1] : null
        const crudo = String(fallo?.msg ?? '')
        // `Value error, ` marca las nuestras: es el prefijo que Pydantic pone a lo
        // que lanza un validador escrito por nosotros.
        const nuestro = crudo.startsWith('Value error,')
        let mensaje = crudo.replace(/^Value error,\s*/, '')
        if (!mensaje) return null
        if (nuestro) return mensaje

        for (const [patron, castellano] of EN_CASTELLANO) {
          if (patron.test(mensaje)) {
            const nombre = NOMBRES_DE_CAMPO[campo]
            mensaje = mensaje.replace(patron, castellano)
            return nombre ? `${nombre} ${mensaje}` : mensaje
          }
        }
        // Algo de Pydantic que no está traducido: se enseña tal cual, con el campo
        // delante, que es mejor que esconderlo.
        const nombre = NOMBRES_DE_CAMPO[campo]
        return nombre ? `${nombre}: ${mensaje}` : mensaje
      })
      // Sin el punto final de cada una: se lo pone el enganche de abajo, y así dos
      // fallos no salen como «…falta.. El nombre…».
      .map((frase) => frase.replace(/\.\s*$/, ''))
      .filter(Boolean)
    if (frases.length) return `${frases.join('. ')}.`
  }

  return respaldo
}

/**
 * El cuerpo de una respuesta que salió mal, si es que se puede leer.
 *
 * Un 500 detrás de un proxy contesta HTML, y `response.json()` lanza. Sin esto, esa
 * excepción caía en el `catch` de fuera y se contaba como «Error de conexión»,
 * que es mentira: la conexión funcionó y el servidor contestó.
 */
const cuerpoDelFallo = async (response) => {
  try {
    return await response.json()
  } catch {
    return null
  }
}

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth debe ser usado dentro de AuthProvider')
  }
  return context
}

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null)
  const [token, setToken] = useState(null)
  const [loading, setLoading] = useState(true)

  /*
   * Recuperar la sesión al arrancar, y **volver a preguntar quién es**.
   *
   * ------------------------------------------------------------------------
   * La copia de `localStorage` se queda vieja, y no da la cara
   * ------------------------------------------------------------------------
   * Antes esto solo leía la copia guardada. Funciona para seguir con la sesión
   * abierta, y falla en todo lo que cambia **desde fuera de este navegador**:
   *
   *   - Un administrador acredita a un organizador → su app sigue enseñando
   *     «Solicitud en revisión» hasta que cierre sesión y vuelva a entrar.
   *   - Un administrador le pone el plan Productora → la pantalla de Planes
   *     sigue marcando «El tuyo» sobre Gratis.
   *
   * Las dos son de la demo, no hipótesis: son justo lo que hace el panel del
   * equipo. Y no se notan como un fallo, se notan como que la app «va con
   * retraso», que es peor de diagnosticar.
   *
   * Así que se pinta lo guardado —para que no haya parpadeo ni pantalla en
   * blanco— y en paralelo se pregunta a `/users/me`. Si el servidor dice otra
   * cosa, gana el servidor. Si la petición falla, se sigue con la copia: quedarse
   * sin sesión por un corte de red sería peor que ir un momento desactualizado.
   *
   * El 401 no hay que tratarlo aquí: `authenticatedFetch` ya cierra la sesión y
   * avisa cuando el token dejó de valer.
   */
  useEffect(() => {
    const savedToken = localStorage.getItem('token')
    const savedUser = localStorage.getItem('user')

    if (!savedToken || !savedUser) {
      setLoading(false)
      return undefined
    }

    setToken(savedToken)
    try {
      setUser(JSON.parse(savedUser))
    } catch {
      // Una copia corrupta no puede dejar la app sin arrancar.
      localStorage.removeItem('user')
    }
    setLoading(false)

    let vivo = true
    fetch(`${API_BASE}/users/me`, { headers: { Authorization: `Bearer ${savedToken}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((fresco) => {
        if (!vivo || !fresco) return
        setUser(fresco)
        localStorage.setItem('user', JSON.stringify(fresco))
      })
      .catch(() => { /* sin red: se sigue con la copia guardada */ })
    return () => { vivo = false }
  }, [])

  // Función de login
  const login = async (username, password) => {
    try {
      // FastAPI espera form data para OAuth2PasswordRequestForm
      const formData = new FormData()
      formData.append('username', username)
      formData.append('password', password)

      const response = await fetch(`${API_BASE}/users/login`, {
        method: 'POST',
        body: formData
      })

      if (response.ok) {
        const data = await response.json()
        
        // Guardar token y usuario
        setToken(data.access_token)
        setUser(data.user)
        
        // Guardar en localStorage
        localStorage.setItem('token', data.access_token)
        localStorage.setItem('user', JSON.stringify(data.user))
        
        return { success: true }
      }

      const fallo = await cuerpoDelFallo(response)
      /*
       * El 401 se reescribe. El servidor dice «Credenciales incorrectas», que es
       * correcto y no dice qué hacer; esto dice qué revisar. Lo que **no** puede
       * decir es cuál de los dos está mal: distinguir «ese correo no existe» de
       * «esa contraseña no es» convierte la pantalla en un comprobador de qué
       * direcciones tienen cuenta en Eventus. Es la misma razón por la que
       * recuperar la cuenta contesta igual exista o no.
       */
      if (response.status === 401) {
        return {
          success: false,
          error:
            'El correo o la contraseña no coinciden. Revisa los dos; si acabas de crear la cuenta, entra con el correo y no con el nombre de usuario.',
        }
      }
      return { success: false, error: textoDelError(fallo?.detail, 'No se pudo iniciar sesión.') }
    } catch (error) {
      console.error('Error en login:', error)
      return { success: false, error: 'Error de conexión' }
    }
  }

  // Función de registro
  const register = async (userData) => {
    try {
      const response = await fetch(`${API_BASE}/users/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(userData)
      })

      if (response.ok) {
        const data = await response.json()
        return { success: true, user: data }
      }

      const fallo = await cuerpoDelFallo(response)
      return {
        success: false,
        error: textoDelError(fallo?.detail, 'No se pudo crear la cuenta.'),
      }
    } catch (error) {
      console.error('Error en registro:', error)
      return { success: false, error: 'Error de conexión' }
    }
  }

  // Convertir usuario en organizador
  const becomeOrganizer = async (organizerData) => {
    try {
      const response = await fetch(`${API_BASE}/users/become-organizer`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify(organizerData)
      })
      if (response.ok) {
        const updatedUser = await response.json()
        setUser(updatedUser)
        localStorage.setItem('user', JSON.stringify(updatedUser))
        return { success: true }
      }

      const fallo = await cuerpoDelFallo(response)
      return {
        success: false,
        error: textoDelError(fallo?.detail, 'No se pudo enviar la solicitud.'),
      }
    } catch {
      return { success: false, error: 'Error de conexión' }
    }
  }

  // Función de logout
  const logout = () => {
    setToken(null)
    setUser(null)
    localStorage.removeItem('token')
    localStorage.removeItem('user')
  }

  // Si el token dejó de valer. Lo consume `App.jsx` para enseñar el aviso.
  const [sesionCaducada, setSesionCaducada] = useState(false)

  // Función para hacer peticiones autenticadas
  const authenticatedFetch = async (url, options = {}) => {
    if (!token) {
      throw new Error('No hay token de autenticación')
    }

    const headers = {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
      ...options.headers
    }

    const respuesta = await fetch(url, {
      ...options,
      headers
    })

    /*
     * Un 401 aquí significa que el token dejó de valer, y hay que cerrar sesión.
     *
     * Antes se devolvía tal cual, así que un token expirado dejaba la app en un
     * estado imposible: `user` seguía puesto, la interfaz seguía enseñando el
     * menú de una persona identificada, y **cada acción fallaba en silencio**.
     * Quien lo viviera no tenía forma de saber que había que volver a entrar.
     *
     * Desde el 24 de agosto de 2026 el backend además invalida los tokens al
     * cambiar la contraseña, así que este caso dejó de ser solo «se me caducó»:
     * también es «cambié la contraseña en otro dispositivo». Con más razón hay
     * que atenderlo.
     *
     * Se cierra sesión y se avisa. La petición se devuelve igual para que quien
     * llamó pueda decidir qué hacer con su pantalla; lo que no puede pasar es
     * que nadie se entere.
     */
    if (respuesta.status === 401) {
      logout()
      // `window.location.reload()` sería más simple y es peor: perdería lo que
      // la persona estuviera escribiendo. Se avisa y se deja la app en pie con
      // la sesión cerrada, que es un estado coherente.
      setSesionCaducada(true)
    }

    return respuesta
  }

  /**
   * Volver a preguntarle al servidor quién es esta persona.
   *
   * Hace falta al volver de pagar: el plan Productora se activa en el servidor
   * al confirmar el pago, y la copia que tiene la app es de antes de salir a
   * Webpay. Se guarda en los mismos dos sitios que el resto, por lo mismo que
   * explica `actualizarMisDatos`.
   */
  const recargarUsuario = async () => {
    if (!token) return
    try {
      const r = await fetch(`${API_BASE}/users/me`, { headers: { Authorization: `Bearer ${token}` } })
      if (!r.ok) return
      const fresco = await r.json()
      setUser(fresco)
      localStorage.setItem('user', JSON.stringify(fresco))
    } catch {
      // Sin red se sigue con lo que hay; la próxima carga lo corrige.
    }
  }

  /**
   * Cambiar mis propios datos: nombre, apellido, teléfono y correo.
   *
   * ------------------------------------------------------------------------
   * Vive aquí y no en `App.jsx` por una razón concreta
   * ------------------------------------------------------------------------
   * La persona identificada se guarda **en dos sitios**: el estado `user` y la
   * copia de `localStorage` que sostiene la sesión al recargar. Una pantalla que
   * llamara a `PUT /users/me` por su cuenta actualizaría lo primero y no lo
   * segundo, y entonces recargar devolvería los datos viejos sin que nada fallara
   * — el peor tipo de error, porque parece que no guardó cuando sí guardó.
   *
   * Es el mismo motivo por el que `becomeOrganizer` está aquí y no en la pantalla
   * que lo dispara, y la forma es deliberadamente la misma.
   *
   * `cambios` lleva **solo los campos que se tocaron**. El servidor usa
   * `exclude_unset`, así que no mandar el teléfono y mandarlo vacío son cosas
   * distintas: la primera lo deja como estaba, la segunda lo borra.
   */
  const actualizarMisDatos = async (cambios) => {
    try {
      const response = await authenticatedFetch(`${API_BASE}/users/me`, {
        method: 'PUT',
        body: JSON.stringify(cambios),
      })
      if (response.ok) {
        const actualizado = await response.json()
        setUser(actualizado)
        localStorage.setItem('user', JSON.stringify(actualizado))
        return { success: true, usuario: actualizado }
      }

      const fallo = await cuerpoDelFallo(response)
      return {
        success: false,
        error: textoDelError(fallo?.detail, 'No se pudieron guardar los cambios.'),
      }
    } catch {
      return { success: false, error: 'Error de conexión' }
    }
  }

  const value = {
    user,
    token,
    loading,
    sesionCaducada,
    // Para que la pantalla pueda descartar el aviso cuando se vuelve a entrar.
    limpiarSesionCaducada: () => setSesionCaducada(false),
    login,
    register,
    logout,
    becomeOrganizer,
    actualizarMisDatos,
    recargarUsuario,
    authenticatedFetch,
    isAuthenticated: !!user
  }

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}
