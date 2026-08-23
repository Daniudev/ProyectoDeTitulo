"""
Endpoints de la API para usuarios
Rutas: registro, login, perfil, organizadores
"""
from datetime import timedelta
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.auth import create_access_token, verify_token, ACCESS_TOKEN_EXPIRE_MINUTES
from app.services.user_service import UserService
from app.schemas.user import (
    UserCreate, UserResponse, UserLogin, UserUpdate, 
    BecomeOrganizer, Token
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

@router.post("/become-organizer", response_model=UserResponse)
async def become_organizer(
    organizer_data: BecomeOrganizer,
    current_user = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Convertir usuario actual en organizador
    """
    if current_user.is_organizer:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ya eres organizador"
        )
    
    return UserService.become_organizer(db, current_user.id, organizer_data)

@router.get("/test-auth")
async def test_authentication(
    current_user = Depends(get_current_user)
):
    """
    Endpoint para probar autenticación
    """
    return {
        "message": f"¡Hola {current_user.full_name}!",
        "user_id": current_user.id,
        "username": current_user.username,
        "is_organizer": current_user.is_organizer
    }