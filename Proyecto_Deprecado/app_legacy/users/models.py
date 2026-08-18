from django.contrib.auth.models import AbstractUser
from django.db import models 
from django.core.validators import RegexValidator 

# MODELO CUSTOM USER PARA AGREGAR CAMPOS AL USUARIO
class CustomUser(AbstractUser): 
    first_name = models.CharField('Nombre', max_length=50) 
    last_name = models.CharField('Apellido', max_length=50) 
    email = models.EmailField('Correo electrónico', unique=True) 
    phone = models.CharField( 
        'Teléfono', 
        max_length=15, 
        blank=True, 
        null=True, 
        validators=[RegexValidator(r'^\+?1?\d{9,15}$')] 
    )
    is_organizer = models.BooleanField('Es organizador', default=False) 
    phone = models.CharField('Teléfono', max_length=15, blank=True, null=True) 
    email_verified = models.BooleanField('Email verificado', default=False) 
    rut = models.CharField(
        'RUT', 
        max_length=12, 
        blank=True,  
        null=True, 
        validators=[RegexValidator(r'^\d{1,2}\.\d{3}\.\d{3}[-][0-9kK]{1}$')]  
    ) 
    organization_name = models.CharField('Nombre de la Organización', max_length=100, blank=True, null=True) 
    organization_type = models.CharField('Tipo de Organización', max_length=50, blank=True, null=True)  
    organization_description = models.TextField('Descripción de la Organización', blank=True, null=True) 
    organization_website = models.URLField('Sitio Web', blank=True, null=True) 
    terms_accepted = models.BooleanField('Términos aceptados', default=False)   
    documents_verified = models.BooleanField('Documentos verificados', default=False) 
    

    class Meta: 
        verbose_name = 'Usuario' 
        verbose_name_plural = 'Usuarios' 

    def __str__(self): 
        return f"{self.get_full_name()} ({self.username})"  