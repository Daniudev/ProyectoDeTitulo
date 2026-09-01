# Imagen del backend para el laboratorio de Docker (semana 2).
#
# Es la de aprender y la que se usa en `docker-compose` para desarrollo. La
# imagen de producción de la semana 6 es otra: multietapa, con el build de React
# dentro y una sola cosa desplegada. Esta sirve para entender el ciclo de vida y
# para el hito verificable del plan: la base en un volumen, sobreviviendo a
# `docker rm`.

# La misma versión menor que el venv de desarrollo, a propósito.
#
# Si aquí pusiera 3.12 y en la máquina hay 3.14, cualquier diferencia de
# comportamiento entre el contenedor y el desarrollo sería imposible de atribuir:
# ¿es el contenedor, o es el intérprete? Una variable menos que descartar cuando
# algo falle a las once de la noche.
FROM python:3.14-slim

# PYTHONDONTWRITEBYTECODE: no escribir .pyc dentro del contenedor, que se tira.
# PYTHONUNBUFFERED: sin esto los `print` y los logs se quedan en el buffer y
#   `docker logs` no muestra nada hasta que el proceso muere. Es la causa número
#   uno de "el contenedor no dice nada".
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

# `requirements.txt` se copia solo, antes del código, y no es un detalle de
# estilo: Docker cachea por capa, y si copiara todo de una vez, cambiar una línea
# de un endpoint invalidaría la capa del `pip install` y reinstalaría las 13
# dependencias en cada build. Así el `pip install` solo se repite cuando cambian
# de verdad las dependencias.
COPY requirements.txt .

# ⚠️ Las versiones no están fijadas (`>=` en todo, hallazgo H5).
#
# Esto significa que este `pip install` puede resolver versiones distintas a las
# del venv de desarrollo, y por tanto que el contenedor y la máquina no corren
# exactamente el mismo software. Hoy funciona; el día que no funcione va a costar
# horas averiguar por qué.
#
# Se arregla en la semana 6 con un `requirements.lock.txt` generado con
# `pip freeze`. Queda anotado aquí y no solo en el checkpoint, porque este es el
# archivo que lo va a sufrir.
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# Usuario sin privilegios.
#
# Por defecto un contenedor corre como root, y si alguien logra ejecutar código
# dentro, lo hace como root de ese contenedor. No es raíz de la máquina, pero es
# un escalón que se regala gratis.
#
# El `chown` de /app/uploads importa: el volumen se monta ahí, y si la carpeta
# pertenece a root el proceso no puede escribir las imágenes que sube la gente y
# falla con un error de permisos que no dice eso.
#
# `/app/database` se sigue creando por si alguien arranca con SQLite (sin
# `DATABASE_URL`), pero desde la semana 6 la base normal es el servicio `db`.
RUN useradd --create-home --shell /bin/bash eventus \
    && mkdir -p /app/database /app/uploads \
    && chown -R eventus:eventus /app
USER eventus

EXPOSE 8000

# Aquí iba `VOLUME ["/app/database"]`, de cuando la base era un archivo SQLite
# dentro de la imagen. Se quita en la semana 6 por dos razones:
#
#   1. La base ya no vive en el contenedor del backend, vive en el servicio `db`.
#   2. `VOLUME` en un Dockerfile crea un volumen **anónimo** en cada `docker run`
#      que nadie limpia. Con la base fuera no guarda nada útil, así que solo
#      dejaba basura acumulándose en el disco.
#
# Los volúmenes que sí hacen falta se declaran donde se pueden nombrar y borrar:
# en `docker-compose.yml`.

# CMD en forma de lista ("exec form") y no como una cadena.
#
# Con una cadena, Docker lanza `/bin/sh -c "..."` y uvicorn queda como hijo del
# shell. Consecuencia práctica: al hacer `docker stop`, la señal SIGTERM le llega
# al shell y **no** a uvicorn, así que no cierra bien y Docker acaba matándolo a
# los diez segundos. Con la forma de lista, uvicorn es el proceso 1 y recibe la
# señal directamente.
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
