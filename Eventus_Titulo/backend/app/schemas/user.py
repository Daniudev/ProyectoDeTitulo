"""
Esquemas Pydantic para Usuario
Definen la estructura de datos para requests y responses
"""
from pydantic import BaseModel, EmailStr, validator
from typing import Optional
from datetime import datetime
import re

# Esquema base con campos comunes
class UserBase(BaseModel):
    username: str
    email: EmailStr
    first_name: str
    last_name: str
    phone: Optional[str] = None
    rut: Optional[str] = None  # Opcional en respuestas (usuarios legacy pueden no tenerlo)

# Esquema para crear usuario (registro)
class UserCreate(UserBase):
    password: str
    rut: str  # Obligatorio solo al crear
    terms_accepted: bool = True

    @validator('password')
    def validate_password(cls, v):
        if len(v) < 8:
            raise ValueError('La contraseña debe tener al menos 8 caracteres')
        return v

    @validator('rut')
    def validate_rut(cls, v):
        if not v:
            return v
        if not re.match(r'^\d{1,2}\.\d{3}\.\d{3}[-][0-9kK]{1}$', v):
            raise ValueError('RUT debe tener formato XX.XXX.XXX-X')
        # Validar dígito verificador
        clean = v.replace('.', '').replace('-', '').upper()
        body, dv = clean[:-1], clean[-1]
        total, mult = 0, 2
        for digit in reversed(body):
            total += int(digit) * mult
            mult = 2 if mult == 7 else mult + 1
        remainder = 11 - (total % 11)
        expected = '0' if remainder == 11 else ('K' if remainder == 10 else str(remainder))
        if dv != expected:
            raise ValueError('RUT inválido: dígito verificador incorrecto')
        return v

class CambioContrasena(BaseModel):
    """Entrada del cambio de contraseña."""
    contrasena_actual: str
    contrasena_nueva: str

    @validator('contrasena_nueva')
    def validar_nueva(cls, v):
        # El mismo mínimo que al registrarse. Si aquí fuera más laxo, se podría
        # rebajar una contraseña buena cambiándola.
        if len(v) < 8:
            raise ValueError('La contraseña debe tener al menos 8 caracteres')
        return v


# Esquema para login
class UserLogin(BaseModel):
    username: str
    password: str

# Esquema para convertir en organizador
class BecomeOrganizer(BaseModel):
    organization_name: str
    organization_type: str
    organization_description: Optional[str] = None
    organization_website: Optional[str] = None

# Esquema para actualizar usuario
class UserUpdate(BaseModel):
    first_name: Optional[str] = None
    last_name: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[EmailStr] = None

# Esquema de respuesta (lo que devuelve la API)
class UserResponse(UserBase):
    id: int
    is_active: bool
    email_verified: bool
    is_organizer: bool
    organization_name: Optional[str] = None
    organization_type: Optional[str] = None
    organization_description: Optional[str] = None
    organization_website: Optional[str] = None
    documents_verified: bool
    is_admin: bool = False
    created_at: datetime
    full_name: str
    
    class Config:
        from_attributes = True  # Para trabajar con modelos SQLAlchemy

# Esquema para token JWT
class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse