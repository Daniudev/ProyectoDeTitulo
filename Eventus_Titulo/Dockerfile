# La imagen de producción: las dos mitades del proyecto, una sola cosa desplegada.
#
# `backend/Dockerfile` es la del laboratorio de la semana 2 y la que usa el
# compose para desarrollo — solo la API, el frontend aparte en su Vite. Esta es
# otra cosa: tres etapas, el build de React dentro, y lo que sale es **un**
# contenedor que sirve la web y la API desde el mismo origen.
#
# Que sea el mismo origen no es una comodidad, quita configuración entera: sin
# dos orígenes no hay CORS que ajustar ni `VITE_API_BASE` que apuntar a ningún
# sitio, y por tanto no hay una tercera combinación de URLs que pueda estar mal
# el día del despliegue.
#
# Se construye desde `Eventus_Titulo/`, que es donde están las dos mitades:
#
#     docker build -t eventus:produccion .
#     docker run --rm -p 8000:8000 \
#       -e SECRET_KEY="$(python -c 'import secrets; print(secrets.token_urlsafe(48))')" \
#       -e DATABASE_URL=postgresql+psycopg://eventus:eventus_local@host.docker.internal:5432/eventus \
#       eventus:produccion

# ==============================================================================
# Etapa 1 — el build de React
# ==============================================================================
# Debian y no Alpine, a propósito. `esbuild` y `rollup` no son JavaScript: traen
# un binario compilado por plataforma, y el `package-lock.json` de esta máquina
# resolvió los de glibc. En Alpine (musl) el build se cae buscando un paquete
# que el lock no nombra, y el error no dice eso.
FROM node:26-bookworm-slim AS frontend

WORKDIR /frontend

# El manifiesto antes que el código, por la caché de capas: cambiar un
# componente no debe reinstalar las dependencias.
COPY frontend/package.json frontend/package-lock.json ./

# `npm ci` y no `npm install`: instala exactamente lo que dice el lock y falla si
# el lock y el `package.json` no concuerdan, en vez de arreglarlo por su cuenta.
#
# ⚠️ Hallazgo H6, y es la razón de que esto no sea una línea sola.
#
# **npm 12 no ejecuta los `postinstall` por defecto.** `esbuild` se instala en
# dos tiempos: baja el paquete y su `postinstall` coloca el binario de la
# plataforma. Sin el script, el paquete queda a medias y el build se cae con un
# error que habla de un binario que no encuentra, no de un script bloqueado.
#
# Lo que lo arregla ya está en `package.json`, en el campo `allowScripts`, que
# autoriza `esbuild@0.27.7` **por versión exacta**. Así que al subir esbuild hay
# que subir también esa línea, o esto vuelve a caerse aquí dentro y no en local.
RUN npm ci

COPY frontend/ ./

# `VITE_API_BASE=/api` es lo que hace que el build sirva para esta imagen: una
# ruta relativa, así que la web pide la API a su propio origen, sea cual sea el
# dominio donde acabe. Con la URL absoluta de desarrollo, el despliegue llamaría
# a `127.0.0.1:8000` desde el navegador de quien entre — o sea, a su máquina.
#
# Se compilan las **dos** páginas, `index.html` y `admin.html`. Está declarado en
# `vite.config.js`; queda dicho aquí porque un panel que desaparece del
# despliegue no da ningún error.
RUN VITE_API_BASE=/api npm run build

# ==============================================================================
# Etapa 2 — las dependencias de Python
# ==============================================================================
# Separada del runtime para que lo que se instala aquí (con sus cachés, sus
# archivos temporales y, el día que entre scikit-learn, su compilador) no acabe
# dentro de la imagen final. Lo único que cruza es el venv ya construido.
FROM python:3.14-slim AS dependencias

# Un venv y no la instalación del sistema: así la etapa siguiente copia una sola
# carpeta y se lleva las dependencias enteras, sin rastrear qué dejó pip por
# ahí.
RUN python -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"

WORKDIR /app
COPY backend/requirements.lock.txt .

# El lock, con las 45 versiones probadas (H5). `--no-cache-dir` porque la caché
# de pip aquí no la va a reutilizar nadie y pesa.
RUN pip install --no-cache-dir -r requirements.lock.txt

# ==============================================================================
# Etapa 3 — lo que se despliega
# ==============================================================================
FROM python:3.14-slim

# PYTHONDONTWRITEBYTECODE: no escribir .pyc en un sistema de archivos que se tira.
# PYTHONUNBUFFERED: sin esto los logs se quedan en el buffer y `docker logs` no
#   enseña nada hasta que el proceso muere. Es la causa número uno de «el
#   contenedor no dice nada».
# PYTHONPATH: el código importa `app.core...` contando con que la raíz del
#   backend esté en la ruta de módulos. Es la misma razón del `PYTHONPATH=.` de
#   los scripts.
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app \
    PATH="/opt/venv/bin:$PATH"

# Los valores que hacen de esto un despliegue y no un desarrollo. Todos se pueden
# sobrescribir al arrancar; ninguno es un secreto.
#
# `SECRET_KEY` **no está aquí y no puede estarlo**: es la que firma los tokens, y
# escribirla en el Dockerfile sería publicarla en cada copia de la imagen. Se
# pasa al arrancar, y si falta la aplicación no levanta.
ENV ENVIRONMENT=production \
    DEBUG=false \
    SERVE_FRONTEND=true \
    FRONTEND_DIST=/app/frontend_dist \
    EXPOSE_DOCS=false

WORKDIR /app

COPY --from=dependencias /opt/venv /opt/venv
COPY backend/ /app/
COPY --from=frontend /frontend/dist /app/frontend_dist

# Usuario sin privilegios.
#
# Por defecto un contenedor corre como root, y si alguien logra ejecutar código
# dentro lo hace como root de ese contenedor. No es raíz de la máquina, pero es
# un escalón que se regala gratis.
#
# El `chown` de `uploads` importa: ahí se monta el volumen de los archivos que
# sube la gente, y si la carpeta es de root el proceso no puede escribirlos y
# falla con un error de permisos que no dice eso.
RUN useradd --create-home --shell /bin/bash eventus \
    && mkdir -p /app/uploads/eventos /app/uploads/documentos \
    && chown -R eventus:eventus /app
USER eventus

EXPOSE 8000

# `python:3.14-slim` **no trae curl ni wget**, así que el healthcheck clásico de
# `curl -f` deja el contenedor en «unhealthy» para siempre sin explicar por qué.
# Python está, por definición.
#
# Y va contra `/health/ready`, que es el que toca la base: `/health` contesta que
# todo va bien con la base caída, o sea que como sonda no sirve para nada.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD ["python", "-c", "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health/ready', timeout=4).status == 200 else 1)"]

# CMD en forma de lista ("exec form") y no como cadena: con una cadena Docker
# lanza `/bin/sh -c`, uvicorn queda como hijo del shell y el SIGTERM de
# `docker stop` le llega al shell y no a él — así que no cierra bien y Docker
# acaba matándolo a los diez segundos.
#
# `--proxy-headers` con `--forwarded-allow-ips`: en Container Apps el TLS lo
# termina el ingress y lo que llega aquí es HTTP plano. Sin esto uvicorn cree que
# el sitio es `http://`, y las URLs que construye —las de `/docs`, las
# redirecciones— salen apuntando a `http` en un sitio que es `https`. El `*` vale
# porque el único que puede hablar con este puerto es el ingress.
CMD ["uvicorn", "main:app", \
     "--host", "0.0.0.0", "--port", "8000", \
     "--proxy-headers", "--forwarded-allow-ips", "*"]
