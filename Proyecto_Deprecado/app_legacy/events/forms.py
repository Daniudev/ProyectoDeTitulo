from django import forms
from .models import Event

# FORMULARIO DE EVENTO PARA CREAR UN EVENTO
class EventForm(forms.ModelForm):
    latitude = forms.FloatField(widget=forms.HiddenInput())
    longitude = forms.FloatField(widget=forms.HiddenInput())
    
    class Meta:
        model = Event
        fields = ['name', 'description', 'category', 'date', 'location', 
                 'latitude', 'longitude', 'image', 'max_attendees']
        widgets = {
            'date': forms.DateTimeInput(attrs={
                'type': 'datetime-local',
                'class': 'form-control'
            }), 
            'description': forms.Textarea(attrs={
                'rows': 4,
                'class': 'form-control'
            }),
            'name': forms.TextInput(attrs={'class': 'form-control'}),
            'location': forms.TextInput(attrs={'class': 'form-control'}),
            'category': forms.Select(attrs={'class': 'form-control'}),
            'max_attendees': forms.NumberInput(attrs={
                'class': 'form-control',
                'min': '1',
                'placeholder': 'Dejar en blanco para capacidad ilimitada'
            }),
            'image': forms.FileInput(attrs={'class': 'form-control'})
        }