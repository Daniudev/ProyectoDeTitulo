import { useState, useEffect } from 'react'
import axios from 'axios'
import 'bootstrap/dist/css/bootstrap.min.css'
import 'bootstrap-icons/font/bootstrap-icons.css'
import 'maplibre-gl/dist/maplibre-gl.css'
import './App.css'

// Componentes
import SearchBar from './components/SearchBar'
import SideMenu from './components/SideMenu'
import MapComponent from './components/MapComponent'
import EventCard from './components/EventCard'
import SavedEvents from './components/SavedEvents'
import LoginModal from './components/LoginModal'
import RegisterModal from './components/RegisterModal'
import ProfileModal from './components/ProfileModal'
import CreateEventModal from './components/CreateEventModal'
import MyEventsPage from './components/MyEventsPage'
import ReportIncidentModal from './components/ReportIncidentModal'
import AdminPanel from './components/AdminPanel'

// Contexto
import { useAuth } from './context/AuthContext'
import { useTheme } from './context/ThemeContext'
import { API_BASE } from './config'

function App() {
  // Contexto de autenticación
  const { user, isAuthenticated } = useAuth()
  // Contexto de tema
  const { theme, toggleTheme } = useTheme()
  
  // Estados principales
  const [events, setEvents] = useState([])
  const [categories, setCategories] = useState([])
  const [selectedEvent, setSelectedEvent] = useState(null)
  const [loading, setLoading] = useState(true)

  // Estados de búsqueda
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('')

  // Overlay activo: solo uno puede estar abierto a la vez (menú, tarjeta de
  // evento o cualquiera de los modales). Abrir uno cierra automáticamente
  // cualquier otro que estuviera abierto.
  const [activeOverlay, setActiveOverlay] = useState(null)
  const openOverlay = (name) => setActiveOverlay(name)
  const closeOverlay = () => setActiveOverlay(null)

  // Cargar datos iniciales
  useEffect(() => {
    loadInitialData()
  }, [])

  const loadInitialData = async () => {
    try {
      setLoading(true)
      
      // Cargar categorías y eventos en paralelo
      const [categoriesResponse, eventsResponse] = await Promise.all([
        axios.get(`${API_BASE}/categories/`),
        axios.get(`${API_BASE}/events/`)
      ])

      setCategories(categoriesResponse.data)
      setEvents(eventsResponse.data)
      
      console.log('✅ Datos iniciales cargados:', {
        categories: categoriesResponse.data.length,
        events: eventsResponse.data.length
      })
      
    } catch (error) {
      console.error('❌ Error cargando datos iniciales:', error)
    } finally {
      setLoading(false)
    }
  }

  // Buscar eventos
  const handleSearch = async (query = searchQuery, categoryId = selectedCategory) => {
    try {
      const params = new URLSearchParams()
      if (query) params.append('search', query)
      if (categoryId) params.append('category_id', categoryId)
      
      const response = await axios.get(`${API_BASE}/events/?${params}`)
      setEvents(response.data)
      
    } catch (error) {
      console.error('❌ Error en búsqueda:', error)
    }
  }

  // Manejar selección de evento en el mapa
  const handleEventSelect = (event) => {
    setSelectedEvent(event)
    openOverlay('eventCard')
  }

  // Toggle menú lateral
  const toggleSideMenu = () => {
    setActiveOverlay(prev => (prev === 'sideMenu' ? null : 'sideMenu'))
  }

  if (loading) {
    return (
      <div className="d-flex justify-content-center align-items-center vh-100">
        <div className="spinner-border text-primary" role="status">
          <span className="visually-hidden">Cargando...</span>
        </div>
      </div>
    )
  }

  return (
    <div className="app-container">
      {/* Barra de búsqueda */}
      <SearchBar
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        selectedCategory={selectedCategory}
        setSelectedCategory={setSelectedCategory}
        categories={categories}
        onSearch={handleSearch}
      />

      {/* Botón de menú */}
      <button
        className="menu-button btn btn-primary"
        onClick={toggleSideMenu}
      >
        <i className="bi bi-list fs-4"></i>
      </button>

      {/* Botón de tema claro/oscuro */}
      <button
        className="theme-toggle-button btn btn-light"
        onClick={toggleTheme}
        aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
        title={theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}
      >
        <i className={`bi ${theme === 'dark' ? 'bi-sun' : 'bi-moon-stars'} fs-5`}></i>
      </button>

      {/* Menú lateral */}
      <SideMenu
        isOpen={activeOverlay === 'sideMenu'}
        onClose={closeOverlay}
        onShowLogin={() => openOverlay('login')}
        onShowRegister={() => openOverlay('register')}
        onOpenSavedEvents={() => openOverlay('savedEvents')}
        onOpenProfile={() => openOverlay('profile')}
        onOpenCreateEvent={() => openOverlay('createEvent')}
        onOpenMyEvents={() => openOverlay('myEvents')}
        onOpenReportIncident={() => openOverlay('reportIncident')}
        onOpenAdminPanel={() => openOverlay('adminPanel')}
      />

      {/* Mapa principal */}
      <MapComponent
        events={events}
        categories={categories}
        onEventSelect={handleEventSelect}
      />

      {/* Card de evento seleccionado */}
      <EventCard
        isOpen={activeOverlay === 'eventCard'}
        event={selectedEvent}
        onClose={closeOverlay}
      />

      {/* Modales de autenticación */}
      <LoginModal
        isOpen={activeOverlay === 'login'}
        onClose={closeOverlay}
        onSwitchToRegister={() => openOverlay('register')}
      />

      <RegisterModal
        isOpen={activeOverlay === 'register'}
        onClose={closeOverlay}
        onSwitchToLogin={() => openOverlay('login')}
      />

      <SavedEvents
        isOpen={activeOverlay === 'savedEvents'}
        onClose={closeOverlay}
      />

      <ProfileModal
        isOpen={activeOverlay === 'profile'}
        onClose={closeOverlay}
      />

      <CreateEventModal
        isOpen={activeOverlay === 'createEvent'}
        onClose={closeOverlay}
        onEventCreated={loadInitialData}
        categories={categories}
      />

      <MyEventsPage
        isOpen={activeOverlay === 'myEvents'}
        onClose={closeOverlay}
        categories={categories}
        onEventsChanged={loadInitialData}
      />

      <ReportIncidentModal
        isOpen={activeOverlay === 'reportIncident'}
        onClose={closeOverlay}
      />

      <AdminPanel
        isOpen={activeOverlay === 'adminPanel'}
        onClose={closeOverlay}
      />
    </div>
  )
}

export default App
