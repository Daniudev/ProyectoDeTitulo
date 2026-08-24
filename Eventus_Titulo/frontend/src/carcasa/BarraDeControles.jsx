import { useRef } from 'react'

import Button from '../ui/Button'
import ThemeToggle from '../ui/ThemeToggle'
import { Cargando, Logo } from '../marca'
import { desborda, useArrastreHorizontal, useSobra, velo } from './ayudantes'

/*
 * Las ventanas temporales que se ofrecen.
 *
 * 14 días es la de por defecto de la API (`routes/events.py`), así que al abrir
 * la app el chip marcado coincide con lo que se está viendo — si no, la pantalla
 * diría que no hay filtro mientras sí lo hay.
 *
 * `0` significa sin ventana, o sea el histórico completo: es la única forma de
 * ver los eventos pasados desde la pantalla.
 */
export const VENTANAS = [
  { dias: 7, etiqueta: 'Esta semana' },
  { dias: 14, etiqueta: 'Dos semanas' },
  { dias: 30, etiqueta: 'Este mes' },
  { dias: 0, etiqueta: 'Todo' },
]

/**
 * La barra flotante sobre el mapa: menú, buscador, tema y filtros.
 *
 * Extraída de `prototipo/VistaApp.jsx` (bloque `va__controles`) con sus clases
 * y sus tamaños intactos. Sustituye a `SearchBar.jsx`, que era la barra de la
 * app vieja.
 *
 * ------------------------------------------------------------------------
 * Tres detalles del prototipo que son decisiones, no adorno
 * ------------------------------------------------------------------------
 * **El logo es el indicador de carga.** A la izquierda del campo había una
 * segunda lupa, igual que la del botón; ahora va la marca, y mientras se busca
 * se convierte en `Cargando`. Una sola señal de carga y no dos.
 *
 * **En el botón del menú va un punto, no un número.** Su comentario: «aquí solo
 * hace falta saber que hay algo, y un número de dos cifras sobre un botón de
 * 42 px no se lee». Queda preparado para cuando exista backend de
 * notificaciones; hoy `avisos` llega en 0 y el punto no se pinta.
 *
 * **Los filtros llevan velo en los extremos.** `useSobra` mide cuánto contenido
 * sobra por cada lado y el CSS pinta un degradado allí. Sin eso, una tira con
 * más chips de los que caben no da ninguna pista de que hay más.
 *
 * ------------------------------------------------------------------------
 * Una divergencia deliberada, y conviene que se sepa
 * ------------------------------------------------------------------------
 * En el prototipo **el buscador solo aparece con sesión iniciada**; sin ella se
 * pone el isotipo en su lugar. Aquí el buscador se enseña siempre.
 *
 * No es un descuido: `GET /api/events/?search=` es público, y esconder la
 * búsqueda a quien llega sin cuenta le quitaría la única forma de encontrar algo
 * en un mapa a pantalla completa. Sería perder una capacidad que ya existe, y
 * eso es distinto de respetar un diseño. Si se decide gatear la búsqueda, este
 * es el sitio y la razón hay que escribirla.
 *
 * Lo que sí se conserva del original: sin sesión, además del buscador, se
 * enseña la marca — que es lo que dice en qué sitio estás cuando el mapa ocupa
 * todo.
 */
const BarraDeControles = ({
  registrado = false,
  busqueda = '',
  onBusqueda,
  onBuscar,
  buscando = false,
  categorias = [],
  categoria = 'Todos',
  onCategoria,
  ventanas = VENTANAS,
  ventanaDias,
  onVentana,
  avisos = 0,
  onAbrirMenu,
  preferenciaTema,
  onTema,
}) => {
  const filtrosRef = useRef(null)
  const ventanasRef = useRef(null)

  const filtrosSobran = useSobra(filtrosRef, 'x', [registrado, categorias.length])
  const filtros = useArrastreHorizontal(filtrosRef, desborda(filtrosSobran))

  const ventanasSobran = useSobra(ventanasRef, 'x', [ventanas.length])
  const arrastreVentanas = useArrastreHorizontal(ventanasRef, desborda(ventanasSobran))

  return (
    <div className="va__controles">
      <div className="va__fila">
        <button
          type="button"
          className="va__redondo"
          onClick={onAbrirMenu}
          aria-label={
            avisos > 0 ? `Abrir el menú. ${avisos} notificaciones sin leer` : 'Abrir el menú'
          }
        >
          <i className="bi bi-list" aria-hidden="true" />
          {/* El punto y no el número: ver la nota de arriba. */}
          {registrado && avisos > 0 && <span className="va__redondo-punto" aria-hidden="true" />}
        </button>

        <div className="va__buscador">
          {buscando ? (
            <Cargando size={18} className="va__buscador-marca" etiqueta="Buscando eventos" />
          ) : (
            <Logo size={18} className="va__buscador-marca" />
          )}
          <input
            type="search"
            placeholder="Buscar eventos…"
            value={busqueda}
            onChange={(e) => onBusqueda?.(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && onBuscar?.()}
            aria-label="Buscar eventos"
          />
          <Button
            variant="primary"
            icon="search"
            disabled={buscando}
            onClick={onBuscar}
            aria-label="Buscar"
          />
        </div>

        <ThemeToggle variante="ciclo" preferencia={preferenciaTema} onChange={onTema} />
      </div>

      <div
        className={`va__filtros${desborda(filtrosSobran) ? ' va__filtros--desborda' : ''}${
          filtros.arrastrando ? ' va__filtros--arrastrando' : ''
        }`}
        style={velo(filtrosSobran)}
        ref={filtrosRef}
        {...filtros.manejadores}
      >
        {['Todos', ...categorias.map((c) => c.name)].map((c) => (
          <button
            key={c}
            type="button"
            className="va__chip"
            aria-pressed={categoria === c}
            onClick={() => onCategoria?.(c)}
          >
            {c}
          </button>
        ))}
      </div>

      {/*
        Las ventanas temporales, en su propia fila de chips.

        No están en el prototipo como fila, pero su lógica sí: tiene
        `DIAS_DEL_MAPA` y `DIAS_DEL_MAPA_PROMOCIONADO`, o sea que ya pensaba en
        el mapa como una ventana hacia delante. Esto es esa idea puesta donde se
        pueda cambiar, y usa la misma clase `va__chip` que las categorías para
        que sea el mismo objeto y no una fila con otro aspecto.
      */}
      {ventanas.length > 0 && (
        <div
          className={`va__filtros${desborda(ventanasSobran) ? ' va__filtros--desborda' : ''}${
            arrastreVentanas.arrastrando ? ' va__filtros--arrastrando' : ''
          }`}
          style={velo(ventanasSobran)}
          ref={ventanasRef}
          role="group"
          aria-label="Filtrar por fecha"
          {...arrastreVentanas.manejadores}
        >
          {ventanas.map(({ dias, etiqueta }) => (
            <button
              key={dias}
              type="button"
              className="va__chip"
              aria-pressed={ventanaDias === dias}
              onClick={() => onVentana?.(dias)}
            >
              {etiqueta}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export default BarraDeControles
