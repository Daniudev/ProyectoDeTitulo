import js from '@eslint/js'
import globals from 'globals'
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
    rules: {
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
