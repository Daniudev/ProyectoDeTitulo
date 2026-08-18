# Análisis Detallado del Sistema Legacy Eventus-NG

## 📋 Información General

- **Fecha de análisis:** 21 de agosto de 2025
- **Versión Django:** 5.0
- **Base de datos:** SQLite
- **Lenguaje:** Python
- **Localización:** es-cl (Chile)

## 🏗️ Arquitectura Actual

### Aplicaciones Django:

1. **core/** - Configuración principal
2. **events/** - Gestión de eventos (PRINCIPAL)
3. **users/** - Sistema de usuarios personalizado
4. **support/** - Sistema de tickets de soporte

## 📊 Modelos de Datos Identificados


### 1. Events App - MODELO EVENT

**Campos principales:**

- `name` - Nombre del evento (CharField, 200 chars)
- `description` - Descripción (TextField)
- `date` - Fecha y hora (DateTimeField)
- `location` - Ubicación texto (CharField, 200 chars)
- `latitude` - Coordenada latitud (FloatField)
- `longitude` - Coordenada longitud (FloatField)
- `image` - Imagen del evento (ImageField)
- `category` - Relación con Category (ForeignKey)
- `max_attendees` - Capacidad máxima (PositiveIntegerField, opcional)
- `organizer` - Usuario organizador (ForeignKey a CustomUser)
- `created_at` - Fecha de creación (auto)

**Relaciones Many-to-Many:**

- `likes` - Usuarios que dieron like
- `saved_by` - Usuarios que guardaron el evento

**Métodos especiales:**

- `likes_count` - Propiedad que cuenta los likes

### 2. Events App - MODELO CATEGORY

**Campos:**

- `name` - Nombre de la categoría (CharField, 100 chars)
- `description` - Descripción (TextField, opcional)
- `icon` - Ícono Bootstrap (CharField, default: "calendar-event")

### 3. Events App - MODELO COMMENT

**Campos:**

- `event` - Relación con Event (ForeignKey)
- `user` - Usuario que comenta (ForeignKey)
- `content` - Contenido del comentario (TextField)
- `created_at` - Fecha creación (auto)
- `updated_at` - Fecha actualización (auto)

## 👥 Análisis del Sistema de Usuarios

### MODELO CustomUser (Extendido)

**Campos adicionales a User estándar:**

- `first_name` - Nombre (CharField, 50)
- `last_name` - Apellido (CharField, 50)
- `email` - Email único (EmailField)
- `phone` - Teléfono con validación regex (CharField, 15)
- `is_organizer` - Es organizador (BooleanField)
- `email_verified` - Email verificado (BooleanField)
- `rut` - RUT chileno con validación (CharField, 12)
- `terms_accepted` - Términos aceptados (BooleanField)
- `documents_verified` - Documentos verificados (BooleanField)

**Campos para Organizaciones:**

- `organization_name` - Nombre organización
- `organization_type` - Tipo de organización
- `organization_description` - Descripción
- `organization_website` - Sitio web

## 🎫 Sistema de Soporte

### MODELO SupportTicket

**Campos:**

- `user` - Usuario que crea ticket
- `ticket_type` - Tipo: bug, feature, question, other
- `priority` - Prioridad: low, medium, high
- `subject` - Asunto (CharField, 200)
- `description` - Descripción detallada
- `screenshot` - Captura opcional
- `created_at` - Fecha creación
- `resolved` - Estado resuelto (BooleanField)

## 🔧 Configuraciones Importantes Detectadas

### Seguridad:

- Validadores de contraseña personalizados
- Cookies seguras habilitadas
- CORS configurado para desarrollo

### Archivos y Media:

- Imágenes de eventos: `media/events/`
- Screenshots soporte: `media/support/`
- Archivos estáticos: `/static/`

### Autenticación:

- LOGIN_URL = 'login'
- LOGIN_REDIRECT_URL = 'home'
- LOGOUT_REDIRECT_URL = 'home'



## 🌐 Funcionalidades Frontend Identificadas

### 📱 Páginas Principales:

1. **Home** (`/`) - Página principal con lista de eventos
2. **Login/Logout** (`/login/`, `/logout/`) - Autenticación
3. **Registro** (`/usuarios/registro/`) - Registro de usuarios
4. **Perfil** (`/usuarios/perfil/`) - Perfil de usuario
5. **Convertir en Organizador** (`/usuarios/convertir-organizador`) - Upgrade a organizador

### 🎪 Gestión de Eventos:

1. **Crear Evento** (`/eventos/crear/`) - Formulario creación
2. **Ver Evento** (`/eventos/<id>/`) - Detalle del evento
3. **Editar Evento** (`/eventos/editar/<id>/`) - Edición (solo organizador)
4. **Eliminar Evento** (`/eventos/eliminar/<id>/`) - Eliminación

### 🔌 APIs REST Identificadas:

1. **GET** `/eventos/api/lista/` - Lista de eventos
2. **POST** `/eventos/api/events/<id>/like/` - Toggle like
3. **POST** `/eventos/api/events/<id>/save/` - Guardar/desguardar evento
4. **POST** `/eventos/api/events/<id>/comment/` - Agregar comentario
5. **GET** `/eventos/api/saved-events/` - Eventos guardados del usuario
6. **GET** `/eventos/api/events/<id>/comments/` - Comentarios de un evento
7. **DELETE** `/eventos/api/events/<id>/comment/<comment_id>/delete/` - Eliminar comentario
8. **GET** `/eventos/api/search/` - Búsqueda de eventos

### 🎫 Sistema de Soporte:

1. **Crear Ticket** (`/soporte/nuevo-ticket/`) - Crear ticket de soporte

## 🎯 Funcionalidades Clave Detectadas:

### Para Usuarios Regulares:

- ✅ Registro y login
- ✅ Ver eventos disponibles
- ✅ Buscar eventos por nombre/ubicación/categoría
- ✅ Dar like a eventos
- ✅ Guardar eventos favoritos
- ✅ Comentar en eventos
- ✅ Ver detalles completos de eventos
- ✅ Crear tickets de soporte

### Para Organizadores:

- ✅ Todo lo anterior +
- ✅ Crear eventos
- ✅ Editar sus propios eventos
- ✅ Eliminar sus propios eventos
- ✅ Gestionar información de organización

### Características Técnicas:

- ✅ Geolocalización (lat/lng en eventos)
- ✅ Upload de imágenes (eventos y tickets)
- ✅ Sistema de comentarios en tiempo real
- ✅ API REST para operaciones AJAX
- ✅ Búsqueda y filtrado avanzado

## 🚀 CONCLUSIONES DEL ANÁLISIS

### Fortalezas del Sistema Legacy:

1. **Arquitectura sólida** - Django bien estructurado
2. **Modelos robustos** - Relaciones bien definidas
3. **API REST funcional** - Endpoints para frontend dinámico
4. **Seguridad implementada** - Validaciones y permisos
5. **Funcionalidades completas** - Sistema integral de eventos

### Oportunidades de Mejora:

1. **Frontend moderno** - Migrar a React/Vue
2. **Base de datos** - PostgreSQL para producción
3. **Autenticación** - JWT para APIs
4. **Testing** - Implementar suite de pruebas
5. **Despliegue** - Containerización con Docker
6. **UI/UX** - Interfaz más moderna y responsiva

### Complejidad Estimada: **MEDIA-ALTA**

- **Backend:** 📊 7/10 (modelos complejos, muchas relaciones)
- **Frontend:** 📱 6/10 (múltiples vistas, API calls)
- **Total:** 🎯 **13-16 semanas** para reimplementación completa



## 🛠️ DECISIONES TECNOLÓGICAS PARA LA NUEVA VERSION

### Stack Seleccionado:

#### Backend:

- **Framework:** ⚡ FastAPI (Python)
  - **¿Por qué?** Más moderno que Django, mejor para APIs, documentación automáticax
  - **Alternativa:** Django REST Framework (si prefieres mantener familiaridad)

#### Frontend:

- **Framework:** ⚛️ React.js + Vite
  - **¿Por qué?** Componentes reutilizables, gran comunidad, performance
  - **UI Kit:** Material UI o Chakra UI

#### Base de Datos:

- **Desarrollo:** SQLite (igual que legacy)
- **Producción:** PostgreSQL
  - **¿Por qué?** Mejor performance, escalabilidad, features avanzadas

#### Herramientas:

- **Control de versión:** Git + GitHub
- **Testing:** Pytest + Jest
- **Despliegue:** Vercel (frontend) + Railway/Render (backend)

### 🗺️ ROADMAP DE DESARROLLO

#### FASE 1: Setup y Configuración (Semana 1-2)

- [ ] Setup del repositorio Git
- [ ] Configuración del entorno de desarrollo
- [ ] Setup inicial FastAPI
- [ ] Setup inicial React
- [ ] Documentación inicial

#### FASE 2: Backend Core (Semana 3-6)

- [ ] Configuración de base de datos
- [ ] Modelos de datos (Users, Events, Categories)
- [ ] Autenticación JWT
- [ ] APIs básicas (CRUD)
- [ ] Testing básico

#### FASE 3: Frontend Core (Semana 7-10)

- [ ] Configuración React + routing
- [ ] Componentes base
- [ ] Páginas principales
- [ ] Integración con APIs
- [ ] Autenticación frontend

#### FASE 4: Funcionalidades Avanzadas (Semana 11-13)

- [ ] Sistema de likes/guardados
- [ ] Comentarios en tiempo real
- [ ] Búsqueda y filtros
- [ ] Upload de archivos
- [ ] Sistema de soporte

#### FASE 5: Testing y Deploy (Semana 14-16)

- [ ] Testing completo
- [ ] Optimizaciones
- [ ] Despliegue
- [ ] Documentación final

## 🎯 PRÓXIMOS PASOS INMEDIATOS

### TU PRÓXIMA MISIÓN:

1. **Crear la estructura del nuevo proyecto**
2. **Configurar el entorno de desarrollo**
3. **Implementar el primer endpoint**

### PREPARATIVOS NECESARIOS:

- [X] Python 3.9+ instalado
- [X] Node.js 18+ instalado
- [X] Git configurado
- [X] Editor de código (VS Code recomendado)
- [X] Postman o similar para testing APIs

---

## 📋 CHECKLIST DE PREPARACIÓN

Antes de empezar a programar, verifica:

- [X] ✅ Análisis del legacy completado
- [X] ✅ Stack tecnológico decidido
- [X] ✅ Roadmap definido
- [X] 🔄 Python instalado y funcionando
- [X] 🔄 Node.js instalado y funcionando
- [X] 🔄 Git configurado
- [X] 🔄 Editor de código listo

**Estado actual:** 📊 **ANÁLISIS COMPLETADO - LISTO PARA DESARROLLO**
