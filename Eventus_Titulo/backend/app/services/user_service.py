"""
Servicios para operaciones CRUD de usuarios
Lógica de negocio para el manejo de usuarios
"""
from datetime import timedelta

from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from fastapi import HTTPException, status
from typing import Optional

from app.models.user import User
from app.schemas.user import UserCreate, UserUpdate, BecomeOrganizer
from app.core.auth import get_password_hash, verify_password
from app.core import planes
from app.core.time import utcnow

class UserService:
    """
    Clase con todos los servicios relacionados a usuarios
    """
    
    @staticmethod
    def create_user(db: Session, user_data: UserCreate) -> User:
        """
        Crear un nuevo usuario
        """
        try:
            # Hash de la contraseña
            hashed_password = get_password_hash(user_data.password)
            
            # Crear el objeto usuario
            db_user = User(
                username=user_data.username,
                email=user_data.email,
                first_name=user_data.first_name,
                last_name=user_data.last_name,
                phone=user_data.phone,
                rut=user_data.rut,
                hashed_password=hashed_password,
                terms_accepted=user_data.terms_accepted
            )
            
            # Guardar en base de datos
            db.add(db_user)
            db.commit()
            db.refresh(db_user)
            
            return db_user
            
        except IntegrityError as e:
            db.rollback()
            if "username" in str(e):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="El nombre de usuario ya existe"
                )
            elif "email" in str(e):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="El email ya está registrado"
                )
            elif "rut" in str(e):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="El RUT ya está registrado"
                )
            else:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Error al crear usuario"
                )
    
    @staticmethod
    def get_user_by_username(db: Session, username: str) -> Optional[User]:
        """
        Obtener usuario por nombre de usuario
        """
        return db.query(User).filter(User.username == username).first()
    
    @staticmethod
    def get_user_by_email(db: Session, email: str) -> Optional[User]:
        """
        Obtener usuario por email
        """
        return db.query(User).filter(User.email == email).first()
    
    @staticmethod
    def get_user_by_id(db: Session, user_id: int) -> Optional[User]:
        """
        Obtener usuario por ID
        """
        return db.query(User).filter(User.id == user_id).first()
    
    @staticmethod
    def authenticate_user(db: Session, email: str, password: str) -> Optional[User]:
        user = UserService.get_user_by_email(db, email)
        if not user:
            return None
        if not verify_password(password, user.hashed_password):
            return None
        if not user.is_active:
            return None
        return user
    
    @staticmethod
    def update_user(db: Session, user_id: int, user_update: UserUpdate) -> User:
        """
        Actualizar datos de usuario: nombre, apellido, teléfono y correo.

        ------------------------------------------------------------------------
        El correo repetido era un 500, y tenía que ser un 400
        ------------------------------------------------------------------------
        Esto hacía `setattr` sobre cada campo enviado y confiaba en la base. Pero
        `users.email` es único, así que poner el correo de otra cuenta terminaba
        en `IntegrityError` al hacer commit: un **500** con un texto de SQLAlchemy
        que no se le puede enseñar a nadie.

        La diferencia importa porque son dos cosas distintas: un 500 dice «esto
        se rompió, vuelve a intentarlo», y aquí no hay nada que reintentar — hay
        que escribir otro correo. La comprobación se hace antes del commit y con
        `User.id != user.id`, para que guardar sin tocar el correo no choque
        consigo mismo.

        ------------------------------------------------------------------------
        Cambiar de correo deshace la verificación, y no es un castigo
        ------------------------------------------------------------------------
        `email_verified` dice «alguien demostró que abre este buzón». En cuanto el
        buzón es otro, esa prueba ya no vale: mantener el sello sería afirmar de
        una dirección nueva algo que nadie ha comprobado, y es exactamente así
        como una cuenta se apropia de un correo ajeno.

        Baja sola aquí y no en la ruta porque es una consecuencia del dato, no de
        quién lo pidió: valdría igual si mañana lo cambiara un administrador.
        """
        user = UserService.get_user_by_id(db, user_id)
        if not user:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Usuario no encontrado"
            )

        # Solo los campos que se enviaron: `exclude_unset` distingue «no lo mando»
        # de «lo mando vacío», y sin eso guardar el formulario borraría el
        # teléfono de quien no lo tocó.
        update_data = user_update.dict(exclude_unset=True)

        correo = update_data.get("email")
        if correo and correo != user.email:
            ocupado = db.query(User).filter(
                User.email == correo,
                User.id != user.id,
            ).first()
            if ocupado:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Ese correo ya está en uso por otra cuenta"
                )
            user.email_verified = False

        for field, value in update_data.items():
            setattr(user, field, value)

        db.commit()
        db.refresh(user)
        return user
    
    @staticmethod
    def become_organizer(db: Session, user_id: int, organizer_data: BecomeOrganizer) -> User:
        """
        Pedir ser organizador, o volver a pedirlo después de un rechazo.

        ------------------------------------------------------------------
        Quién puede mandar la solicitud
        ------------------------------------------------------------------
        La ruta decía que no a **cualquier** organizador («Ya eres
        organizador»), y eso incluía a quien fue rechazado: un rechazo deja
        `is_organizer` encendido —ver la nota del modelo—, así que «Corregir y
        volver a enviarla», que es lo que el menú le ofrece a esa persona, no
        podía funcionar nunca. Ahora hay tres casos y cada uno dice lo suyo:

          - Acreditado → no hace falta pedirlo otra vez.
          - Esperando, sin rechazo → ya está en la cola; mandarla de nuevo solo
            la duplicaría.
          - Rechazado, o todavía asistente → se acepta.
        """
        user = UserService.get_user_by_id(db, user_id)
        if not user:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Usuario no encontrado"
            )
        if user.is_organizer and user.documents_verified:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Ya eres organizador acreditado: no hace falta volver a pedirlo.",
            )
        if user.is_organizer and user.acreditacion_rechazada_at is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Tu solicitud ya está en revisión. Te respondemos entre 2 y 5 días hábiles.",
            )

        # Actualizar campos de organizador
        user.is_organizer = True
        user.organization_name = organizer_data.organization_name
        user.organization_type = organizer_data.organization_type
        user.organization_description = organizer_data.organization_description
        user.organization_website = organizer_data.organization_website
        # El RUT y el teléfono se guardan aquí porque es aquí donde se piden: el
        # registro no los recoge. Ver las notas de `UserCreate` y
        # `BecomeOrganizer`.
        user.rut = organizer_data.rut
        user.phone = organizer_data.phone

        # Volver a mandar la solicitud borra el rechazo anterior, y con él la
        # tarjeta que enseñaba el motivo. Es lo que devuelve a esta cuenta a la
        # cola del panel: sin esto, corregir lo que le pidieron no serviría de
        # nada porque nadie volvería a verla.
        user.acreditacion_rechazada_at = None
        user.acreditacion_motivo_rechazo = None

        try:
            db.commit()
        except IntegrityError as e:
            db.rollback()
            # `users.rut` es UNIQUE, así que un RUT ya usado por otra cuenta
            # rompía aquí y salía como **500**. Es un dato que la persona escribió
            # en el formulario, o sea un conflicto de su petición y no un fallo del
            # servidor: tiene que poder leerlo y corregirlo.
            #
            # 409 y no 400: la petición está bien formada —el RUT es válido y pasa
            # su dígito verificador—, lo que ocurre es que el estado del mundo ya
            # tiene ese RUT en otra parte.
            #
            # `create_user` ya lo trataba así al registrarse; esto era el mismo
            # camino sin la misma red.
            if "rut" in str(e):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=(
                        "Ese RUT ya está registrado en otra cuenta. Si es tuyo y no "
                        "recuerdas con qué correo entrabas, escríbenos desde "
                        "«¿No puedes entrar?»."
                    ),
                )
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="No se pudo guardar la solicitud de organizador",
            )

        db.refresh(user)
        return user
    
    @staticmethod
    def listar_organizadores_pendientes(db: Session):
        """
        Organizadores con el formulario relleno y sin acreditar.

        Se ordena por `updated_at` para que el que lleva más tiempo esperando
        salga primero: una cola que no respeta el orden de llegada acaba
        atendiendo siempre a los últimos.

        **Los rechazados no vuelven a la cola.** Sin este filtro, decir que no
        dejaría la fila donde estaba y el mismo administrador se la encontraría
        cada vez que abriera el panel, con la única salida de volver a
        rechazarla. Vuelven solos cuando la persona corrige su solicitud:
        `become_organizer` limpia el rechazo, y entonces esta consulta los ve
        otra vez — que es exactamente lo que tiene que pasar.
        """
        return db.query(User).filter(
            User.is_organizer.is_(True),
            User.documents_verified.is_(False),
            User.acreditacion_rechazada_at.is_(None),
        ).order_by(User.updated_at.asc().nullsfirst()).all()

    @staticmethod
    def definir_acreditacion(db: Session, user_id: int, acreditado: bool) -> User:
        """Acredita o revoca la acreditación de un organizador."""
        user = UserService.get_user_by_id(db, user_id)
        if not user:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Usuario no encontrado"
            )
        if not user.is_organizer:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Este usuario no es organizador, así que no hay nada que acreditar"
            )
        user.documents_verified = acreditado
        if acreditado:
            # Acreditar borra el rechazo anterior. Si no, la tarjeta del menú
            # seguiría enseñando el motivo de un «no» que ya se revirtió, que es
            # peor que no decir nada.
            user.acreditacion_rechazada_at = None
            user.acreditacion_motivo_rechazo = None
        db.commit()
        db.refresh(user)
        return user

    @staticmethod
    def rechazar_acreditacion(db: Session, user_id: int, motivo: str) -> User:
        """
        Decir que no a una solicitud de organizador, **con el motivo escrito**.

        ------------------------------------------------------------------------
        Faltaba, y su ausencia dejaba gente esperando para siempre
        ------------------------------------------------------------------------
        El servidor sabía acreditar y revocar. Rechazar no existía, así que un
        administrador que dijera «no» solo podía quitar la fila de su cola: la
        persona seguía viendo «Solicitud en revisión» indefinidamente y sin saber
        por qué. Un rechazo que no se registra no es un rechazo, es un olvido.

        ------------------------------------------------------------------------
        El motivo es obligatorio, igual que al rechazar un evento
        ------------------------------------------------------------------------
        Y por lo mismo: lo que se está entregando no es la negativa, es **lo que
        hay que corregir para volver a intentarlo**. Sin eso, el rechazo obliga a
        adivinar, y quien adivina vuelve a mandar lo mismo.

        `is_organizer` se queda encendido: ver la nota del modelo.
        """
        user = UserService.get_user_by_id(db, user_id)
        if not user:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Usuario no encontrado"
            )
        if not user.is_organizer:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Este usuario no ha solicitado ser organizador"
            )
        if user.documents_verified:
            # 409 y no 400: la petición está bien formada, es el estado el que no
            # lo permite. Y hay una acción correcta que ofrecer, que es la otra.
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    "Esta organización ya está acreditada. Para retirarle la "
                    "acreditación, usa revocar."
                ),
            )

        user.acreditacion_rechazada_at = utcnow()
        user.acreditacion_motivo_rechazo = motivo.strip()
        db.commit()
        db.refresh(user)
        return user

    @staticmethod
    def cambiar_contrasena(db: Session, user_id: int, actual: str, nueva: str) -> User:
        """
        Cambia la contraseña, pidiendo la actual.

        Pedir la actual no es burocracia: sin ella, una sesión robada o un
        computador que quedó abierto en un café permite quedarse con la cuenta
        para siempre, cambiando la contraseña del dueño.

        Al cambiarla se sella `password_changed_at`, y eso **invalida todos los
        tokens ya emitidos** (ver `get_current_user`). Es la otra mitad de la
        función: cambiar la contraseña sin cerrar las sesiones abiertas deja
        dentro exactamente a quien querías echar.
        """
        user = UserService.get_user_by_id(db, user_id)
        if not user:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Usuario no encontrado"
            )
        if not verify_password(actual, user.hashed_password):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="La contraseña actual no es correcta"
            )
        if verify_password(nueva, user.hashed_password):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="La contraseña nueva es igual a la actual"
            )

        user.hashed_password = get_password_hash(nueva)
        user.password_changed_at = utcnow()
        db.commit()
        db.refresh(user)
        return user

    @staticmethod
    def definir_plan(db: Session, user_id: int, plan: str) -> User:
        """
        Cambia el plan de cuenta de un organizador.

        Solo acepta planes **de cuenta**: `por_evento` no es un plan, es una
        compra suelta que destaca un evento concreto. Aceptarlo aquí dejaría una
        cuenta en un estado que el catálogo no sabe interpretar.
        """
        user = UserService.get_user_by_id(db, user_id)
        if not user:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Usuario no encontrado"
            )
        if not planes.plan_valido(plan):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"«{plan}» no es un plan de cuenta. "
                    f"Opciones: {', '.join(planes.PLANES_DE_CUENTA)}. "
                    f"«{planes.POR_EVENTO}» se compra por evento, no por cuenta."
                )
            )
        if not user.is_organizer:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Los planes son para organizadores; este usuario no lo es"
            )

        user.plan = plan
        # La suscripción dura un mes desde ahora; el gratuito no expira.
        user.plan_hasta = (
            utcnow() + timedelta(days=30) if plan != planes.GRATIS else None
        )
        db.commit()
        db.refresh(user)
        return user

    @staticmethod
    def get_all_users(db: Session, skip: int = 0, limit: int = 100):
        """
        Obtener lista de usuarios (para admin)
        """
        return db.query(User).offset(skip).limit(limit).all()