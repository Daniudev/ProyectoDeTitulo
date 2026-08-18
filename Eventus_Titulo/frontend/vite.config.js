import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // maplibre-gl carga su propio worker como módulo ES; Vite necesita
  // esto explícito o el worker se queda colgado en dev.
  worker: {
    format: 'es',
  },
  // El pre-bundling de Vite rompe el worker interno de maplibre-gl
  // (busca el .mjs del worker donde no está); se excluye del optimizador.
  optimizeDeps: {
    exclude: ['maplibre-gl'],
  },
})
