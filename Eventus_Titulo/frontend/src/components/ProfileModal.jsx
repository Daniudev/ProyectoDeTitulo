import { useState } from 'react'
import { useAuth } from '../context/AuthContext'
import OrganizerFormModal from './OrganizerFormModal'
import { useMountTransition } from '../hooks/useMountTransition'
import Modal from '../ui/Modal'
import Button from '../ui/Button'
import Card, { CardBody, CardTitle } from '../ui/Card'

const ORGANIZATION_TYPE_LABELS = {
  empresa: 'Empresa',
  ong: 'ONG / Fundación',
  colectivo: 'Colectivo artístico',
  independiente: 'Organizador independiente',
}

const ProfileModal = ({ isOpen, onClose }) => {
  const { user } = useAuth()
  const [showOrganizerForm, setShowOrganizerForm] = useState(false)
  const [becameOrganizer, setBecameOrganizer] = useState(false)
  const shouldRender = useMountTransition(isOpen, 200)

  const handleOrganizerSuccess = () => {
    setShowOrganizerForm(false)
    setBecameOrganizer(true)
  }

  if (!shouldRender) return null

  if (showOrganizerForm) {
    return (
      <OrganizerFormModal
        onClose={() => setShowOrganizerForm(false)}
        onSuccess={handleOrganizerSuccess}
      />
    )
  }

  return (
    <Modal
      title="Mi perfil"
      onClose={onClose}
      className={isOpen ? 'overlay-anim-enter' : 'overlay-anim-exit'}
      footer={
        <Button variant="ghost" onClick={onClose}>
          Cerrar
        </Button>
      }
    >
      <div>
            {/* Éxito al convertirse en organizador */}
            {becameOrganizer && (
              <div className="alert alert-success">
                <i className="bi bi-check-circle me-2"></i>
                {/*
                  Decía «Ahora eres organizador. Ya puedes crear y gestionar
                  eventos», y desde el guard de acreditación del 23 de agosto de
                  2026 es falso. Es la tercera pantalla con la misma promesa
                  incumplida: también estaba en OrganizerFormModal y en
                  RegisterModal.
                */}
                Tu cuenta de organizador quedó registrada y <strong>pendiente de
                acreditación</strong>. Cuando revisemos los datos de tu organización
                podrás publicar eventos.
              </div>
            )}

            {/* Avatar e info principal */}
            <div className="text-center mb-4">
              <div className="rounded-circle bg-primary d-inline-flex align-items-center justify-content-center mb-3"
                style={{ width: 80, height: 80 }}>
                <i className="bi bi-person-fill text-white" style={{ fontSize: 40 }}></i>
              </div>
              <h5 className="mb-0">{user?.first_name} {user?.last_name}</h5>
              <small className="text-muted">@{user?.username}</small>
              {(user?.is_organizer || becameOrganizer) && (
                <div className="mt-1">
                  <span className="badge bg-success">
                    <i className="bi bi-star-fill me-1"></i>Organizador
                  </span>
                </div>
              )}
            </div>

            {/* Datos del usuario */}
            <div className="list-group list-group-flush mb-3">
              <div className="list-group-item d-flex justify-content-between px-0">
                <span className="text-muted"><i className="bi bi-envelope me-2"></i>Email</span>
                <span>{user?.email}</span>
              </div>
              {user?.phone && (
                <div className="list-group-item d-flex justify-content-between px-0">
                  <span className="text-muted"><i className="bi bi-telephone me-2"></i>Teléfono</span>
                  <span>{user?.phone}</span>
                </div>
              )}
              {user?.rut && (
                <div className="list-group-item d-flex justify-content-between px-0">
                  <span className="text-muted"><i className="bi bi-card-text me-2"></i>RUT</span>
                  <span>{user?.rut}</span>
                </div>
              )}
            </div>

            {/* Info de organización (si es organizador) */}
            {(user?.is_organizer || becameOrganizer) && user?.organization_name && (
              <Card className="mb-3">
                <CardBody>
                  <CardTitle as="h6">Información de la organización</CardTitle>
                  <p className="mb-1"><strong>{user.organization_name}</strong></p>
                  {user.organization_type && (
                    <p className="mb-1 text-muted small">
                      {ORGANIZATION_TYPE_LABELS[user.organization_type] || user.organization_type}
                    </p>
                  )}
                  {user.organization_description && (
                    <p className="mb-1 small">{user.organization_description}</p>
                  )}
                  {user.organization_website && (
                    <a href={user.organization_website} target="_blank" rel="noreferrer" className="small">
                      <i className="bi bi-globe me-1"></i>{user.organization_website}
                    </a>
                  )}
                </CardBody>
              </Card>
            )}

            {/* Botón para convertirse en organizador */}
            {!user?.is_organizer && !becameOrganizer && (
              <Card>
                <CardBody className="text-center">
                  <i className="bi bi-calendar-plus text-primary" style={{ fontSize: 32 }}></i>
                  <h6 className="mt-2">¿Necesitas organizar un evento?</h6>
                  <p className="text-muted small mb-3">
                    {/* No promete publicar: eso depende de la acreditación. Es
                        el mismo texto que ya se corrigió en los otros tres sitios. */}
                    Registra tu organización para poder publicar eventos. Revisamos
                    los datos antes de acreditarte.
                  </p>
                  <button
                    className="btn btn-primary"
                    onClick={() => setShowOrganizerForm(true)}
                  >
                    <i className="bi bi-star me-2"></i>Quiero ser organizador
                  </button>
                </CardBody>
              </Card>
            )}
      </div>
    </Modal>
  )
}

export default ProfileModal
