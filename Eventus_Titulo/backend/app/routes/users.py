"""
Endpoints de la API para usuarios
Rutas: registro, login, perfil, organizadores
"""
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.auth import create_access_token, verify_token, ACCESS_TOKEN_EXPIRE_MINUTES
from app.core.time import as_aware
from app.services.pago_service import PagoService
from app.services.user_service import UserService
from app.services.recomendacion_service import RecomendacionService
from app.schemas.recomendacion import MisIntereses
from app.core.planes import PLANES
from app.schemas.user import (
    UserCreate, UserResponse, UserLogin, UserUpdate, RechazoDeAcreditacion, 
    BecomeOrganizer, CambioContrasena, Token
)

# Configurar OAuth2
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/users/login")

# Crear router
router = APIRouter(prefix="/api/users", tags=["usuarios"])

# Dependencia para obtener usuario actual
async def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db)
):
    """
    Obtener usuario actual desde el token JWT
    """
    payload = verify_token(token)
    username = payload.get("sub")
    user = UserService.get_user_by_username(db, username)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Usuario no encontrado"
        )

    # Un token emitido ANTES del último cambio de contraseña ya no vale.
    #
    # Es lo que hace que cambiar la contraseña cierre las sesiones abiertas en
    # otros dispositivos. Un JWT es válido por sí mismo hasta que expira, así que
    # sin esta comprobación cambiar la contraseña no echaría a nadie: quien
    # tuviera la sesión robada seguiría dentro hasta que el token caducara.
    #
    # `iat` se compara con un segundo de margen: viene con precisión de segundo
    # (el estándar JWT lo define así) y sin el margen el propio token emitido en
    # el mismo segundo del cambio se rechazaría a sí mismo.
    if user.password_changed_at is not None:
        emitido = payload.get("iat")
        if emitido is None:
            # Token de antes de que existiera `iat`: no se puede fechar, así que
            # se rechaza. Es lo conservador y solo pasa una vez, al desplegar.
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Sesión caducada: vuelve a iniciar sesión"
            )
        cambiada = as_aware(user.password_changed_at)
        if datetime.fromtimestamp(emitido, tz=timezone.utc) < cambiada - timedelta(seconds=1):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Tu contraseña cambió: vuelve a iniciar sesión"
            )

    # El plan Productora es mensual: si a esta cuenta se le venció, vuelve al
    # gratuito antes de que ninguna regla lo lea. Casi siempre no hace nada y no
    # toca la base. Ver `PagoService.vencer_planes`.
    PagoService.vencer_planes(db, user)

    return user


# Dependencia para endpoints restringidos a administradores
async def require_admin(current_user = Depends(get_current_user)):
    """
    Exigir que el usuario autenticado sea administrador.

    Se usa como dependencia en los endpoints que no debe tocar un usuario
    corriente (crear/editar/borrar categorías, ver estadísticas de soporte).
    """
    if not current_user.is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Acceso restringido a administradores"
        )
    return current_user

async def require_organizador_acreditado(current_user = Depends(get_current_user)):
    """
    Exigir que el usuario sea organizador **y** tenga los documentos acreditados.

    Son dos condiciones y no una, porque son dos hechos distintos: rellenar el
    formulario de organizador es una declaración del usuario, y la acreditación
    es la comprobación de esa declaración por parte de la plataforma. Publicar un
    evento con aforo, dirección y hora es un compromiso con quien va a ir, así
    que hace falta lo segundo, no solo lo primero.

    Los dos errores son distintos a propósito. Quien no es organizador tiene algo
    que hacer (rellenar el formulario); quien lo es pero está sin acreditar no
    tiene nada que hacer más que esperar, y decirle «hazte organizador» cuando ya
    lo hizo es una pantalla que miente.
    """
    if not current_user.is_organizer:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Para publicar un evento primero tienes que registrarte como organizador"
        )
    if not current_user.documents_verified:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Tu cuenta de organizador está pendiente de acreditación"
        )
    return current_user


@router.post("/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
async def register_user(
    user_data: UserCreate,
    db: Session = Depends(get_db)
):
    """
    Registrar nuevo usuario
    """
    # Verificar si el usuario ya existe
    if UserService.get_user_by_username(db, user_data.username):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="El nombre de usuario ya existe"
        )
    
    if UserService.get_user_by_email(db, user_data.email):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="El email ya está registrado"
        )
    
    # Crear usuario
    user = UserService.create_user(db, user_data)
    return user

@router.post("/login", response_model=Token)
async def login_user(
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db)
):
    """
    Login de usuario - devuelve JWT token
    """
    user = UserService.authenticate_user(db, form_data.username, form_data.password)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Credenciales incorrectas",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # El login devuelve la cuenta sin pasar por `get_current_user`: sin esto, la
    # app guardaría un plan ya vencido hasta la siguiente petición.
    PagoService.vencer_planes(db, user)

    # Crear token
    access_token_expires = timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = create_access_token(
        data={"sub": user.username},
        expires_delta=access_token_expires
    )
    
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "user": user
    }

@router.get("/me", response_model=UserResponse)
async def get_current_user_profile(
    current_user = Depends(get_current_user)
):
    """
    Obtener perfil del usuario actual
    """
    return current_user

@router.put("/me", response_model=UserResponse)
async def update_current_user(
    user_update: UserUpdate,
    current_user = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Actualizar perfil del usuario actual
    """
    return UserService.update_user(db, current_user.id, user_update)

@router.post("/me/password", response_model=UserResponse)
async def cambiar_mi_contrasena(
    datos: CambioContrasena,
    current_user = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Cambiar la propia contraseña.

    Pide la actual, y al cambiarla **invalida todas las sesiones abiertas**,
    incluida la que hizo la petición: el cliente tiene que volver a iniciar
    sesión. Es incómodo a propósito — es la única forma de que cambiar la
    contraseña sirva para echar a alguien.
    """
    return UserService.cambiar_contrasena(
        db, current_user.id, datos.contrasena_actual, datos.contrasena_nueva
    )


@router.get("/me/intereses", response_model=MisIntereses)
async def mis_intereses(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Mis intereses, deducidos de lo que he hecho.

    **No hay tabla de intereses ni pantalla donde elegirlos**: son las categorías
    de lo que esta persona ha dado me gusta, ha guardado o ha dicho que iría. La
    razón entera está en `recomendacion_service`, y en resumen: un formulario de
    categorías al registrarse lo salta la mayoría, esto no puede quedar
    desactualizado, y es la misma señal que va a usar el modelo de las semanas
    7-9.

    Va bajo `/me/` y con sesión obligatoria porque son datos de comportamiento de
    una persona concreta. Los intereses de alguien no son públicos: dicen qué le
    gusta, y eso es exactamente la clase de dato que `UsuarioPublico` existe para
    no filtrar.
    """
    intereses = RecomendacionService.intereses(db, current_user.id)
    return MisIntereses(intereses=intereses, suficiente=len(intereses) > 0)


@router.post("/become-organizer", response_model=UserResponse)
async def become_organizer(
    organizer_data: BecomeOrganizer,
    current_user = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Pedir ser organizador, o volver a pedirlo después de un rechazo.

    Quién puede y quién no lo decide el servicio: ver `become_organizer`.
    """
    return UserService.become_organizer(db, current_user.id, organizer_data)


# ---------------------------------------------------------------------------
# Acreditación de organizadores (administración)
# ---------------------------------------------------------------------------
#
# Sin estos dos endpoints el guard de `require_organizador_acreditado` sería un
# callejón sin salida: `documents_verified` existía en el modelo desde el primer
# día pero **nada lo ponía nunca en True**, así que exigirlo dejaría a todos los
# organizadores sin poder publicar, para siempre.
#
# La acreditación es deliberadamente un acto humano y registrado, no automático.
# Lo que se comprueba —que la organización existe y es quien dice ser— no es algo
# que un programa pueda verificar solo.

@router.get("/organizadores/pendientes", response_model=list[UserResponse])
async def listar_organizadores_pendientes(
    _admin = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """
    Los organizadores que rellenaron el formulario y esperan acreditación.

    Es la cola de trabajo del administrador. Sin esta lista, acreditar exigiría
    saberse de memoria el id de quien está esperando.
    """
    return UserService.listar_organizadores_pendientes(db)


@router.post("/{user_id}/acreditar", response_model=UserResponse)
async def acreditar_organizador(
    user_id: int,
    _admin = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Dar por acreditados los documentos de un organizador."""
    return UserService.definir_acreditacion(db, user_id, True)


@router.post("/{user_id}/rechazar-acreditacion", response_model=UserResponse)
async def rechazar_acreditacion(
    user_id: int,
    datos: RechazoDeAcreditacion,
    _admin = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """
    Decir que no a una solicitud de organizador, con el motivo escrito.

    ------------------------------------------------------------------------
    Por qué no hace falta un sistema de notificaciones
    ------------------------------------------------------------------------
    Era el argumento para no construir esto: avisar a la persona rechazada
    parecía necesitar correo y una bandeja de avisos dentro de la aplicación, y
    ninguna de las dos está en el alcance.

    La salida es de Daniel, del 11 de septiembre de 2026: **la tarjeta que ya
    existe en el menú es el canal**. Quien espera ve «Solicitud en revisión»;
    quien es rechazado ve, en ese mismo sitio, que lo fue y por qué. Un buzón
    para un solo mensaje no necesita ser un buzón.

    Es distinto de `revocar-acreditacion`: aquello retira una acreditación que ya
    se dio, esto contesta una que se pidió. Por eso rechazar una cuenta ya
    acreditada devuelve 409 y señala la otra ruta.
    """
    return UserService.rechazar_acreditacion(db, user_id, datos.motivo)


@router.post("/{user_id}/revocar-acreditacion", response_model=UserResponse)
async def revocar_acreditacion(
    user_id: int,
    _admin = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """
    Retirar la acreditación de un organizador.

    Existe porque una acreditación que no se puede retirar no es una
    acreditación: si la organización deja de ser quien decía, la plataforma
    tiene que poder dejar de respaldarla. Los eventos que ya publicó **no se
    tocan** — quien compró una entrada no tiene culpa de esto; lo que pierde es
    la capacidad de publicar nuevos.
    """
    return UserService.definir_acreditacion(db, user_id, False)


# ---------------------------------------------------------------------------
# Planes comerciales (administración)
# ---------------------------------------------------------------------------
#
# Hoy el plan lo cambia un administrador. Cuando exista la pasarela de pago
# simulada, será ella la que llame a `definir_plan` **después de confirmar la
# transacción**, y no antes: el derecho adquirido se entrega contra una
# confirmación exitosa, nunca contra una intención de pago.
#
# Que estos endpoints existan ya no es adelantarse: son la operación de soporte
# que hace falta de todos modos (un cobro que falló, una cortesía, una
# corrección), y son el punto donde la pasarela se va a enchufar sin tocar nada
# más.

@router.get("/planes")
async def listar_planes():
    """
    El catálogo de planes con sus precios y límites. Público.

    Sale de `app/core/planes.py`, que es el único sitio donde viven los precios.
    Público porque la pantalla de planes tiene que poder mostrarlos sin que
    nadie haya iniciado sesión: quien está decidiendo si registrarse necesita
    saber cuánto cuesta antes de registrarse.
    """
    return {
        "planes": [
            {"clave": clave, **datos} for clave, datos in PLANES.items()
        ],
        "moneda": "CLP",
        "nota": "Precios sin IVA. Valores de referencia, pendientes de validación con organizadores.",
    }


@router.post("/{user_id}/plan/{plan}", response_model=UserResponse)
async def definir_plan_de_usuario(
    user_id: int,
    plan: str,
    _admin = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Poner a un organizador en un plan de cuenta. Solo administradores."""
    return UserService.definir_plan(db, user_id, plan)
