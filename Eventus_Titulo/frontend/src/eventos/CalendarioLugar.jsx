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
 * ------------------------------------------------------------------------
 * La lista es la del mes que se mira, no la del lugar entero
 * ------------------------------------------------------------------------
 * Antes la lista de abajo traía **todo** lo del recinto, empezando por lo más
 * viejo. Mirando noviembre de 2026 salía primero «21 nov · ya pasó»… y era de
 * 2025: sin año en la fecha, se leía como un error. Daniel lo pidió entendible
 * (9 de noviembre de 2026) y la regla quedó así:
 *
 *   - La lista enseña lo del mes que está a la vista, así que su fecha no
 *     necesita año: es la del título.
 *   - Pulsar un día con eventos deja solo los de ese día, en vez de abrir el
 *     primero a ciegas cuando hay dos.
 *   - Un mes vacío lo dice y ofrece saltar al más cercano que tenga algo.
 *
 * Lo que ya ocurrió se sigue mostrando, atenuado y con un «ya pasó»: un sitio
 * sin nada detrás y uno con cuatro eventos el mes pasado no son lo mismo, pero
 * ofrecerlo como si todavía se pudiera ir sería engañar.
 */

const DIAS = ['L', 'M', 'M', 'J', 'V', 'S', 'D']

const nombreMes = new Intl.DateTimeFormat('es-CL', { month: 'long', year: 'numeric' })
const nombreDia = new Intl.DateTimeFormat('es-CL', { weekday: 'long', day: 'numeric', month: 'long' })

/**
 * Mayúscula solo al principio: «Noviembre de 2026».
 *
 * Lo hacía el CSS con `text-transform: capitalize`, que sube la inicial de
 * **cada** palabra y dejaba «Noviembre De 2026».
 */
const conMayuscula = (texto) => texto.charAt(0).toUpperCase() + texto.slice(1)

/** Clave año-mes-día en horario local; `toISOString` cambiaría de día por UTC. */
const clave = (fecha) => {
  const d = new Date(fecha)
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
}

/** Lunes = 0. `getDay()` da domingo = 0. */
const columna = (fecha) => (fecha.getDay() + 6) % 7

const mismoMes = (fecha, mes) => {
  const d = new Date(fecha)
  return d.getFullYear() === mes.getFullYear() && d.getMonth() === mes.getMonth()
}

const cuantos = (n) => `${n} evento${n === 1 ? '' : 's'}`

const CalendarioLugar = ({ eventos = [], eventoDelDia, onSeleccionar }) => {
  // Todos los que se muestran: el del día más los demás del mismo lugar.
  const todos = useMemo(() => {
    const lista = eventoDelDia ? [eventoDelDia, ...eventos] : eventos
    return [...lista].sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at))
  }, [eventos, eventoDelDia])

  /*
   * Se abre en el mes del evento que estás viendo, y si no hay, en el actual.
   * Antes se abría en el del primero de la lista, que con pasado dentro puede
   * ser otro mes: mirabas un evento de agosto y el calendario aparecía en julio,
   * enseñando lo que ya no se puede hacer.
   */
  const [mesVisible, setMesVisible] = useState(() => {
    const referencia = new Date(eventoDelDia?.starts_at ?? Date.now())
    return new Date(referencia.getFullYear(), referencia.getMonth(), 1)
  })

  // El día pulsado, si hay uno. Su clave, no la fecha: es lo que indexa `porDia`.
  const [diaElegido, setDiaElegido] = useState(null)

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

  const delMes = useMemo(() => todos.filter((e) => mismoMes(e.starts_at, mesVisible)), [todos, mesVisible])

  /*
   * Adónde saltar desde un mes vacío: el siguiente con algo y, si no hay
   * ninguno por delante, el anterior. Sin esto, encontrar el próximo evento de un
   * lugar con uno cada tres meses era pulsar la flecha a ciegas.
   */
  const { siguiente, anterior } = useMemo(() => {
    const inicioDelMes = new Date(mesVisible.getFullYear(), mesVisible.getMonth(), 1)
    const inicioDelSiguiente = new Date(mesVisible.getFullYear(), mesVisible.getMonth() + 1, 1)
    return {
      siguiente: todos.find((e) => new Date(e.starts_at) >= inicioDelSiguiente),
      anterior: [...todos].reverse().find((e) => new Date(e.starts_at) < inicioDelMes),
    }
  }, [todos, mesVisible])

  const hoy = clave(new Date())

  const irAlMes = (fecha) => {
    const d = new Date(fecha)
    setDiaElegido(null)
    setMesVisible(new Date(d.getFullYear(), d.getMonth(), 1))
  }

  const cambiarMes = (delta) =>
    irAlMes(new Date(mesVisible.getFullYear(), mesVisible.getMonth() + delta, 1))

  if (todos.length === 0) {
    return (
      <p className="ev-cal__vacio">
        No hay más eventos programados en este lugar por ahora.
      </p>
    )
  }

  const titulo = conMayuscula(nombreMes.format(mesVisible))
  const lista = diaElegido ? porDia.get(diaElegido) ?? [] : delMes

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
        <span className="ev-cal__mes">{titulo}</span>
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
          const elegido = k === diaElegido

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
            elegido ? 'ev-cal__dia--elegido' : '',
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
              aria-pressed={elegido}
              onClick={() => {
                // Un día de otro mes lleva a ese mes con el día ya elegido.
                if (deOtroMes) setMesVisible(new Date(fecha.getFullYear(), fecha.getMonth(), 1))
                setDiaElegido(elegido ? null : k)
              }}
              aria-label={`${cuantos(delDia.length)} el ${fecha.getDate()}: ${delDia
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

      {/* Lo que significa cada color, a la vista. Sin esto, el gris de «ya
          pasó» y el lima de «el que estás viendo» había que adivinarlos. */}
      <ul className="ev-cal__leyenda" aria-label="Qué significa cada color">
        <li><span className="ev-cal__muestra ev-cal__muestra--con-evento" aria-hidden="true" />Con eventos</li>
        <li><span className="ev-cal__muestra ev-cal__muestra--pasado" aria-hidden="true" />Ya pasó</li>
        {eventoDelDia && (
          <li><span className="ev-cal__muestra ev-cal__muestra--actual" aria-hidden="true" />El que estás viendo</li>
        )}
        <li><span className="ev-cal__muestra ev-cal__muestra--hoy" aria-hidden="true" />Hoy</li>
      </ul>

      <div className="ev-cal__lista-cabecera">
        <p className="ev-cal__lista-titulo">
          {diaElegido
            ? `${conMayuscula(nombreDia.format(new Date(lista[0]?.starts_at)))} · ${cuantos(lista.length)}`
            : `En ${nombreMes.format(mesVisible)} · ${cuantos(delMes.length)}`}
        </p>
        {diaElegido && (
          <button type="button" className="ev-cal__ver-mes" onClick={() => setDiaElegido(null)}>
            Ver todo el mes
          </button>
        )}
      </div>

      {lista.length === 0 ? (
        <div className="ev-cal__mes-vacio">
          <p>No hay eventos aquí en {nombreMes.format(mesVisible)}.</p>
          {(siguiente ?? anterior) && (
            <button
              type="button"
              className="ev-cal__ver-mes"
              onClick={() => irAlMes((siguiente ?? anterior).starts_at)}
            >
              {siguiente ? 'Ir al próximo mes con eventos' : 'Ir al último mes con eventos'}
              {' · '}
              {nombreMes.format(new Date((siguiente ?? anterior).starts_at))}
            </button>
          )}
        </div>
      ) : (
        <ul className="ev-cal__lista">
          {lista.map((e) => {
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
                      {new Intl.DateTimeFormat('es-CL', { weekday: 'short' }).format(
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
      )}
    </div>
  )
}

export default CalendarioLugar
