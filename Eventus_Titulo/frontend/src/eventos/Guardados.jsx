import { useRef } from 'react'

import Button from '../ui/Button'
import EmptyState from '../ui/EmptyState'
import { colorDeCategoria, iconoDeCategoria } from '../mapa/categorias'
import { cuando } from './formato'

/**
 * Los eventos que has guardado, en una tira baja al pie del mapa.
 *
 * **Se recorre en horizontal y no hacia abajo**, al revés que la lista de lo
 * que hay cerca, y no es por variar: una hoja alta tapa el mapa, y estos ya los
 * elegiste tú —lo que falta por decidir es a cuál vas, y eso se decide mirando
 * dónde están—. La tira ocupa el borde inferior, el mapa se sigue viendo entero
 * y cada tarjeta lleva su botón para saltar a su punto.
 *
 * El desplazamiento lo hace el navegador con `scroll-snap`, como el carrusel de
 * imágenes: el arrastre con el dedo sale gratis y la inercia es la del sistema.
 *
 * Vacío enseña lo que ya estaba propuesto en la galería —«Todavía no guardas
 * eventos»— en vez de una tira en blanco, que no diría si es que no tienes o es
 * que se rompió algo.
 */
const Guardados = ({ eventos = [], onAbrir, onVerEnElMapa, onCerrar, onExplorar }) => {
  const pistaRef = useRef(null)

  const correr = (sentido) => {
    const pista = pistaRef.current
    if (!pista) return
    // Una tarjeta y su hueco: el salto de una flecha es «la siguiente», no una
    // cantidad de píxeles inventada que deje media tarjeta cortada.
    const tarjeta = pista.querySelector('.ev-guardados__tarjeta')
    const paso = tarjeta ? tarjeta.getBoundingClientRect().width + 12 : pista.clientWidth * 0.8
    pista.scrollBy({ left: paso * sentido, behavior: 'smooth' })
  }

  return (
    <section className="ev-guardados" aria-label="Eventos guardados">
      <header className="ev-guardados__cabecera">
        <div>
          <h2 className="ev-guardados__titulo">
            <i className="bi bi-bookmark-fill" aria-hidden="true" />
            {eventos.length > 0
              ? `${eventos.length} ${eventos.length === 1 ? 'evento guardado' : 'eventos guardados'}`
              : 'Eventos guardados'}
          </h2>
          {eventos.length > 0 && <span className="ev-guardados__nota">Los que marcaste</span>}
        </div>

        {/* Las flechas solo con más de una tarjeta: con una sola mienten sobre
            lo que hay, igual que en el carrusel de imágenes. */}
        {eventos.length > 1 && (
          <div className="ev-guardados__flechas">
            <Button variant="ghost" size="sm" icon="chevron-left" onClick={() => correr(-1)} aria-label="Anteriores" />
            <Button variant="ghost" size="sm" icon="chevron-right" onClick={() => correr(1)} aria-label="Siguientes" />
          </div>
        )}

        <button
          type="button"
          className="va__ficha-cerrar"
          onClick={onCerrar}
          aria-label="Cerrar los guardados"
        >
          <i className="bi bi-x-lg" aria-hidden="true" />
        </button>
      </header>

      {eventos.length === 0 ? (
        <EmptyState
          titulo="Todavía no guardas eventos"
          icono="bookmark"
          acciones={
            <Button variant="accent" icon="compass" onClick={onExplorar}>
              Explorar el mapa
            </Button>
          }
        >
          Cuando encuentres algo que te interese, pulsa el marcador de guardar y aparecerá aquí.
        </EmptyState>
      ) : (
        <div className="ev-guardados__pista" ref={pistaRef}>
          {eventos.map((e) => (
            <article className="ev-guardados__tarjeta" key={e.id}>
              <button
                type="button"
                className="ev-guardados__abrir"
                onClick={() => onAbrir?.(e)}
              >
                <span
                  className="ev-guardados__categoria"
                  style={{ '--_color': colorDeCategoria(e.category_id) }}
                >
                  <i className={`bi bi-${iconoDeCategoria(e.category?.name)}`} aria-hidden="true" />
                  {e.category?.name}
                </span>
                <span className="ev-guardados__nombre">{e.name}</span>
                <span className="ev-guardados__meta">{cuando(e)}</span>
                <span className="ev-guardados__meta">{e.location}</span>
              </button>
              <Button
                variant="outline"
                size="sm"
                icon="geo-alt"
                onClick={() => onVerEnElMapa?.(e)}
                aria-label="Ver en el mapa"
                title="Ver en el mapa"
              />
            </article>
          ))}
        </div>
      )}
    </section>
  )
}

export default Guardados
