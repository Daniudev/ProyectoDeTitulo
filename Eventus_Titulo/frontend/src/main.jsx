import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import { AuthProvider } from './context/AuthContext.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {/*
      `ThemeProvider` salió de aquí el 24 de agosto de 2026.

      Ya no lo consumía nadie —la app usa `ui/useTheme`, el de tres estados del
      prototipo— pero su efecto seguía escribiendo `data-bs-theme` en <html>,
      **el mismo atributo** que escribe `theme.js`. Dos sistemas peleando por el
      mismo atributo es un tema que cambia solo sin que nadie lo pida.
    */}
    <AuthProvider>
      <App />
    </AuthProvider>
  </StrictMode>,
)
