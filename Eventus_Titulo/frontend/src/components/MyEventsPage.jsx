import { useState, useEffect, useMemo } from 'react'
import { useAuth } from '../context/AuthContext'
import { API_BASE } from '../config'
import ConfirmModal from './ConfirmModal'
import { useMountTransition } from '../hooks/useMountTransition'
import { Cargando } from '../marca'
import Badge from '../ui/Badge'
import { diaLargo } from '../eventos/formato'
import { cuando, yaPaso } from '../eventos'
import { ESTADOS } from '../eventos/estados'
import { paraElMapa } from '../mapa/adaptador'

const MyEventsPage = ({
  isOpen, onClose, categories, onEventsChanged, onEditar,
  onEnviarARevision, avisoDeRevision,
}) => {
  const { authenticatedFetch } = useAuth()
  const [events, setEvents] = useState([])
  const [loading, setLoading] = useState(true)
  const [deletingId, setDeletingId] = useState(null)
  const [confirmDelete, setConfirmDelete] = useState(null)
  const shouldRender = useMountTransition(isOpen, 200)

  useEffect(() => {
    if (isOpen) {
      loadMyEvents()
      setConfirmDelete(null)
    }
  }, [isOpen])

  /*
   * Los eventos con la forma que espera `TarjetaEvento`.
   *
   * `GET /api/events/my/events` devuelve `EventResponseSimple`, o sea sin el
   * objeto `category` y con `image_url` en singular. El adaptador une la
   * categoría por id con las que ya llegan por prop —cero peticiones nuevas— y
   * convierte la imagen en la lista que espera el carrusel.
   */
  const eventosParaTarjeta = useMemo(
    () => paraElMapa(events, categories),
    [events, categories],
  )

  /*
   * Próximos y ya ocurridos, con la frontera de `formato.js` y no con una
   * comparación a mano. `yaPaso` mira el **final** del evento —y sin hora de
   * término, la medianoche de su día—, así que algo que empezó a las 18:00 no
   * pasa a «ya ocurrió» a las 18:01.
   */
  const proximos = useMemo(
    () => eventosParaTarjeta.filter((e) => !yaPaso(e)),
    [eventosParaTarjeta],
  )
  const pasados = useMemo(
    () => eventosParaTarjeta.filter((e) => yaPaso(e)),
    [eventosParaTarjeta],
  )

  const loadMyEvents = async () => {
    try {
      setLoading(true)
      const response = await authenticatedFetch(`${API_BASE}/events/my/events`)
      if (response.ok) {
        const data = await response.json()
        setEvents(data)
      }
    } catch (error) {
      console.error('Error cargando eventos:', error)
    } finally {
      setLoading(false)
    }
  }

  const handleDelete = (eventId, nombre) => {
    setConfirmDelete({
      nombre,
      onConfirm: async () => {
        setConfirmDelete(null)
        setDeletingId(eventId)
        try {
          const response = await authenticatedFetch(`${API_BASE}/events/${eventId}`, {
            method: 'DELETE'
          })
          if (response.ok) {
            setEvents(prev => prev.filter(e => e.id !== eventId))
            onEventsChanged?.()
          }
        } catch (error) {
          console.error('Error eliminando evento:', error)
        } finally {
          setDeletingId(null)
        }
      }
    })
  }

  if (!shouldRender) return null

  /*
   * Editar ya no se abre desde aquí.
   *
   * Aquí había un `EditEventModal` propio, y con él el problema de fondo: dos
   * formularios para el mismo dato. Ahora editar y crear son **el mismo**
   * (`eventos/CrearEvento.jsx`), así que esta pantalla solo pide abrirlo —
   * `onEditar`— y quien lo monta es `App`, igual que cuando se crea uno nuevo.
   *
   * La razón no es de aspecto: con dos formularios se arregla un mínimo en uno,
   * nadie se acuerda del otro, y el evento editado admite lo que el creado
   * rechaza. Ya pasó con el largo de la contraseña entre el formulario y el
   * backend.
   */

  return (
    <>
    {/*
      Un panel lateral, como el resto de las pantallas de organizador, y no el
      modal centrado del prototipo (9 de noviembre de 2026). Con otro estilo de
      botones y su propio pie, era la única pantalla del grupo que no se
      parecía a las demás; y en el celular, sus filas apretaban el motivo de un
      rechazo en una columna de tres palabras.
    */}
      <div className="va__ficha-cabecera">
        <div>
          <h2 className="va__ficha-titulo">Mis eventos</h2>
          <p className="va__ficha-lugar">Revisa, corrige o elimina tus eventos.</p>
        </div>
        <button type="button" className="va__ficha-cerrar" onClick={onClose} aria-label="Cerrar">
          <i className="bi bi-x-lg" aria-hidden="true" />
        </button>
      </div>
      <div className="va__ficha-cuerpo ev-perfil__cuerpo">
            {loading ? (
              <p className="ev-perfil__aviso">
                <Cargando size={20} etiqueta="" /> Cargando tus eventos…
              </p>
            ) : events.length === 0 ? (
              <p className="ev-perfil__aviso">
                <i className="bi bi-calendar-plus" aria-hidden="true" />
                Todavía no tienes eventos. Usa «Crear evento» para publicar el primero.
              </p>
            ) : (
              /*
                Las filas plegadas del prototipo, y no una rejilla de tarjetas.
                Esto es un cambio de criterio, no un ajuste de contenedor.

                Aquí había `TarjetaEvento` dentro de `col-md-6 col-lg-4`, y estaba
                mal por los dos lados. `PanelOrganizador.jsx` —que es la pantalla
                equivalente del prototipo— **no usa la tarjeta** para los eventos
                propios: usa `ev-panel__fila`, una fila compacta con el nombre, el
                cuándo y el dónde.

                Y tiene sentido: la tarjeta grande existe para convencer a alguien
                que no conoce el evento. En «tus eventos» los conoces todos, y lo
                que hace falta es verlos de un tirón para elegir cuál tocar. Cinco
                tarjetas con su carrusel son cinco pantallas de scroll para
                encontrar el que se quiere editar.

                Los eventos se separan en dos bloques —próximos y ya ocurridos—
                porque no se hace lo mismo con ellos: unos se editan y otros se
                miran. En una lista sola quedaban mezclados por fecha.
              */
              <>
                {/*
                  El rechazo del servidor al entregar. Lleva dentro qué falta —el
                  permiso del lugar, casi siempre— así que es justo lo que hace
                  falta leer aquí.
                */}
                {avisoDeRevision && (
                  <p className="ev-resenas__aviso" role="alert">
                    <i className="bi bi-exclamation-triangle" aria-hidden="true" />
                    <span>{avisoDeRevision}</span>
                  </p>
                )}

                <section className="ev-perfil__bloque">
                  {/* «Por delante» y no «Publicados»: aquí están también los que
                      esperan revisión o hay que corregir, cada uno con su estado. */}
                  <p className="ev-perfil__bloque-titulo">Por delante</p>
                  <div className="ev-perfil__plegado">
                    {proximos.length === 0 && (
                      <p className="ev-perfil__zona">Nada por delante ahora mismo.</p>
                    )}
                    {/*
                      Dos destinos por fila, y por eso la fila **no es un botón**
                      sino un contenedor con botones dentro: un `<button>` dentro
                      de otro no es HTML válido y el navegador lo deshace por su
                      cuenta —el de dentro sale fuera— dejando la fila partida.
                    */}
                    {proximos.map((event) => (
                      <div className="ev-misev" key={event.id}>
                      <div className="ev-panel__fila">
                        <button
                          type="button"
                          className="ev-perfil__evento"
                          onClick={() => onEditar?.(event)}
                        >
                          <span className="ev-perfil__evento-cuerpo">
                            <span className="ev-perfil__evento-nombre">
                              {event.name}
                              {/* «Promocionado» y no «Destacado», con la palabra
                                  del prototipo: lo segundo afirma un mérito que
                                  nadie ha juzgado, y lo primero dice la verdad de
                                  por qué está arriba. */}
                              {event.destacado && (
                                <Badge variant="brand" icon="megaphone">
                                  Promocionado
                                </Badge>
                              )}
                              {/*
                                El estado de la revisión, y **es la información
                                principal de la fila**: para el organizador la
                                pregunta de esta pantalla no es «qué eventos tengo»
                                sino «cuál de ellos se está viendo».

                                `publicado` no lleva distintivo. Es lo esperado, y
                                un distintivo verde en las cinco filas que están
                                bien deja de significar nada — el que importa es el
                                que se sale de lo normal.
                              */}
                              {ESTADOS[event.estado] && (
                                <Badge
                                  variant={ESTADOS[event.estado].variante}
                                  icon={ESTADOS[event.estado].icono}
                                >
                                  {ESTADOS[event.estado].titulo}
                                </Badge>
                              )}
                            </span>
                            <span className="ev-perfil__evento-meta">
                              {cuando(event)} · {event.location}
                            </span>
                          </span>
                          <i className="bi bi-chevron-right" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="ev-panel__fila-accion"
                          onClick={() => onEditar?.(event)}
                          /* El nombre del evento en la etiqueta: en una lista de
                             cinco hay cinco lápices, y «editar» a secas no dice
                             cuál se está pulsando. */
                          aria-label={`Editar ${event.name}`}
                          title="Editar"
                        >
                          {/* `pencil-square` y no `pencil`: el lápiz a secas es
                              una punta afilada en diagonal y se lee como algo que
                              corta. */}
                          <i className="bi bi-pencil-square" aria-hidden="true" />
                        </button>
                        {/*
                          Entregar a revisión. Solo en borrador y en rechazado:
                          desde publicado no hay nada que entregar, y desde
                          «en revisión» pulsarlo otra vez reiniciaría el plazo.
                        */}
                        {(event.estado === 'borrador' || event.estado === 'rechazado') && (
                          <button
                            type="button"
                            className="ev-panel__fila-accion"
                            onClick={() => onEnviarARevision?.(event)}
                            aria-label={`Enviar ${event.name} a revisión`}
                            title="Enviar a revisión"
                          >
                            <i className="bi bi-send" aria-hidden="true" />
                          </button>
                        )}
                        <button
                          type="button"
                          className="ev-panel__fila-accion"
                          onClick={() => handleDelete(event.id, event.name)}
                          disabled={deletingId === event.id}
                          aria-label={`Eliminar ${event.name}`}
                          title="Eliminar"
                        >
                          <i className="bi bi-trash" aria-hidden="true" />
                        </button>
                      </div>
                      {/*
                        El motivo del rechazo, a la vista y no detrás de un clic:
                        es lo único que dice qué corregir. Va **debajo de la fila**
                        y a todo el ancho; dentro, al lado de tres íconos, en el
                        celular quedaba en una columna de tres palabras.
                      */}
                      {event.estado === 'rechazado' && event.motivo_rechazo && (
                        <p className="ev-misev__motivo">
                          <i className="bi bi-exclamation-circle" aria-hidden="true" />
                          <span>
                            <strong>Qué corregir:</strong> {event.motivo_rechazo}
                            {/* Cuánto queda para corregirlo: son 15 días corridos,
                                porque conseguir un permiso no se hace en dos. */}
                            {event.plazo_para_corregir && (
                              <>
                                {' · '}
                                {event.plazo_vencido
                                  ? 'se acabó el plazo para corregirlo'
                                  : `tienes hasta el ${diaLargo(event.plazo_para_corregir)}`}
                              </>
                            )}
                          </span>
                        </p>
                      )}
                      </div>
                    ))}
                  </div>
                </section>

                {pasados.length > 0 && (
                  <section className="ev-perfil__bloque">
                    <p className="ev-perfil__bloque-titulo">Ya ocurrieron</p>
                    <div className="ev-perfil__plegado">
                      {/* Sin lápiz ni papelera: editar la fecha de algo que ya
                          pasó no arregla nada, y borrarlo se lleva por delante
                          las reseñas que dejó la gente que fue. Se puede mirar,
                          que es lo que se hace con el historial. */}
                      {pasados.map((event) => (
                        <button
                          type="button"
                          className="ev-perfil__evento ev-perfil__evento--pasado"
                          key={event.id}
                          onClick={() => onEditar?.(event)}
                        >
                          <span className="ev-perfil__evento-cuerpo">
                            <span className="ev-perfil__evento-nombre">{event.name}</span>
                            <span className="ev-perfil__evento-meta">{cuando(event)}</span>
                          </span>
                          <i className="bi bi-chevron-right" aria-hidden="true" />
                        </button>
                      ))}
                    </div>
                  </section>
                )}
              </>
            )}
      </div>

    {/* Fuera del panel: el diálogo de confirmar va por encima de todo. */}
    {confirmDelete && (
      <ConfirmModal
        /*
         * Decía «Esta acción no se puede deshacer», y desde el borrado suave del
         * 23 de agosto de 2026 eso es impreciso: el evento **sigue en la base**
         * con su fecha de baja, y sus me gusta, guardados y RSVP no se pierden.
         * Lo que no hay es forma de recuperarlo desde la aplicación.
         *
         * El texto dice las dos cosas que le importan a quien pulsa: que
         * desaparece para todo el mundo, y que desde aquí no vuelve.
         */
        title={`¿Eliminar «${confirmDelete.nombre}»?`}
        message="Dejará de aparecer para todo el mundo, y no podrás recuperarlo desde aquí."
        confirmText="Eliminar"
        variant="danger"
        onConfirm={confirmDelete.onConfirm}
        onCancel={() => setConfirmDelete(null)}
      />
    )}
    </>
  )
}

export default MyEventsPage
