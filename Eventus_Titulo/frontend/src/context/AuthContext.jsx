import { createContext, useContext, useState, useEffect } from 'react'
import { API_BASE } from '../config'

const AuthContext = createContext()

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

  // Cargar usuario del localStorage al iniciar
  useEffect(() => {
    const savedToken = localStorage.getItem('token')
    const savedUser = localStorage.getItem('user')
    
    if (savedToken && savedUser) {
      setToken(savedToken)
      setUser(JSON.parse(savedUser))
    }
    setLoading(false)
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
      } else {
        const error = await response.json()
        return { success: false, error: error.detail || 'Error en el login' }
      }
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
      } else {
        const error = await response.json()
        return { success: false, error: error.detail || 'Error en el registro' }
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
      } else {
        const error = await response.json()
        return { success: false, error: error.detail || 'Error al procesar solicitud' }
      }
    } catch (error) {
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
    authenticatedFetch,
    isAuthenticated: !!user
  }

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}
