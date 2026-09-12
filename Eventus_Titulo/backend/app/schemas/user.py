"""
Esquemas Pydantic para Usuario
Definen la estructura de datos para requests y responses
"""
from pydantic import AliasChoices, BaseModel, EmailStr, Field, validator
from typing import Optional
from datetime import datetime
import re
from app.schemas.fechas import FechaUTC, FechaUTCOpcional


# Las condiciones de una contraseña, y el orden en que se nombran al faltar.
#
# Se escriben una vez y las usan los dos sitios que piden una contraseña —crear la
# cuenta y cambiarla—, porque si el cambio fuera más laxo que el registro se podría
# rebajar una contraseña buena cambiándola.
#
# Son las mismas cinco que enseña el formulario en `frontend/src/cuenta/clave.js`, y
# tienen que seguir siéndolo: la lista de allí es la promesa y ésta es la que decide.
REGLAS_DE_CONTRASENA = [
    (r".{8,}", "al menos 8 caracteres"),
    (r"[A-ZÁÉÍÓÚÜÑ]", "una mayúscula"),
    (r"[a-záéíóúüñ]", "una minúscula"),
    (r"\d", "un número"),
    (r"[^A-Za-z0-9]", "un símbolo"),
]


def validar_fortaleza(clave: str) -> str:
    """
    Que la contraseña no sea adivinable de un vistazo.

    Antes la única regla era el largo, y con eso «12345678» pasaba: ocho dígitos
    seguidos están en la primera página de cualquier lista de contraseñas
    filtradas. El largo mide cuánto se tarda en escribirla, no cuánto se tarda en
    adivinarla.

    El mensaje nombra **todo lo que falta de una vez** y no lo primero que falla.
    Ir descubriendo las reglas de una en una, a un intento por regla, es la peor
    forma de contarlas — y quien las quiera ver antes de escribir nada las tiene en
    la «i» del formulario.

    Esto **no toca a las cuentas que ya existen**: entrar no valida la contraseña
    contra estas reglas, solo la compara con la guardada. Solo se aplica a la que se
    crea o se cambia, que es cuando se puede elegir.
    """
    faltan = [texto for patron, texto in REGLAS_DE_CONTRASENA if not re.search(patron, clave)]
    if faltan:
        if len(faltan) == 1:
            enumeradas = faltan[0]
        else:
            enumeradas = ", ".join(faltan[:-1]) + " y " + faltan[-1]
        raise ValueError(f"La contraseña necesita {enumeradas}")
    return clave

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
        return validar_fortaleza(v)

    @validator('rut')
    def validate_rut(cls, v):
        if not v:
            return v
        if not re.match(r'^\d{1,2}\.\d{3}\.\d{3}[-][0-9kK]{1}$', v):
            raise ValueError('RUT debe tener formato XX.XXX.XXX-X')
        # Los de relleno pasan el módulo 11 —los ocho, de 11.111.111-1 a
        # 88.888.888-8— y son los que se teclean para no poner el propio. El dígito
        # verificador dice que el número está bien escrito, no que sea de alguien.
        # La misma regla que `frontend/src/cuenta/rut.js`; solo los dígitos
        # repetidos, para no rechazar RUT de verdad.
        cuerpo_escrito = v.split('-')[0].replace('.', '')
        if len(set(cuerpo_escrito)) == 1:
            raise ValueError('Ese RUT no es válido: escribe el tuyo')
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
        # Las mismas reglas que al registrarse. Si aquí fueran más laxas, se podría
        # rebajar una contraseña buena cambiándola.
        return validar_fortaleza(v)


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

    @validator('organization_name')
    def validar_nombre(cls, v):
        """
        Que tenga letras. `min_length=2` las contaba sin mirar cuáles, y por ahí
        entró una solicitud llamada «41231241254» el 28-08-2026. Un nombre puede
        llevar cifras —«Productora 22»— pero no puede ser solo cifras.
        """
        if len(re.findall(r'[^\W\d_]', v, flags=re.UNICODE)) < 2:
            raise ValueError('El nombre de la organización tiene que llevar letras')
        return v

    @validator('phone')
    def validar_telefono(cls, v):
        """
        Un teléfono chileno: nueve dígitos, con o sin `+56`, y un primer dígito que
        exista —9 en los móviles, de 2 a 8 en los códigos de área de la red fija—.

        El mínimo de ocho caracteres aceptaba `123213123`, que no es de nadie.
        """
        digitos = re.sub(r'\D', '', v)
        if digitos.startswith('56') and len(digitos) > 9:
            digitos = digitos[2:]
        if not re.fullmatch(r'[2-9]\d{8}', digitos):
            raise ValueError('El teléfono tiene que ser chileno, de nueve dígitos')
        return v

    @validator('organization_website')
    def validar_enlace(cls, v):
        """
        Una dirección con punto y extensión, o una cuenta con arroba.

        `min_length=4` sin espacios dejaba pasar `ASDASDASDA`. Es el punto lo que
        separa un dominio de una palabra suelta. No se comprueba que la página
        exista —eso es una petición a internet desde el validador— sino que tenga la
        forma de una dirección; lo demás lo abre quien aprueba la solicitud.
        """
        limpio = v.strip()
        cuenta = re.fullmatch(r'@[A-Za-z0-9._]{2,30}', limpio)
        etiqueta = r'[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?'
        direccion = re.fullmatch(rf'(https?://)?({etiqueta}\.)+[A-Za-z]{{2,}}(/\S*)?', limpio)
        if not cuenta and not direccion:
            raise ValueError('Escribe una dirección como miorg.cl o una cuenta como @miorg')
        return limpio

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
    # El plan comercial de la cuenta, y hasta cuándo si es de suscripción.
    #
    # ------------------------------------------------------------------------
    # Faltaban, y era el eslabón que dejaba la pantalla mintiendo
    # ------------------------------------------------------------------------
    # `User.plan` existe desde el 23 de agosto de 2026, el servidor decide con él
    # —`comprobar_cupo`, `limite_de_imagenes`, el 402 de `promocionar`— y la
    # pantalla de Planes tiene un distintivo «El tuyo» para señalar el que toca.
    # Pero este esquema nunca lo devolvió, así que el cliente leía `undefined` y
    # caía en su valor por defecto: **una cuenta Productora veía el sello «El
    # tuyo» sobre el plan Gratis** mientras el servidor la trataba como
    # Productora. Lo cazó Daniel recorriendo la app el 11 de septiembre de 2026,
    # notando que la pantalla decía una cosa y el comportamiento otra.
    #
    # Es el mismo patrón de todo lo demás de esa sesión: construido en el
    # servidor, sin puerta en el cliente.
    #
    # Se puede exponer aquí sin más porque `UserResponse` ya no viaja en ninguna
    # respuesta pública —para eso está `UsuarioPublico`, ver su nota— y todas las
    # rutas que lo usan son la propia cuenta o de administración.
    plan: str = "gratis"
    plan_hasta: FechaUTCOpcional = None
    # El rechazo de la solicitud de organizador, si lo hubo. Es lo que convierte
    # la tarjeta «Solicitud en revisión» del menú en el canal por el que se
    # entera la persona rechazada — ver la nota del modelo.
    acreditacion_rechazada_at: FechaUTCOpcional = None
    acreditacion_motivo_rechazo: Optional[str] = None
    created_at: FechaUTC
    full_name: str

    class Config:
        from_attributes = True  # Para trabajar con modelos SQLAlchemy

class RechazoDeAcreditacion(BaseModel):
    """
    Decir que no a una solicitud de organizador.

    **El motivo es obligatorio y con un mínimo de largo**, igual que al rechazar
    un evento. No es burocracia: lo que se entrega no es la negativa, es lo que
    hay que corregir para volver a intentarlo. Un «no» de tres letras obliga a
    adivinar, y quien adivina vuelve a mandar exactamente lo mismo.
    """
    motivo: str = Field(
        ...,
        min_length=15,
        max_length=500,
        description="Qué falta o qué está mal, en palabras que la persona pueda corregir",
    )

    @validator("motivo")
    def no_solo_espacios(cls, v):
        if not v.strip():
            raise ValueError("El motivo no puede estar en blanco")
        return v.strip()


# Esquema para token JWT
class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse