import { useEffect, useRef } from 'react'

const SearchBar = ({
  searchQuery,
  setSearchQuery,
  selectedCategory,
  setSelectedCategory,
  categories,
  onSearch
}) => {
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
    <div className="search-panel position-absolute" style={{
      top: '20px',
      left: '16px',
      right: '16px',
      maxWidth: '400px',
      margin: '0 auto',
      zIndex: 1000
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
    </div>
  )
}

export default SearchBar
