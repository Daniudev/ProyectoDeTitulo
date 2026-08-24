import js from '@eslint/js'
import globals from 'globals'
import react from 'eslint-plugin-react'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs['recommended-latest'],
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
      parserOptions: {
        ecmaVersion: 'latest',
        ecmaFeatures: { jsx: true },
        sourceType: 'module',
      },
    },
    plugins: { react },
    rules: {
      /*
       * Un componente usado sin importar, a error.
       *
       * Y esto hacía falta, porque `no-undef` **no lo caza**: con espree, el
       * nombre de un elemento JSX no cuenta como referencia en el análisis de
       * ámbitos, así que `<Button/>` sin su import pasa limpio. Comprobado el 24
       * de agosto de 2026 al reescribir `MyEventsPage`: quité el import de
       * `Button` sin querer, el linter dijo cero errores y el montaje dijo TODO
       * VERDE — porque `App` arranca en carga y `renderToString` nunca llega a
       * ese modal.
       *
       * O sea que era exactamente el fallo que dejó la página en blanco dos
       * veces, y las dos herramientas que se pusieron para eso lo dejaban pasar.
       * Esta regla es la que lo cierra.
       */
      'react/jsx-no-undef': 'error',
      /*
       * A aviso y no error: es una regla de experiencia de desarrollo —la
       * recarga en caliente no funciona en un archivo que exporta un componente
       * y además una constante—, no de corrección. Y los dos casos que quedan
       * son patrones normales: `AuthContext` exporta su proveedor y su hook, y
       * `BarraDeControles` exporta el componente y su catálogo de ventanas.
       *
       * Se deja como aviso para que se vea, y no como error, para que
       * `npm run comprobar` pueda ser una puerta de verdad: un error tiene que
       * significar «esto está roto».
       */
      'react-refresh/only-export-components': 'warn',
      'no-unused-vars': ['error', { varsIgnorePattern: '^[A-Z_]' }],
    },
  },
])
