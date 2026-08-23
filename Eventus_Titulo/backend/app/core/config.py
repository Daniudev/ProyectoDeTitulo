"""
Configuración central de la aplicación.

Todo lo que cambia entre entornos (local, Docker, Azure) se lee desde variables
de entorno o desde el archivo .env. Nada de secretos escritos en el código.
"""
from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

# Raíz del backend: .../backend (config.py está en backend/app/core/)
BASE_DIR = Path(__file__).resolve().parents[2]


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

    # --- Base de datos ---
    # SQLite en desarrollo; en la semana 6 pasa a PostgreSQL cambiando solo esta variable.
    DATABASE_URL: str = f"sqlite:///{BASE_DIR / 'database' / 'eventus.db'}"

    # --- Seguridad / JWT ---
    # Obligatoria: no tiene valor por defecto a propósito.
    SECRET_KEY: str
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24  # 24 horas

    # --- CORS ---
    # Lista separada por comas en el .env.
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    @property
    def cors_origins_list(self) -> list[str]:
        """Los orígenes de CORS como lista, ya limpios de espacios y vacíos."""
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def is_sqlite(self) -> bool:
        return self.DATABASE_URL.startswith("sqlite")


@lru_cache
def get_settings() -> Settings:
    """Instancia única de la configuración (se lee del entorno una sola vez)."""
    return Settings()


settings = get_settings()
