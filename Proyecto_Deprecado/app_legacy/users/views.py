from django.shortcuts import render, redirect 
from django.contrib.auth import login, logout
from django.contrib.auth.decorators import login_required 
from django.contrib import messages 
from django.views.generic import CreateView 
from django.urls import reverse_lazy 
from .forms import CustomUserCreationForm, OrganizerRequestForm 
from django.contrib.auth.views import LoginView 


# CLASE DE VISTA PARA REGISTRO DE USUARIO
class SignUpView(CreateView): 
    template_name = 'users/signup.html' 
    form_class = CustomUserCreationForm 
    success_url = reverse_lazy('home') 

    def form_valid(self, form):
        response = super().form_valid(form) 
        login(self.request, self.object) 
        messages.success(self.request, '¡Bienvenido a Eventus!') 
        return response 


# FUNCION DE VISTA PARA PERFIL DE USUARIO
@login_required 
def profile_view(request): 
    return render(request, 'users/profile.html') 


# COMENTARIO DE LA VISTA become_organizer ANTERIOR
""" @login_required # Requiere que el usuario esté autenticado
def become_organizer(request): # Definimos la vista become_organizer
    if request.method == 'POST': # Si se ha enviado el formulario
        user = request.user # Obtenemos el usuario actual
        user.is_organizer = True # Marcamos al usuario como organizador
        user.save() # Guardamos los cambios
        messages.success(request, '¡Ahora eres un organizador de eventos!') # Mostramos un mensaje de éxito
        return redirect('users:profile') # Redirigimos al perfil del usuario
    return redirect('users:profile') # Redirigimos al perfil del usuario """


# FUNCIÓN DE VISTA PARA CERRAR SESIÓN
def logout_view(request): 
    logout(request) 
    messages.info(request, 'Has cerrado sesión correctamente.') 
    return redirect('home') 


# CLASE DE VISTA PARA INICIO DE SESIÓN
class CustomLoginView(LoginView): 
    def get_form(self, form_class=None): 
        form = super().get_form(form_class) 
        for field in form.fields.values(): 
            field.widget.attrs['class'] = 'form-control' 
        return form 


# FUNCIÓN DE VISTA PARA CONVERTIRSE EN ORGANIZADOR
@login_required 
def become_organizer(request): 
    if request.user.is_organizer: 
        messages.warning(request, 'Ya eres un organizador.') 
        return redirect('users:profile') 
        
    if request.method == 'POST': 
        form = OrganizerRequestForm(request.POST, instance=request.user) 
        if form.is_valid(): 
            user = form.save(commit=False) 
            user.is_organizer = True  
            user.save() 
            messages.success(request, '¡Felicitaciones! Ahora eres un organizador de eventos.') 
            return redirect('users:profile') 
    else: 
        form = OrganizerRequestForm(instance=request.user)
    
    return render(request, 'users/become_organizer.html', {'form': form})
