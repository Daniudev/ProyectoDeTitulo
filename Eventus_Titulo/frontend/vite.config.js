import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      /*
       * Dos páginas, un solo `dist/`.
       *
       * `index.html` es la aplicación y `admin.html` el panel del equipo. En
       * desarrollo Vite ya sirve cualquier `.html` de la raíz, así que
       * `localhost:5173/admin.html` funciona sin esto; **al construir, no**: sin
       * declararla aquí, la compilación produce solo la app y el panel desaparece
       * del despliegue sin ningún error.
       *
       * Cuando en la semana 6 la imagen sirva el `dist/` desde FastAPI, hay que
       * servir las dos: `/` → `index.html` y `/admin` → `admin.html`. Queda
       * anotado aquí porque este archivo es donde se descubre que son dos.
       */
      input: {
        principal: resolve(import.meta.dirname, 'index.html'),
        admin: resolve(import.meta.dirname, 'admin.html'),
      },
    },
  },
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
