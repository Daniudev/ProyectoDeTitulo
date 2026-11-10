/**
 * Los tipos de organización que puede declarar quien pide publicar.
 *
 * Son los cuatro de la app heredada (`deprecado/`, y todavía en
 * `src/components/OrganizerFormModal.jsx`), sin tocar: ya están en la base de
 * datos de los usuarios existentes como texto en `User.organization_type`, así
 * que renombrar «ong» a «fundacion» dejaría cuentas apuntando a un tipo que ya
 * no existe. Se heredan tal cual y se cambian con una migración, no aquí.
 *
 * Viven en su propio archivo porque la cola de solicitudes del panel del equipo
 * va a tener que mostrar el mismo nombre legible: si la lista se queda dentro
 * del formulario, el admin acabará con su propia copia y el día que se añada un
 * tipo aparecerá en un sitio y no en el otro.
 */
export const TIPOS_DE_ORGANIZACION = [
  { clave: 'empresa', titulo: 'Empresa' },
  { clave: 'ong', titulo: 'ONG o fundación' },
  { clave: 'colectivo', titulo: 'Colectivo artístico' },
  { clave: 'independiente', titulo: 'Organizador independiente' },
]

/**
 * El nombre legible de un tipo, o el propio valor si viene uno que no conocemos
 * —la siembra usa también «productora»—, con la inicial en mayúscula para que no
 * se lea como un dato crudo.
 */
export const tituloDelTipo = (clave) =>
  TIPOS_DE_ORGANIZACION.find((t) => t.clave === clave)?.titulo ??
  (clave ? clave.charAt(0).toUpperCase() + clave.slice(1) : clave)
