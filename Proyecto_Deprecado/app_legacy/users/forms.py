from django import forms
from django.contrib.auth.forms import UserCreationForm
from django.core.validators import RegexValidator
from .models import CustomUser
from .utils import validate_rut

# CLASE DE FORMULARIO DE CREACIÓN DE USUARIO PERSONALIZADO
class CustomUserCreationForm(UserCreationForm):
    first_name = forms.CharField( 
        label='Nombre', 
        max_length=50, 
        required=True, 
        widget=forms.TextInput(attrs={'class': 'form-control'}) 
    )
    last_name = forms.CharField( 
        label='Apellido', 
        max_length=50, 
        required=True, 
        widget=forms.TextInput(attrs={'class': 'form-control'}) 
    )
    email = forms.EmailField( 
        required=True, 
        widget=forms.EmailInput(attrs={'class': 'form-control'}) 
    )
    email_confirmation = forms.EmailField( 
        label='Confirmar correo electrónico', 
        required=True, 
        widget=forms.EmailInput(attrs={'class': 'form-control'}) 
    )
    phone = forms.CharField( 
        label='Teléfono', 
        required=False, 
        max_length=15, 
        widget=forms.TextInput(attrs={'class': 'form-control'}) 
    )
    
    class Meta: 
        model = CustomUser 
        fields = ('username', 'first_name', 'last_name', 'email',  
                 'email_confirmation', 'phone', 'password1', 'password2') 

    def __init__(self, *args, **kwargs): 
        super().__init__(*args, **kwargs) 
        for field in self.fields.values(): 
            if not isinstance(field.widget, forms.CheckboxInput): 
                field.widget.attrs['class'] = 'form-control' 

    def clean(self): 
        cleaned_data = super().clean() 
        email = cleaned_data.get('email') 
        email_confirmation = cleaned_data.get('email_confirmation') 

        if email and email_confirmation and email != email_confirmation: 
            raise forms.ValidationError('Los correos electrónicos no coinciden.') 

        return cleaned_data 

# CLASE DE FORMULARIO DE ORGANIZADOR
class OrganizerRequestForm(forms.ModelForm): 
    rut = forms.CharField( 
        label='RUT', 
        max_length=12, 
        help_text='Formato: 12.345.678-9', 
        validators=[ 
            RegexValidator(
                r'^\d{1,2}\.\d{3}\.\d{3}[-][0-9kK]{1}$', 
                'Ingrese un RUT válido (ej: 12.345.678-9)' 
            ) 
        ],
        widget=forms.TextInput(attrs={'class': 'form-control'}) 
    )
    organization_name = forms.CharField( 
        label='Nombre de la Organización', 
        max_length=100, 
        required=True, 
        widget=forms.TextInput(attrs={'class': 'form-control'}) 
    )
    organization_type = forms.ChoiceField( 
        label='Tipo de Organización',
        choices=[ 
            ('empresa', 'Empresa'), 
            ('fundacion', 'Fundación'), 
            ('educativa', 'Institución Educativa'), 
            ('cultural', 'Organización Cultural'), 
            ('deportiva', 'Organización Deportiva'), 
            ('otro', 'Otro') 
        ],
        widget=forms.Select(attrs={'class': 'form-control'}) 
    )
    organization_description = forms.CharField( 
        label='Descripción de la Organización', 
        help_text='Describe brevemente el propósito y actividades de tu organización', 
        widget=forms.Textarea(attrs={'class': 'form-control', 'rows': 4}), 
        required=True
    )
    organization_website = forms.URLField( 
        label='Sitio Web', 
        required=False, 
        help_text='Opcional: URL del sitio web de tu organización', 
        widget=forms.URLInput(attrs={'class': 'form-control'}) 
    )
    terms_accepted = forms.BooleanField( 
        label='He leído y acepto los términos y condiciones para organizadores', 
        required=True, 
        widget=forms.CheckboxInput(attrs={'class': 'form-check-input'}) 
    )

    class Meta: 
        model = CustomUser 
        fields = ['rut', 'organization_name', 'organization_type',  
                 'organization_description', 'organization_website', 'terms_accepted'] 

    def clean_rut(self): 
        rut = self.cleaned_data.get('rut') 
        if not validate_rut(rut): 
            raise forms.ValidationError('El RUT ingresado no es válido.') 
        return rut 

    def clean(self): 
        cleaned_data = super().clean()
        if not cleaned_data.get('terms_accepted'): 
            raise forms.ValidationError( 
                'Debes aceptar los términos y condiciones para ser organizador.' 
            )
        return cleaned_data 