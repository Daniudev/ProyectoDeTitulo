import { useEffect, useRef } from 'react'

import Button from '../ui/Button'
import ThemeToggle from '../ui/ThemeToggle'
import { Cargando, Logo } from '../marca'
import { desborda, useArrastreHorizontal, useSobra, velo } from './ayudantes'

/*
 * Las ventanas temporales que se ofrecen. **Tienen signo**, y el signo es la
 * decisión de Daniel del 28-08-2026: el mapa enseña lo que está en marcha y lo que
 * viene, y nunca las dos cosas a la vez que lo que ya pasó.
 *
 * 14 días es la de por defecto de la API (`routes/events.py`), así que al abrir la
 * app el chip marcado coincide con lo que se está viendo — si no, la pantalla diría
 * que no hay filtro mientras sí lo hay.
 *
 * ------------------------------------------------------------------------
 * «Todo» son 365 días y ya no 0
 * ------------------------------------------------------------------------
 * `ventana_dias=0` desactiva la ventana entera y devuelve el histórico, o sea
 * trescientos y pico de pines de cosas que ya ocurrieron. Eso era «Todo» hasta hoy,
 * y es justo lo que se quita: un mapa lleno de eventos a los que ya no se puede ir
 * no ayuda a decidir a dónde ir.
 *
 * 365 no es un número redondo elegido a ojo, es **el techo de la API**
 * (`ge=-365, le=365`). O sea que este chip sigue significando «todo lo que el mapa
 * puede enseñar», solo que ahora eso empieza en hoy.
 *
 * El `0` no desaparece del backend: lo siguen usando el calendario del recinto, las
 * estadísticas y el pipeline de ML, que sí quieren el histórico.
 *
 * ------------------------------------------------------------------------
 * «Ya pasaron» son cinco días hacia atrás, y es para reseñar
 * ------------------------------------------------------------------------
 * Negativo quiere decir hacia atrás y **solo lo terminado**. Existe porque quitar
 * lo pasado del mapa quitaba también la forma de encontrarlo, y encontrarlo es lo
 * que hace falta para dejar una reseña de algo a lo que fuiste.
 *
 * Cinco días y no treinta: una reseña se escribe con el recuerdo fresco, y una
 * ventana larga vuelve a llenar el mapa por otra puerta.
 */
export const VENTANAS = [
  { dias: 7, etiqueta: 'Esta semana' },
  { dias: 14, etiqueta: 'Dos semanas' },
  { dias: 30, etiqueta: 'Este mes' },
  { dias: 365, etiqueta: 'Todo' },
  { dias: -5, etiqueta: 'Ya pasaron' },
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
/**
 * Los filtros que salieron de interpretar la búsqueda, como etiquetas pequeñas que
 * se quitan.
 *
 * Van **debajo** de las dos filas de chips y no encima: primero se ve con qué se
 * está mirando el mapa —categoría y ventana—, y después lo que la búsqueda le
 * agregó. Daniel descartó dos versiones antes: «Entendí», que hablaba de la máquina,
 * y una fila grande con rótulo encima de los filtros, que ocupaba demasiado.
 *
 * La categoría no se repite acá: la que leyó el clasificador queda marcada en la
 * fila de categorías, que es donde se cambia, y una segunda copia solo competiría
 * con ella.
 */
const FiltrosAplicados = ({ datos, onQuitar, onLimpiar }) => {
  const etiquetas = []
  if (datos.comuna) etiquetas.push({ parte: 'comuna', texto: datos.comuna, icono: 'geo-alt' })
  if (datos.cuando) etiquetas.push({ parte: 'cuando', texto: datos.cuando, icono: 'calendar3' })
  if (datos.gratis) etiquetas.push({ parte: 'gratis', texto: 'Gratis', icono: 'tag' })
  if (datos.precio_max)
    etiquetas.push({
      parte: 'precio',
      texto: `Hasta $${datos.precio_max.toLocaleString('es-CL')}`,
      icono: 'tag',
    })
  // Las palabras sueltas filtran solo si no hubo categoría: ver `palabrasQueFiltran`.
  const palabras = datos.categoria || datos.sinPalabras ? [] : (datos.terminos_libres ?? [])
  if (palabras.length > 0)
    etiquetas.push({ parte: 'terminos', texto: `«${palabras.join(' ')}»`, icono: 'search' })
  if (etiquetas.length === 0) return null

  return (
    <div className="va__aplicados" role="group" aria-label="Filtros de la búsqueda">
      {etiquetas.map((c) => (
        <button
          key={c.parte}
          type="button"
          className="va__aplicado"
          onClick={() => onQuitar?.(c.parte)}
          aria-label={`Quitar el filtro ${c.texto}`}
        >
          <i className={`bi bi-${c.icono}`} aria-hidden="true" />
          {c.texto}
          <i className="bi bi-x-lg va__aplicado-quitar" aria-hidden="true" />
        </button>
      ))}
      {etiquetas.length > 1 && (
        <button type="button" className="va__aplicados-limpiar" onClick={onLimpiar}>
          Limpiar
        </button>
      )}
    </div>
  )
}

/*
 * Las flechas de una tira de filtros, para el ratón.
 *
 * La tira ya se movía con la rueda y arrastrando, y el degradado del borde avisa
 * de que hay más; pero nada de eso se descubre mirando. En el recorrido del 9 de
 * noviembre de 2026, a 1440 px, «Familiar» en adelante quedaba cortado y nada
 * invitaba a buscarlo. Una flecha sí se ve, y dice hacia dónde.
 *
 * Solo aparecen hacia el lado en que queda algo, y solo con puntero fino (ver el
 * CSS): con el dedo, deslizar ya es el gesto natural.
 */
const Flechas = ({ tiraRef, sobra }) => {
  const mover = (cuanto) => tiraRef.current?.scrollBy({ left: cuanto, behavior: 'smooth' })
  return (
    <>
      {sobra.inicio > 0 && (
        <button
          type="button"
          className="va__tira-flecha va__tira-flecha--inicio"
          onClick={() => mover(-220)}
          aria-label="Ver los anteriores"
          tabIndex={-1}
        >
          <i className="bi bi-chevron-left" aria-hidden="true" />
        </button>
      )}
      {sobra.fin > 0 && (
        <button
          type="button"
          className="va__tira-flecha va__tira-flecha--fin"
          onClick={() => mover(220)}
          aria-label="Ver más"
          tabIndex={-1}
        >
          <i className="bi bi-chevron-right" aria-hidden="true" />
        </button>
      )}
    </>
  )
}

const BarraDeControles = ({
  registrado = false,
  busqueda = '',
  onBusqueda,
  onBuscar,
  interpretacion = null,
  onQuitarInterpretacion,
  onLimpiarInterpretacion,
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

  /*
   * La categoría elegida, siempre a la vista. Cuando la pone la búsqueda y no un
   * toque, puede ser una que estaba fuera de la fila —«Música» queda a la derecha—,
   * y marcada pero invisible es como no haberla marcado: la búsqueda filtraba por
   * algo que no se veía.
   */
  useEffect(() => {
    const fila = filtrosRef.current
    const puesta = fila?.querySelector('.va__chip[aria-pressed="true"]')
    if (!fila || !puesta) return
    const izquierda = puesta.offsetLeft - fila.offsetLeft
    const fuera = izquierda < fila.scrollLeft || izquierda + puesta.offsetWidth > fila.scrollLeft + fila.clientWidth
    if (fuera) fila.scrollTo({ left: Math.max(0, izquierda - 24), behavior: 'smooth' })
  }, [categoria])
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

      <div className="va__tira">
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
      <Flechas tiraRef={filtrosRef} sobra={filtrosSobran} />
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
        <div className="va__tira">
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
        <Flechas tiraRef={ventanasRef} sobra={ventanasSobran} />
        </div>
      )}

      {interpretacion && (
        <FiltrosAplicados
          datos={interpretacion}
          onQuitar={onQuitarInterpretacion}
          onLimpiar={onLimpiarInterpretacion}
        />
      )}
    </div>
  )
}

export default BarraDeControles
