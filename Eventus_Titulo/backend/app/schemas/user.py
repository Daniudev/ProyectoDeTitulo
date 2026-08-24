"""
Esquemas Pydantic para Usuario
Definen la estructura de datos para requests y responses
"""
from pydantic import AliasChoices, BaseModel, EmailStr, Field, validator
from typing import Optional
from datetime import datetime
import re
from app.schemas.fechas import FechaUTC, FechaUTCOpcional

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
    """
    Crear una cuenta.

    El RUT **ya no es obligatorio aquí**, y es un cambio con motivo.

    Estaba en `rut: str`, o sea que toda cuenta nueva tenía que entregar su RUT.
    Pero la columna es `nullable=True` y `UserBase` ya lo declara opcional: el
    único que lo exigía era este esquema. Y quien entra a Eventus a mirar el mapa
    y guardar un evento no tiene por qué dar su número de identidad — no hay nada
    que hacer con él hasta que esa persona quiera publicar y haya que comprobar
    quién es. Recogerlo antes es guardar un dato sensible sin uso, que es lo que
    hay que no hacer.

    Donde sí se pide es en `BecomeOrganizer`, que es el momento en que hace falta,
    y es exactamente lo que hace el formulario del prototipo: paso 1 sin RUT, paso
    2 con RUT. Las dos mitades llegaron a lo mismo por separado.

    El validador de formato y de dígito verificador sigue puesto: si llega, tiene
    que ser un RUT de verdad.
    """
    password: str
    rut: Optional[str] = None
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
    """
    Pedir ser organizador.

    **Aquí no hay campos opcionales, y es la decisión de fondo.** Esto es una
    solicitud que una persona del equipo tiene que aprobar, y no se puede aprobar
    lo que no está: un «(opcional)» significaría «llega a la cola sin lo que hace
    falta para decidir».

    Estaban opcionales `organization_description` y `organization_website`, y el
    teléfono y el RUT no aparecían. O sea que se podía pedir la acreditación
    entregando dos campos, y quien tuviera que revisarla no tenía ni cómo llamar
    ni a quién estaba aprobando.

    Las columnas siguen siendo `nullable=True` en la base, y está bien: un
    asistente no tiene organización. **Lo obligatorio es el formulario, no la
    columna.**

    El RUT viene aquí y no en el registro: es el momento en que hace falta. Ver la
    nota de `UserCreate`.
    """
    organization_name: str = Field(..., min_length=2, max_length=100)
    organization_type: str
    organization_description: str = Field(
        ...,
        min_length=20,
        max_length=2000,
        description="Qué organizan. Por debajo de 20 caracteres no hay nada que leer.",
    )
    organization_website: str = Field(
        ...,
        min_length=4,
        max_length=200,
        description="Un enlace que se pueda abrir, o un @ de Instagram.",
    )
    # Cómo dar con quien pide. Sin esto la solicitud no se puede resolver.
    rut: str
    phone: str = Field(..., min_length=8, max_length=15)

    @validator('rut')
    def validar_rut(cls, v):
        # El mismo validador que al crear la cuenta, reutilizado: dos copias de
        # esto se habrían desincronizado en el primer cambio.
        return UserCreate.validate_rut(v)

# Esquema para actualizar usuario
class UserUpdate(BaseModel):
    first_name: Optional[str] = None
    last_name: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[EmailStr] = None

# Esquema de respuesta (lo que devuelve la API)
class UsuarioPublico(BaseModel):
    """
    Lo que un desconocido puede saber de una persona.

    ------------------------------------------------------------------------
    Por qué existe: una fuga de datos personales, encontrada el 24 ago 2026
    ------------------------------------------------------------------------
    `UserResponse` iba anidado en las respuestas de eventos, comentarios y me
    gusta, y esas rutas son **públicas**. Comprobado sin token:

        GET /api/events/{id}          → email, teléfono, RUT y is_admin
                                        del organizador
        GET /api/comments/event/{id}  → email y RUT de **cada persona**
                                        que comentó

    O sea que cualquiera podía recolectar los RUT de los usuarios de la
    plataforma recorriendo los comentarios. Un RUT es un identificador nacional,
    y esto es la peor de las cosas encontradas en la auditoría: la clave
    commiteada era explotable, esto era una fuga pasiva y continua.

    `is_admin` público es su propio problema: le dice a quien mire qué cuentas
    vale la pena atacar.

    ------------------------------------------------------------------------
    Qué entra aquí, y el criterio
    ------------------------------------------------------------------------
    Solo lo que la persona **eligió** hacer público al usar la plataforma: su
    nombre de usuario, su nombre, y —si es organizador— los datos de la
    organización, que existen justamente para que el público los vea.

    Fuera: email, teléfono, RUT, `is_admin`, `is_active`, `email_verified` y el
    plan comercial. Nada de eso le sirve a quien mira un evento, y todo eso le
    sirve a quien quiere hacer daño.

    `verificado` sí entra: es el sello de acreditación, y su función **es** ser
    público — quien decide si le confía su sábado a un organizador necesita
    saberlo.
    """
    id: int
    username: str
    first_name: str
    last_name: str
    full_name: Optional[str] = None

    # Solo tienen valor en un organizador; en el resto van nulos.
    is_organizer: bool = False
    organization_name: Optional[str] = None
    organization_type: Optional[str] = None
    organization_description: Optional[str] = None
    organization_website: Optional[str] = None
    verificado: bool = Field(
        False,
        validation_alias=AliasChoices("verificado", "documents_verified"),
        description="Si la plataforma acreditó los datos de la organización",
    )

    class Config:
        from_attributes = True
        populate_by_name = True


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
    created_at: FechaUTC
    full_name: str
    
    class Config:
        from_attributes = True  # Para trabajar con modelos SQLAlchemy

# Esquema para token JWT
class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse