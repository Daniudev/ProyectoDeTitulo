import { useState, useEffect, useRef } from 'react'
import { Cargando } from '../marca'

/**
 * Busca direcciones con Nominatim (OpenStreetMap) y rellena lat/lng automáticamente.
 * Props:
 *   value        — valor actual del campo de texto
 *   onChange     — (location, lat, lng) cuando el usuario selecciona una sugerencia
 *   placeholder  — placeholder del input
 */
const AddressSearch = ({ value, onChange, placeholder = 'Busca el lugar del evento...' }) => {
  const [query, setQuery] = useState(value || '')
  const [suggestions, setSuggestions] = useState([])
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)
  const debounceRef = useRef(null)
  const containerRef = useRef(null)

  // Sincronizar si value cambia desde afuera (ej: editar evento)
  useEffect(() => {
    setQuery(value || '')
  }, [value])

  // Cerrar dropdown al hacer clic fuera
  useEffect(() => {
    const handler = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const search = async (text) => {
    if (text.trim().length < 3) { setSuggestions([]); setOpen(false); return }

    setLoading(true)
    try {
      const url = `https://nominatim.openstreetmap.org/search?` +
        `q=${encodeURIComponent(text)}&format=json&limit=5&addressdetails=1&accept-language=es`
      const res = await fetch(url)
      const data = await res.json()
      setSuggestions(data.map(r => ({
        display: r.display_name,
        short: [r.address?.road, r.address?.city || r.address?.town || r.address?.municipality, r.address?.country]
          .filter(Boolean).join(', '),
        lat: parseFloat(r.lat),
        lng: parseFloat(r.lon),
      })))
      setOpen(true)
    } catch {
      setSuggestions([])
    } finally {
      setLoading(false)
    }
  }

  const handleInput = (e) => {
    const text = e.target.value
    setQuery(text)
    clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => search(text), 400)
  }

  const handleSelect = (suggestion) => {
    setQuery(suggestion.short || suggestion.display)
    setSuggestions([])
    setOpen(false)
    onChange(suggestion.short || suggestion.display, suggestion.lat, suggestion.lng)
  }

  return (
    <div ref={containerRef} style={{ position: 'relative' }}>
      <div className="input-group">
        <input
          type="text"
          className="form-control"
          value={query}
          onChange={handleInput}
          placeholder={placeholder}
          autoComplete="off"
        />
        {loading && (
          <span className="input-group-text">
            <Cargando size="1.15em" etiqueta="Buscando direcciones" />
          </span>
        )}
      </div>

      {open && suggestions.length > 0 && (
        <ul className="list-group shadow" style={{
          position: 'absolute', zIndex: 'var(--ev-z-dropdown)', width: '100%',
          maxHeight: 220, overflowY: 'auto', top: '100%', left: 0
        }}>
          {suggestions.map((s, i) => (
            <li
              key={i}
              className="list-group-item list-group-item-action py-2"
              style={{ cursor: 'pointer', fontSize: '0.875rem' }}
              onMouseDown={() => handleSelect(s)}
            >
              <i className="bi bi-geo-alt-fill text-primary me-2"></i>
              <span className="fw-semibold">{s.short}</span>
              <br />
              <small className="text-muted" style={{ fontSize: '0.75rem' }}>
                {s.display}
              </small>
            </li>
          ))}
        </ul>
      )}

      {open && suggestions.length === 0 && !loading && query.length >= 3 && (
        <div className="list-group shadow" style={{
          position: 'absolute', zIndex: 'var(--ev-z-dropdown)', width: '100%', top: '100%', left: 0
        }}>
          <div className="list-group-item text-muted small py-2">
            No se encontraron resultados para "{query}"
          </div>
        </div>
      )}
    </div>
  )
}

export default AddressSearch
