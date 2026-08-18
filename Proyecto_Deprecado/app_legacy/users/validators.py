from django.core.exceptions import ValidationError 
import re 

# VALIDADOR DE CONTRASEÑA PERSONALIZADO
class CustomPasswordValidator:
    def __init__(self):
        self.minimum_length = 10 
        self.special_characters = "!@#$%^&*(),.?\":{}|<>" 

    def validate(self, password, user=None): 
        if not any(char.isupper() for char in password): 
            raise ValidationError( 
                'La contraseña debe contener al menos una letra mayúscula.', 
                code='password_no_upper', 
            ) 
        
        if not any(char.islower() for char in password):  
            raise ValidationError( 
                'La contraseña debe contener al menos una letra minúscula.', 
                code='password_no_lower', 
            ) 
            
        if not any(char.isdigit() for char in password):
            raise ValidationError(
                'La contraseña debe contener al menos un número.', 
                code='password_no_number', 
            )
            
        if not any(char in self.special_characters for char in password): 
            raise ValidationError(
                'La contraseña debe contener al menos un carácter especial: ' + self.special_characters,
                code='password_no_special', 
            )
            
        if len(password) < self.minimum_length: 
            raise ValidationError(
                f'La contraseña debe tener al menos {self.minimum_length} caracteres.', 
                code='password_too_short', 
            )

    def get_help_text(self):
        return """
        Tu contraseña debe cumplir los siguientes requisitos:
        • Al menos 10 caracteres de longitud
        • Al menos una letra mayúscula
        • Al menos una letra minúscula
        • Al menos un número
        • Al menos un carácter especial (!@#$%^&*(),.?":{}|<>)
        """