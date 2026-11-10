"""
Configuración central de la aplicación.

Todo lo que cambia entre entornos (local, Docker, Azure) se lee desde variables
de entorno o desde el archivo .env. Nada de secretos escritos en el código.
"""
from functools import lru_cache
from pathlib import Path

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Raíz del backend: .../backend (config.py está en backend/app/core/)
BASE_DIR = Path(__file__).resolve().parents[2]

# La clave que estuvo escrita en `auth.py` hasta el commit `05f1b84`.
#
# Sacarla del código **no la saca del historial de git**, y el remoto es
# público: cualquiera puede leerla con un `git show`. Así que como clave está
# muerta para siempre, y arrancar con ella es lo mismo que firmar los tokens con
# una contraseña publicada. Por eso se rechaza en todos los entornos y no solo
# en producción: no hay ningún sitio donde usarla sea aceptable, y si alguien la
# copia a su `.env` de desarrollo, la que acaba en el servidor es la que se copió
# de ahí.
CLAVE_COMMITEADA = "eventus-ng-secret-key-super-secure-2025"

# Por debajo de esto una clave HS256 es corta para lo que firma.
LARGO_MINIMO_DE_CLAVE = 32


class Settings(BaseSettings):
    """
    Configuración de la aplicación.

    Cada campo se puede sobrescribir con una variable de entorno del mismo
    nombre (sin distinguir mayúsculas). Los campos sin valor por defecto son
    obligatorios: si faltan, la app no arranca.
    """

    model_config = SettingsConfigDict(
        env_file=BASE_DIR / ".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # --- Entorno ---
    ENVIRONMENT: str = "development"
    DEBUG: bool = True

    # Lo que se enseña como versión en `/health`, en `/api/info` y en `/docs`.
    # Es una variable y no una constante porque quien despliega necesita saber
    # **qué** está corriendo ahí arriba: en Container Apps se pone al número de
    # la revisión, y así un `curl /health` contesta cuál de todas es.
    APP_VERSION: str = "2.0.0"

    # --- Base de datos ---
    # SQLite en desarrollo; en la semana 6 pasa a PostgreSQL cambiando solo esta variable.
    DATABASE_URL: str = f"sqlite:///{BASE_DIR / 'database' / 'eventus.db'}"

    # Imprime cada consulta que SQLAlchemy manda al motor. Es para depurar («¿de
    # dónde salen estas 400 consultas?»), no para dejarlo puesto: en producción
    # llena el log y mete los valores de cada consulta en él.
    SQL_ECHO: bool = False

    # --- Seguridad / JWT ---
    # Obligatoria: no tiene valor por defecto a propósito.
    SECRET_KEY: str
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24  # 24 horas

    # --- CORS ---
    # Lista separada por comas en el .env.
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    # --- Frontend servido por el backend ---
    # En desarrollo son dos procesos: Vite en el 5173 y uvicorn en el 8000. La
    # imagen de producción despliega **una sola cosa**, así que ahí el backend
    # sirve también el build de React y no hay CORS que valga.
    SERVE_FRONTEND: bool = False
    FRONTEND_DIST: Path = BASE_DIR.parent / "frontend" / "dist"

    # --- Pasarela de pago (Webpay Plus) ---
    # Eventus habla con Webpay Plus por su contrato de integración: crear la
    # transacción, mandar al usuario a pagar y confirmarla a la vuelta. Con
    # `WEBPAY_URL_BASE` vacío ese contrato lo atiende el **simulador propio**
    # (`app/simulador_webpay/`), en el mismo proceso. Con una dirección, el mismo
    # cliente habla por HTTP con quien esté ahí: el simulador expuesto en
    # `/webpay-simulado`, o el ambiente de integración de Transbank
    # (`https://webpay3gint.transbank.cl`). Pasar a producción es cambiar estas
    # tres variables, no el código. Ver `app/core/webpay.py`.
    #
    # El código de comercio y la llave por defecto son los **de integración que
    # publica Transbank** para pruebas, no un secreto: con ellos no se cobra nada.
    WEBPAY_URL_BASE: str = ""
    WEBPAY_CODIGO_COMERCIO: str = "597055555532"
    WEBPAY_API_KEY: str = "579B532A7440BB0C9079DED94D31EA1615BACEB56610332264630D42D0A36B1C"

    # --- Documentación de la API ---
    # `/docs` y `/redoc` son un mapa completo de la API con su formato de
    # entrada. En desarrollo es la mejor herramienta que hay; en un servidor
    # público es un favor a quien quiera buscarle las vueltas.
    EXPOSE_DOCS: bool = True

    # --- Minería de opiniones (semanas 7-11) ---
    # Todavía no las lee nadie: hoy lo que corre es la línea base de reglas de
    # `aspectos.js`, en el cliente. Quedan declaradas para que el día que exista
    # el modelo entrenado se pueda apagar sin tocar código — que es lo que hace
    # falta si el modelo se cae durante la defensa.
    ML_ENABLED: bool = False
    ML_MODEL_PATH: Path = BASE_DIR / "app" / "ml" / "aspectos.joblib"

    @field_validator("FRONTEND_DIST", "ML_MODEL_PATH", mode="after")
    @classmethod
    def _resolver_desde_el_backend(cls, ruta: Path) -> Path:
        """
        Una ruta relativa se cuelga de `backend/`, no del directorio de turno.

        Es el mismo bug que arregló `BASE_DIR`: `Path("app/ml/modelo.joblib")` no
        significa nada por sí sola, significa lo que diga el directorio desde el
        que se lanzó el proceso. Lanzar uvicorn desde `backend/` y desde la raíz
        del repositorio daría dos rutas distintas, y la segunda fallaría con un
        «no existe» señalando a un sitio donde el archivo efectivamente no está.
        """
        return ruta if ruta.is_absolute() else (BASE_DIR / ruta).resolve()

    @property
    def cors_origins_list(self) -> list[str]:
        """Los orígenes de CORS como lista, ya limpios de espacios y vacíos."""
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def is_sqlite(self) -> bool:
        return self.DATABASE_URL.startswith("sqlite")

    @property
    def es_produccion(self) -> bool:
        return self.ENVIRONMENT.strip().lower() in {"production", "produccion", "prod"}

    @model_validator(mode="after")
    def _comprobar_la_clave(self) -> "Settings":
        """
        Una clave inservible **impide arrancar**, y no avisa en un log.

        Un aviso escrito al arrancar lo lee quien mira la consola ese día. Nadie
        mira la consola de un servidor que lleva semanas en pie, así que el aviso
        acaba siendo una nota que dice «esto está roto» a nadie. Reventar deja el
        contenedor reiniciándose en bucle, que es imposible de no ver, y aparece
        en el ensayo de despliegue y no durante la defensa.

        Dos reglas y tratan distinto al desarrollo:

        - **La clave del historial de git**: prohibida en todas partes. Es
          pública, así que no hay entorno donde sea una clave.
        - **Una clave corta**: fatal solo en producción. En desarrollo la base es
          de mentira y las cuentas también; obligar a 32 caracteres para levantar
          el proyecto un martes es fricción sin nada a cambio.
        """
        clave = (self.SECRET_KEY or "").strip()

        if clave == CLAVE_COMMITEADA:
            raise ValueError(
                "SECRET_KEY es la clave que estuvo escrita en el código y sigue "
                "en el historial de git, así que es pública. Genera una nueva:\n"
                '    python -c "import secrets; print(secrets.token_urlsafe(48))"'
            )

        if self.es_produccion and len(clave) < LARGO_MINIMO_DE_CLAVE:
            raise ValueError(
                f"SECRET_KEY tiene {len(clave)} caracteres y en producción hacen "
                f"falta al menos {LARGO_MINIMO_DE_CLAVE}. Genera una nueva:\n"
                '    python -c "import secrets; print(secrets.token_urlsafe(48))"'
            )

        return self


@lru_cache
def get_settings() -> Settings:
    """Instancia única de la configuración (se lee del entorno una sola vez)."""
    return Settings()


settings = get_settings()
