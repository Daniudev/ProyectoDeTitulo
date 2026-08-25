import { useMemo, useState } from 'react'
import { hora, yaPaso } from './formato'
import { iconoDeCategoria } from '../mapa/categorias'

/**
 * Calendario de lo que ocurre en un lugar.
 *
 * El punto de partida es que **un pin del mapa no es un evento, es un sitio
 * donde pasan cosas**. Hoy el mapa muestra el evento del día y esconde el
 * resto; aquí se ven todos los del mismo lugar repartidos en el mes, que es la
 * forma natural de responder «¿y qué más hay acá?».
 *
 * La cuadrícula empieza en lunes, como los calendarios en Chile, no en domingo
 * como el que trae `Date` por defecto.
 *
 * Aquí caben dos semanas de pasado (ver `ventanas.js`), y lo que ya ocurrió se
 * dice: atenuado y con un «ya pasó». Un sitio sin nada detrás y un sitio con
 * cuatro eventos el mes pasado no son lo mismo, y esa es media respuesta a «¿qué
 * tal este lugar?»; pero ofrecerlo como si todavía se pudiera ir sería engañar.
 */

const DIAS = ['L', 'M', 'M', 'J', 'V', 'S', 'D']

const nombreMes = new Intl.DateTimeFormat('es-CL', { month: 'long', year: 'numeric' })

/** Clave año-mes-día en horario local; `toISOString` cambiaría de día por UTC. */
const clave = (fecha) => {
  const d = new Date(fecha)
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
}

/** Lunes = 0. `getDay()` da domingo = 0. */
const columna = (fecha) => (fecha.getDay() + 6) % 7

const CalendarioLugar = ({ eventos = [], eventoDelDia, onSeleccionar }) => {
  // Todos los que se muestran: el del día más los próximos del mismo lugar.
  const todos = useMemo(() => {
    const lista = eventoDelDia ? [eventoDelDia, ...eventos] : eventos
    return [...lista].sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at))
  }, [eventos, eventoDelDia])

  /*
   * Se abre en el mes del evento que estás viendo, y si no hay, en el actual.
   * Antes se abría en el del primero de la lista, que con dos semanas de pasado
   * dentro puede ser el mes anterior: mirabas un evento de agosto y el
   * calendario aparecía en julio, enseñando lo que ya no se puede hacer.
   */
  const [mesVisible, setMesVisible] = useState(() => {
    const referencia = new Date(eventoDelDia?.starts_at ?? Date.now())
    return new Date(referencia.getFullYear(), referencia.getMonth(), 1)
  })

  /** Los eventos de cada día, indexados para no recorrer la lista por celda. */
  const porDia = useMemo(() => {
    const mapa = new Map()
    for (const e of todos) {
      const k = clave(e.starts_at)
      if (!mapa.has(k)) mapa.set(k, [])
      mapa.get(k).push(e)
    }
    return mapa
  }, [todos])

  /** Seis semanas fijas: el alto del calendario no salta al cambiar de mes. */
  const celdas = useMemo(() => {
    const primero = new Date(mesVisible.getFullYear(), mesVisible.getMonth(), 1)
    const inicio = new Date(primero)
    inicio.setDate(1 - columna(primero))

    return Array.from({ length: 42 }, (_, i) => {
      const dia = new Date(inicio)
      dia.setDate(inicio.getDate() + i)
      return {
        fecha: dia,
        deOtroMes: dia.getMonth() !== mesVisible.getMonth(),
        eventos: porDia.get(clave(dia)) ?? [],
      }
    })
  }, [mesVisible, porDia])

  const hoy = clave(new Date())

  const cambiarMes = (delta) =>
    setMesVisible((m) => new Date(m.getFullYear(), m.getMonth() + delta, 1))

  if (todos.length === 0) {
    return (
      <p className="ev-cal__vacio">
        No hay más eventos programados en este lugar por ahora.
      </p>
    )
  }

  return (
    <div className="ev-cal">
      <div className="ev-cal__cabecera">
        <button
          type="button"
          className="ev-cal__nav"
          onClick={() => cambiarMes(-1)}
          aria-label="Mes anterior"
        >
          <i className="bi bi-chevron-left" aria-hidden="true" />
        </button>
        <span className="ev-cal__mes">{nombreMes.format(mesVisible)}</span>
        <button
          type="button"
          className="ev-cal__nav"
          onClick={() => cambiarMes(1)}
          aria-label="Mes siguiente"
        >
          <i className="bi bi-chevron-right" aria-hidden="true" />
        </button>
      </div>

      <div className="ev-cal__rejilla" role="grid" aria-label="Días con eventos">
        {DIAS.map((d, i) => (
          <span className="ev-cal__dia-nombre" key={`${d}-${i}`} aria-hidden="true">
            {d}
          </span>
        ))}

        {celdas.map(({ fecha, deOtroMes, eventos: delDia }) => {
          const k = clave(fecha)
          const tiene = delDia.length > 0
          const esHoy = k === hoy
          const esElDelDia = delDia.some((e) => e.id === eventoDelDia?.id)

          // Un día cuyos eventos ya terminaron todos se marca aparte: la
          // cuadrícula tiene que distinguir «aquí hubo algo» de «aquí habrá».
          const pasado = tiene && delDia.every((e) => yaPaso(e))

          const clases = [
            'ev-cal__dia',
            deOtroMes ? 'ev-cal__dia--fuera' : '',
            tiene ? 'ev-cal__dia--con-evento' : '',
            pasado ? 'ev-cal__dia--pasado' : '',
            esElDelDia ? 'ev-cal__dia--actual' : '',
            esHoy ? 'ev-cal__dia--hoy' : '',
          ]
            .filter(Boolean)
            .join(' ')

          // Un día sin eventos no es interactivo: no hay nada que abrir.
          if (!tiene) {
            return (
              <span className={clases} key={k}>
                {fecha.getDate()}
              </span>
            )
          }

          return (
            <button
              type="button"
              className={clases}
              key={k}
              onClick={() => onSeleccionar?.(delDia[0])}
              aria-label={`${delDia.length} evento${delDia.length > 1 ? 's' : ''} el ${fecha.getDate()}: ${delDia
                .map((e) => e.name)
                .join(', ')}`}
            >
              {fecha.getDate()}
              <span className="ev-cal__marca" aria-hidden="true">
                {delDia.length > 1 ? delDia.length : ''}
              </span>
            </button>
          )
        })}
      </div>

      {/* El calendario sitúa; la lista es la que se puede leer y elegir con
          calma. Las dos vías llevan al mismo sitio. */}
      <ul className="ev-cal__lista">
        {todos.map((e) => {
          const esElDelDia = e.id === eventoDelDia?.id
          const pasado = yaPaso(e)
          return (
            <li key={e.id}>
              <button
                type="button"
                className={`ev-cal__item${esElDelDia ? ' ev-cal__item--actual' : ''}${
                  pasado ? ' ev-cal__item--pasado' : ''
                }`}
                onClick={() => onSeleccionar?.(e)}
              >
                <span className="ev-cal__item-fecha">
                  <strong>{new Date(e.starts_at).getDate()}</strong>
                  <small>
                    {new Intl.DateTimeFormat('es-CL', { month: 'short' }).format(
                      new Date(e.starts_at),
                    )}
                  </small>
                </span>
                <span className="ev-cal__item-cuerpo">
                  <span className="ev-cal__item-nombre">
                    <i className={`bi bi-${iconoDeCategoria(e.category?.name)}`} aria-hidden="true" />
                    {e.name}
                  </span>
                  <span className="ev-cal__item-meta">
                    {hora(e.starts_at)}
                    {e.ends_at ? ` a ${hora(e.ends_at)}` : ''}
                    {pasado ? ' · ya pasó' : ''}
                    {esElDelDia ? ' · es el que estás viendo' : ''}
                  </span>
                </span>
                <i className="bi bi-chevron-right ev-cal__item-flecha" aria-hidden="true" />
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export default CalendarioLugar
