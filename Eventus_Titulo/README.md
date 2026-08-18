# Eventus-NG v2.0 🎪

## Proyecto de Título - Sistema de Gestión de Eventos Modernizado

### 📋 Descripción
Reimplementación moderna del sistema Eventus-NG, migrando de Django/templates a FastAPI + React para crear una plataforma web de gestión de eventos más escalable y mantenible.

### 🛠️ Stack Tecnológico

#### Backend
- **Framework:** FastAPI (Python)
- **Base de datos:** SQLite (desarrollo) / PostgreSQL (producción)
- **Autenticación:** JWT
- **ORM:** SQLAlchemy
- **Testing:** Pytest

#### Frontend
- **Framework:** React.js 18+
- **Build tool:** Vite
- **UI Library:** Material UI / Chakra UI
- **State Management:** Context API / Zustand
- **Testing:** Jest + React Testing Library

### 🏗️ Estructura del Proyecto

```
eventus-ng-v2/
├── backend/          # API FastAPI
├── frontend/         # Aplicación React
├── docs/            # Documentación
├── README.md        # Este archivo
└── .git/           # Control de versiones
```

### 🎯 Funcionalidades Principales

#### Para Usuarios:
- ✅ Registro y autenticación
- ✅ Explorar eventos disponibles
- ✅ Buscar y filtrar eventos
- ✅ Guardar eventos favoritos
- ✅ Comentar y dar like a eventos
- ✅ Sistema de soporte

#### Para Organizadores:
- ✅ Gestión completa de eventos (CRUD)
- ✅ Dashboard de organizador
- ✅ Gestión de información de organización
- ✅ Estadísticas de eventos

### 🚀 Estado del Desarrollo

- [x] ✅ Análisis del sistema legacy
- [x] ✅ Definición de arquitectura
- [x] ✅ Setup inicial del proyecto
- [ ] 🔄 Configuración del backend
- [ ] ⏳ Configuración del frontend
- [ ] ⏳ Implementación de modelos
- [ ] ⏳ APIs REST
- [ ] ⏳ Interfaz de usuario
- [ ] ⏳ Testing
- [ ] ⏳ Despliegue

### 📊 Progreso Actual: **15%** 

### 🔧 Comandos de Desarrollo

```bash
# Backend
cd backend
pip install -r requirements.txt
uvicorn main:app --reload

# Frontend  
cd frontend
npm install
npm run dev
```

### 👥 Equipo
- **Desarrollador:** [Tu Nombre]
- **Mentor:** GitHub Copilot
- **Proyecto:** Tesis/Proyecto de Título

### 📅 Timeline
- **Inicio:** 21 de Agosto 2025
- **Duración estimada:** 13-16 semanas
- **Entrega objetivo:** Diciembre 2025

---
**Versión:** 2.0  
**Fecha:** 21 de Agosto 2025  
**Estado:** En desarrollo activo 🚀
