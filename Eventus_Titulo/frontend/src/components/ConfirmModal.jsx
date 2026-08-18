const ConfirmModal = ({ message, onConfirm, onCancel, confirmText = 'Confirmar', variant = 'danger' }) => (
  <div className="modal d-block overlay-anim-enter" style={{ backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 2100 }}>
    <div className="modal-dialog modal-dialog-centered" style={{ maxWidth: 400 }}>
      <div className="modal-content">
        <div className="modal-body text-center py-4 px-4">
          <i className="bi bi-exclamation-triangle-fill text-warning d-block mb-3" style={{ fontSize: '2.5rem' }}></i>
          <p className="mb-0">{message}</p>
        </div>
        <div className="modal-footer justify-content-center border-0 pt-0 pb-4">
          <button className="btn btn-secondary" onClick={onCancel}>Cancelar</button>
          <button className={`btn btn-${variant}`} onClick={onConfirm}>{confirmText}</button>
        </div>
      </div>
    </div>
  </div>
)

export default ConfirmModal
