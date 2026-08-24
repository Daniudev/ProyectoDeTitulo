import { useState, useEffect } from 'react'
import { useAuth } from '../context/AuthContext'
import { useMountTransition } from '../hooks/useMountTransition'
import { API_BASE } from '../config'
import { Cargando } from '../marca'
import { conOrigen } from '../mapa/adaptador'
import Button from '../ui/Button'
import Card, { CardBody } from '../ui/Card'
import Modal from '../ui/Modal'

const TYPE_LABELS = {
  fraude:      'Evento fraudulento',
  inapropiado: 'Contenido inapropiado',
  tecnico:     'Error técnico',
  otro:        'Otro',
}

const AdminPanel = ({ isOpen, onClose, pendientes = [], onResolver }) => {
  const { authenticatedFetch } = useAuth()
  const [tickets, setTickets] = useState([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [filterResolved, setFilterResolved] = useState('')
  const [actionLoading, setActionLoading] = useState(null)
  const [forbidden, setForbidden] = useState(false)
  const shouldRender = useMountTransition(isOpen, 200)

  useEffect(() => {
    if (isOpen) {
      loadTickets()
    }
  }, [filterResolved, isOpen])

  const loadTickets = async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({ per_page: 50 })
      if (filterResolved !== '') params.append('resolved', filterResolved)
      const response = await authenticatedFetch(`${API_BASE}/support/admin/?${params}`)
      if (response.status === 403) {
        setForbidden(true)
        return
      }
      if (response.ok) {
        const data = await response.json()
        setTickets(data.tickets)
        setTotal(data.total)
      }
    } catch (e) {
      console.error('Error cargando tickets:', e)
    } finally {
      setLoading(false)
    }
  }

  /*
   * Reabrir un ticket resuelto.
   *
   * El backend lo tiene desde el 24 de agosto y la pantalla no lo ofrecía: era
   * funcionalidad construida y sin usar. Y hace falta porque **resolver es una
   * opinión, no un hecho**: a veces el problema no era el que se creía o volvió
   * a pasar, y sin reabrir la única salida es que la persona abra otro ticket y
   * se pierda el hilo del original.
   */
  const handleReabrir = async (ticketId) => {
    setActionLoading(ticketId)
    try {
      const response = await authenticatedFetch(`${API_BASE}/support/${ticketId}/reabrir`, {
        method: 'POST',
      })
      if (response.ok) {
        setTickets((prev) => prev.map((t) => (t.id === ticketId ? { ...t, resolved: false } : t)))
      }
    } catch (e) {
      console.error('Error reabriendo ticket:', e)
    } finally {
      setActionLoading(null)
    }
  }

  const handleResolve = async (ticketId) => {
    setActionLoading(ticketId)
    try {
      const response = await authenticatedFetch(`${API_BASE}/support/${ticketId}/resolve`, {
        method: 'POST',
      })
      if (response.ok) {
        setTickets(prev => prev.map(t =>
          t.id === ticketId ? { ...t, resolved: true } : t
        ))
      }
    } catch (e) {
      console.error('Error resolviendo ticket:', e)
    } finally {
      setActionLoading(null)
    }
  }

  const openCount    = tickets.filter(t => !t.resolved).length
  const resolvedCount = tickets.filter(t => t.resolved).length

  if (!shouldRender) return null

  return (
    <Modal
      title="Panel de administración"
      subtitle="Incidentes reportados"
      size="xl"
      onClose={onClose}
      className={isOpen ? 'overlay-anim-enter' : 'overlay-anim-exit'}
    >
      <div>
            {forbidden ? (
              <div className="alert alert-danger">
                <i className="bi bi-lock me-2"></i>
                No tienes permisos de administrador para acceder a este panel.
              </div>
            ) : (
              <>
                {/* ------------------------------------------ la cola de eventos */}
                {/*
                  Va **arriba de los incidentes**, y el orden es la decisión: un
                  evento esperando revisión es alguien que no puede trabajar, y
                  además tiene fecha — cada día que espera es un día menos de
                  promoción para un evento que quizá sea la semana que viene. Un
                  incidente reportado no caduca igual.

                  Y no se enseña vacía: sin nada en la cola, esta sección
                  desaparece. Una sección permanentemente vacía en la primera
                  posición entrena a no mirar ahí.
                */}
                {pendientes.length > 0 && (
                  <section className="ev-perfil__bloque mb-4">
                    <p className="ev-perfil__bloque-titulo">
                      Eventos esperando revisión
                      <span className="ev-perfil__cuenta">{pendientes.length}</span>
                    </p>
                    <p className="ev-crear__ayuda">
                      Lo que se revisa es el <strong>permiso del lugar</strong>: que
                      el documento corresponda a ese recinto y a esa fecha. El RUT
                      del organizador ya se comprobó al acreditarlo.
                    </p>

                    <div className="ev-perfil__plegado">
                      {pendientes.map((ev) => (
                        <div className="ev-crear__documento" key={ev.id}>
                          <span className="ev-crear__sugerencia-cuerpo">
                            <span className="ev-crear__sugerencia-nombre">{ev.name}</span>
                            <span className="ev-crear__elegida-dir">
                              {ev.location} · {new Date(ev.date).toLocaleDateString('es-CL', {
                                day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
                              })}
                              {' · '}
                              {ev.organizer?.organization_name || ev.organizer?.username}
                            </span>
                            {/* Los documentos, con su tipo y para abrirlos. Sin
                                poder abrirlos, aprobar sería firmar a ciegas. */}
                            <span className="ev-crear__elegida-dir">
                              {(ev.documentos ?? []).length === 0 ? (
                                <em>sin documentos — no debería estar aquí</em>
                              ) : (
                                (ev.documentos ?? []).map((d) => (
                                  <a
                                    key={d.id}
                                    href={conOrigen(d.url)}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="ev-eval__enlace me-2"
                                  >
                                    <i className="bi bi-file-earmark-text" aria-hidden="true" />{' '}
                                    {d.nombre_original}
                                  </a>
                                ))
                              )}
                            </span>
                          </span>
                          <span className="d-flex gap-2">
                            <Button
                              size="sm"
                              variant="accent"
                              icon="check-lg"
                              onClick={() => onResolver?.(ev, true)}
                            >
                              Aprobar
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              icon="x-lg"
                              onClick={() => onResolver?.(ev, false)}
                            >
                              Rechazar
                            </Button>
                          </span>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* Stats */}
                <div className="row g-3 mb-4">
                  {[
                    { label: 'Total',     value: total,         color: 'primary' },
                    { label: 'Abiertos',  value: openCount,     color: 'warning' },
                    { label: 'Resueltos', value: resolvedCount, color: 'success' },
                  ].map(s => (
                    <div className="col-4" key={s.label}>
                      <Card className="text-center">
                        <CardBody className="py-2">
                          <div className="fw-bold fs-4">{s.value}</div>
                          <small className="text-muted">{s.label}</small>
                        </CardBody>
                      </Card>
                    </div>
                  ))}
                </div>

                {/* Filtros */}
                <div className="d-flex gap-2 mb-3">
                  {[
                    ['', 'Todos'],
                    ['false', 'Abiertos'],
                    ['true', 'Resueltos'],
                  ].map(([val, label]) => (
                    <button
                      key={val}
                      className={`btn btn-sm ${filterResolved === val ? 'btn-primary' : 'btn-outline-secondary'}`}
                      onClick={() => setFilterResolved(val)}
                    >
                      {label}
                    </button>
                  ))}
                  <button
                    className="btn btn-sm btn-outline-secondary ms-auto"
                    onClick={loadTickets}
                    disabled={loading}
                    title="Actualizar"
                  >
                    <i className="bi bi-arrow-clockwise"></i>
                  </button>
                </div>

                {/* Tabla */}
                {loading ? (
                  <div className="text-center py-5">
                    <Cargando size={40} etiqueta="Cargando incidentes" />
                  </div>
                ) : tickets.length === 0 ? (
                  <div className="text-center py-5 text-muted">
                    <i className="bi bi-inbox d-block mb-2" style={{ fontSize: '2.5rem' }}></i>
                    No hay incidentes{filterResolved === 'false' ? ' abiertos' : filterResolved === 'true' ? ' resueltos' : ''}.
                  </div>
                ) : (
                  <div className="table-responsive">
                    <table className="table table-hover table-sm align-middle">
                      <thead className="table-light">
                        <tr>
                          <th>#</th>
                          <th>Tipo</th>
                          <th>Asunto</th>
                          <th>Descripción</th>
                          <th>Usuario</th>
                          <th>Fecha</th>
                          <th>Estado</th>
                          <th>Acción</th>
                        </tr>
                      </thead>
                      <tbody>
                        {tickets.map(ticket => (
                          <tr key={ticket.id}>
                            <td className="text-muted small">{ticket.id}</td>
                            <td>
                              <span className="badge bg-secondary small">
                                {TYPE_LABELS[ticket.ticket_type] || ticket.ticket_type}
                              </span>
                            </td>
                            <td style={{ maxWidth: 160 }}>
                              <span className="small" title={ticket.subject}>
                                {ticket.subject.length > 50 ? ticket.subject.slice(0, 50) + '…' : ticket.subject}
                              </span>
                            </td>
                            <td style={{ maxWidth: 220 }}>
                              <span className="small text-muted" title={ticket.description}>
                                {ticket.description.length > 80
                                  ? ticket.description.slice(0, 80) + '…'
                                  : ticket.description}
                              </span>
                            </td>
                            <td className="small">{ticket.user_username || '—'}</td>
                            <td className="small text-muted text-nowrap">
                              {new Date(ticket.created_at).toLocaleDateString('es-ES')}
                            </td>
                            <td>
                              {ticket.resolved
                                ? <span className="badge bg-success">Resuelto</span>
                                : <span className="badge bg-warning text-dark">Abierto</span>
                              }
                            </td>
                            <td>
                              {ticket.resolved ? (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  icon="arrow-counterclockwise"
                                  loading={actionLoading === ticket.id}
                                  onClick={() => handleReabrir(ticket.id)}
                                  title="Volver a abrir este ticket"
                                >
                                  Reabrir
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  icon="check-lg"
                                  loading={actionLoading === ticket.id}
                                  onClick={() => handleResolve(ticket.id)}
                                >
                                  Resolver
                                </Button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
      </div>
    </Modal>
  )
}

export default AdminPanel
