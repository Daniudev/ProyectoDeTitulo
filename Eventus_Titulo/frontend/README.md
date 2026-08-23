# Eventus — Frontend

Interfaz web de Eventus, construida con React y Vite. Consume la API FastAPI que
vive en `../backend`.

## Requisitos

- Node.js 22 o superior (probado en 26.7.0) y npm 12
- El backend corriendo en `http://localhost:8000`

## Levantar en desarrollo

```bash
npm install
npm run dev          # http://localhost:5173
```

Si `npm install` deja `esbuild` a medias, es porque npm 12 bloquea los scripts de
`postinstall` por defecto. Se autoriza una vez con:

```bash
npm install-scripts approve esbuild
```

Ese permiso queda registrado en el campo `allowScripts` de `package.json`, así que
solo hace falta la primera vez en cada máquina.

## Otros comandos

```bash
npm run build        # compila a dist/
npm run preview      # sirve el build ya compilado
npm run lint         # ESLint
```

## Estructura

```
src/
├── components/   # Componentes de interfaz
├── context/      # Estado compartido (autenticación, etc.)
├── hooks/        # Hooks propios
├── config.js     # URL base de la API
└── main.jsx      # Punto de entrada
```

## Configuración

La URL de la API se resuelve en `src/config.js`: usa la variable `VITE_API_BASE` si
está definida y, si no, `http://127.0.0.1:8000/api`. Para apuntar a otro backend, crea
un `.env.local` en esta carpeta:

```
VITE_API_BASE=http://127.0.0.1:8000/api
```

Del otro lado, el backend solo acepta peticiones desde los orígenes listados en su
variable `CORS_ORIGINS` (ver `backend/.env.example`); si cambias el puerto de Vite,
hay que añadirlo ahí.
