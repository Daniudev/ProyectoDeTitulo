from django import forms
from .models import SupportTicket

class SupportTicketForm(forms.ModelForm):
    class Meta:
        model = SupportTicket
        fields = ['ticket_type', 'priority', 'subject', 'description', 'screenshot']
        widgets = {
            'ticket_type': forms.Select(attrs={
                'class': 'form-control'
            }),
            'priority': forms.Select(attrs={
                'class': 'form-control'
            }),
            'subject': forms.TextInput(attrs={
                'class': 'form-control',
                'placeholder': 'Título breve del problema o sugerencia'
            }),
            'description': forms.Textarea(attrs={
                'class': 'form-control',
                'rows': 5,
                'placeholder': 'Describe el problema o sugerencia con el mayor detalle posible'
            }),
            'screenshot': forms.FileInput(attrs={
                'class': 'form-control'
            })
        }