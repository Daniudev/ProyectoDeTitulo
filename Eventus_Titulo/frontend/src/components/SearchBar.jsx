import { useEffect, useRef } from 'react'

/*
 * Las ventanas que se ofrecen. 14 días es la de por defecto de la API, así que
 * al abrir la app la opción marcada coincide con lo que se está viendo — si no,
 * la pantalla diría que no hay filtro mientras sí lo hay.
 */
const VENTANAS = [
  { dias: 7, etiqueta: 'Esta semana' },
  { dias: 14, etiqueta: 'Dos semanas' },
  { dias: 30, etiqueta: 'Este mes' },
  { dias: 0, etiqueta: 'Todo' },
]

const SearchBar = ({
  searchQuery,
  setSearchQuery,
  selectedCategory,
  ventanaDias,
  setSelectedCategory,
  categories,
  onSearch,
  onVentana
}) => {
  /*
   * Publica el alto real de la barra en `--eventus-barra-alto`.
   *
   * Los botones flotantes del mapa se apartaban de la barra con un `top: 130px`
   * escrito a mano, calculado para **una** fila de chips. Al añadir la segunda
   * —el filtro de ventana— ese número dejó de servir en silencio.
   *
   * Se mide en vez de estimarse porque estimarlo ya falló: cualquier cambio de
   * tipografía, de padding o una fila más lo vuelve a romper, y el síntoma
   * —botones encima de los chips en un teléfono— no aparece en ninguna prueba
   * automática. `ResizeObserver` lo mantiene al día incluso al girar el
   * teléfono o al desbordarse los chips en dos líneas.
   */
  const panelRef = useRef(null)

  useEffect(() => {
    const nodo = panelRef.current
    if (!nodo || typeof ResizeObserver === 'undefined') return
    const publicar = () => {
      document.documentElement.style.setProperty(
        '--eventus-barra-alto',
        `${Math.round(nodo.getBoundingClientRect().height)}px`,
      )
    }
    publicar()
    const observador = new ResizeObserver(publicar)
    observador.observe(nodo)
    return () => observador.disconnect()
  }, [])

  const tagsRef = useRef(null)
  const dragState = useRef({ isDown: false, moved: false })

  // El difuminado solo debe verse del lado donde realmente hay más tags
  // para revelar — si está todo a la vista (o ya se llegó al extremo), ese
  // lado se ve opaco y "contenido" en vez de cortado a la mitad. Y si los
  // tags entran todos sin desbordar, se centran (queda raro pegados a la
  // izquierda); si desbordan, van alineados al inicio: centrar por CSS con
  // overflow real deja los primeros tags inalcanzables por scroll.
  const updateEdgeFade = () => {
    const el = tagsRef.current
    if (!el) return
    const { scrollLeft, scrollWidth, clientWidth } = el
    const overflows = scrollWidth > clientWidth + 1
    el.style.justifyContent = overflows ? 'flex-start' : 'center'

    const canScrollLeft = scrollLeft > 4
    const canScrollRight = scrollLeft < scrollWidth - clientWidth - 4
    const left = canScrollLeft ? 'transparent 0, black 24px' : 'black 0'
    const right = canScrollRight ? 'black calc(100% - 24px), transparent 100%' : 'black 100%'
    const mask = `linear-gradient(to right, ${left}, ${right})`
    el.style.maskImage = mask
    el.style.webkitMaskImage = mask
  }

  useEffect(() => {
    updateEdgeFade()
    window.addEventListener('resize', updateEdgeFade)
    return () => window.removeEventListener('resize', updateEdgeFade)
  }, [categories])

  const handleSearch = () => {
    onSearch(searchQuery, selectedCategory)
  }

  const handleKeyPress = (e) => {
    if (e.key === 'Enter') {
      handleSearch()
    }
  }

  const handleCategoryClick = (categoryId) => {
    // Click de nuevo sobre la misma categoría la deselecciona (vuelve a "Todos")
    const newCategory = selectedCategory === categoryId ? '' : categoryId
    setSelectedCategory(newCategory)
    onSearch(searchQuery, newCategory)
  }

  // Permite arrastrar con el mouse para desplazar los tags (en mobile ya
  // se desplaza nativo con el dedo gracias a overflow-x + touch scroll).
  // Los listeners de move/up se cuelgan en window (no en el div) para que
  // el arrastre no se corte si el cursor sale del área de tags a mitad de
  // gesto — si se cortara, el mouseup nunca llegaría y el mapa de abajo
  // podría terminar recibiendo el resto del drag.
  const handlePointerDown = (e) => {
    const el = tagsRef.current
    const startX = e.pageX
    const startScrollLeft = el.scrollLeft
    dragState.current = { isDown: true, moved: false }

    const onMove = (moveEvent) => {
      const walk = moveEvent.pageX - startX
      if (Math.abs(walk) > 5) dragState.current.moved = true
      el.scrollLeft = startScrollLeft - walk
      updateEdgeFade()
    }

    const onUp = () => {
      dragState.current.isDown = false
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }

    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  // Si el click fue en realidad el final de un arrastre, no seleccionamos el tag
  const handleTagClick = (e, categoryId) => {
    if (dragState.current.moved) {
      e.preventDefault()
      return
    }
    handleCategoryClick(categoryId)
  }

  return (
    <div ref={panelRef} className="search-panel position-absolute" style={{
      top: '20px',
      left: '16px',
      right: '16px',
      maxWidth: '400px',
      margin: '0 auto',
      zIndex: 'var(--ev-z-map-overlay)'
    }}>
      <div className="search-pill">
        <button
          type="button"
          className="search-pill-icon-btn"
          onClick={handleSearch}
          aria-label="Buscar"
        >
          <i className="bi bi-search"></i>
        </button>
        <input
          type="text"
          className="search-pill-input"
          placeholder="Buscar eventos..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          onKeyPress={handleKeyPress}
        />
      </div>

      <div
        className="category-tags"
        ref={tagsRef}
        onMouseDown={handlePointerDown}
        onScroll={updateEdgeFade}
      >
        <button
          type="button"
          className={`category-tag ${selectedCategory === '' ? 'active' : ''}`}
          onClick={(e) => handleTagClick(e, '')}
        >
          Todos
        </button>
        {categories.map(category => (
          <button
            type="button"
            key={category.id}
            className={`category-tag ${String(selectedCategory) === String(category.id) ? 'active' : ''}`}
            onClick={(e) => handleTagClick(e, category.id)}
          >
            {category.name}
          </button>
        ))}
      </div>

      {/*
        El filtro de fecha, y son ventanas y no dos selectores de fecha.

        Dos campos de fecha encima del mapa son incómodos en un teléfono y
        obligan a pensar en números cuando la pregunta real es «¿qué puedo hacer
        este fin de semana?». Estas cuatro opciones responden esa pregunta.

        Y no son una invención de la pantalla: son el parámetro `ventana_dias`
        que la API expone desde hoy, que es el mismo que decide cuándo un evento
        entra al mapa. O sea que el filtro **es** el producto, no un formulario
        encima de él.

        «Todo» pone la ventana en 0, que en la API significa el histórico
        completo: es la única forma de ver los eventos pasados desde la pantalla.
      */}
      <div className="category-tags" role="group" aria-label="Filtrar por fecha">
        {VENTANAS.map(({ dias, etiqueta }) => (
          <button
            type="button"
            key={dias}
            className={`category-tag ${ventanaDias === dias ? 'active' : ''}`}
            onClick={() => onVentana?.(dias)}
          >
            {etiqueta}
          </button>
        ))}
      </div>
    </div>
  )
}

export default SearchBar
