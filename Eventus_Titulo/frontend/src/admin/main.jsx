/**
 * La entrada del panel del equipo.
 *
 * Es la **segunda entrada de Vite** del proyecto: `admin.html` cuelga de aquí, igual
 * que `index.html` cuelga de `src/main.jsx`. Las dos se construyen en el mismo
 * `npm run build` y salen como dos páginas del mismo `dist/`.
 *
 * Lo que se gana partiéndolo así: el código del panel —y el CSS de sus cuatro
 * secciones— **no viaja** en el paquete de quien solo quiere ver qué hacer el sábado. Y
 * al revés: aquí no entra MapLibre, que es la dependencia más pesada de la aplicación y
 * que este panel no usa. Ver la nota larga de `Admin.jsx` sobre por qué eso es higiene
 * y no una cerradura.
 *
 * `AuthProvider` se monta aquí igual que en la app, y no es una copia de la sesión: el
 * token vive en `localStorage`, que es del **origen**, así que las dos páginas ven la
 * misma. Entrar en una es entrar en las dos, y salir en una cierra las dos.
 */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import 'bootstrap/dist/css/bootstrap.min.css'
import 'bootstrap-icons/font/bootstrap-icons.css'
import '../styles/tokens.css'
import '../ui/ui.css'

import { AuthProvider } from '../context/AuthContext'
import Admin from './Admin'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AuthProvider>
      <Admin />
    </AuthProvider>
  </StrictMode>,
)
