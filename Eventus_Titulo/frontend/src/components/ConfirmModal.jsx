import Modal from '../ui/Modal'
import Button from '../ui/Button'

/**
 * Confirmación de una acción destructiva.
 *
 * El padre lo monta y lo desmonta, así que no lleva `isOpen`: si está en el
 * árbol, se está preguntando algo.
 *
 * Lo que gana al pasar por `ui/Modal` no es el aspecto, es el comportamiento
 * que antes no tenía: cerrar con `Escape`, el foco atrapado dentro del diálogo,
 * el foco devuelto a quien lo abrió al cerrar, y el fondo sin scroll. En una
 * confirmación eso importa el doble — es la pantalla donde alguien puede borrar
 * algo, y quedarse sin saber cómo salir sin pulsar un botón es exactamente el
 * momento en que se pulsa el equivocado.
 *
 * `cerrarConBackdrop` queda en `false` a propósito: pulsar fuera es demasiado
 * fácil de hacer sin querer, y aquí la respuesta por defecto tiene que ser
 * explícita.
 */
const ConfirmModal = ({ title, message, onConfirm, onCancel, confirmText = 'Confirmar', variant = 'danger' }) => (
  <Modal
    size="sm"
    onClose={onCancel}
    cerrarConBackdrop={false}
    className="overlay-anim-enter"
    footer={
      <>
        <Button variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
        <Button variant={variant} onClick={onConfirm}>
          {confirmText}
        </Button>
      </>
    }
  >
    <div className="text-center">
      <i
        className="bi bi-exclamation-triangle-fill d-block mb-3"
        style={{ fontSize: '2.5rem', color: 'var(--ev-warning)' }}
        aria-hidden="true"
      />
      {/* Qué se va a hacer y sobre qué. «¿Eliminar?» a secas no dice cuál, y en
          una lista de cinco es justo lo que hay que confirmar. */}
      {title && <p className="ev-confirmar__titulo">{title}</p>}
      <p className="mb-0">{message}</p>
    </div>
  </Modal>
)

export default ConfirmModal
