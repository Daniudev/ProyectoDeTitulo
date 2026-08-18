# ------------- IMPORTACIONES DE LIBRERÍAS Y MODELOS -------------
from django.shortcuts import render, redirect, get_object_or_404
from django.db import models
from django.contrib.auth.decorators import login_required
from django.contrib import messages
from django.core.exceptions import PermissionDenied
from django.http import JsonResponse
from django.views.generic import TemplateView
import json
from .forms import EventForm
from .models import Event, Comment, Category
# ------------------------------------------------------------------


# ----------- CLASE PRINCIPAL DE LA APLICACIÓN DE EVENTOS -----------

# FUNCION AUXILIAR PARA OBTENER EL CONTEXTO BASE CON CATEGORIAS
def get_base_context():
    return {
        'categories': Category.objects.all().order_by('name')
    }

# CLASE PARA LA VISTA DE INICIO DE LA APLICACIÓN
class HomeView(TemplateView):
    template_name = 'index.html'

    def get_context_data(self, **kwargs): 
        context = super().get_context_data(**kwargs) 
        context.update(get_base_context()) 
        return context
    
# ------------------------------------------------------------------


# ------------ FUNCIONES PARA UBICAR EVENTOS ------------

# FUNCION PARA BUSCAR EVENTOS POR NOMBRE, DESCRIPCIÓN O UBICACIÓN Y POR CATEGORÍA
def search_events(request):
    query = request.GET.get('query', '').strip()
    category_id = request.GET.get('category', '')
    
    events = Event.objects.all()
    
    # Aplicar filtro de categoría
    if category_id and category_id != 'all':
        events = events.filter(category_id=category_id)
    
    # Aplicar filtro de búsqueda por texto
    if query:
        events = events.filter(
            models.Q(name__icontains=query) |
            models.Q(description__icontains=query) |
            models.Q(location__icontains=query)
        )
    
    events_data = []
    for event in events:
        events_data.append({
            'id': event.id,
            'name': event.name,
            'description': event.description,
            'date': event.date.strftime("%Y-%m-%d %H:%M"),
            'location': event.location,
            'latitude': float(event.latitude),
            'longitude': float(event.longitude),
            'image_url': event.image.url if event.image else None,
            'category': {
                'id': event.category.id,
                'name': event.category.name,
                'icon': event.category.icon
            } if event.category else None,
            'is_liked': event.likes.filter(id=request.user.id).exists() if request.user.is_authenticated else False,
            'likes_count': event.likes.count(),
            'is_saved': event.saved_by.filter(id=request.user.id).exists() if request.user.is_authenticated else False
        })
    
    return JsonResponse({'events': events_data})

# FUNCION PARA VER LOS DETALLES DE UN EVENTO
def event_detail(request, event_id):
    event = Event.objects.get(pk=event_id)
    return render(request, 'events/event_detail.html', {'event': event})


# FUNCION PARA OBTENER LOS EVENTOS DE LA BASE DE DATOS
def get_events(request):
    events = Event.objects.all()
    events_data = []
    
    for event in events:
        events_data.append({
            'id': event.id,
            'name': event.name,
            'description': event.description,
            'date': event.date.strftime("%Y-%m-%d %H:%M"),
            'location': event.location,
            'latitude': float(event.latitude),
            'longitude': float(event.longitude),
            'image_url': event.image.url if event.image else None,
            'category': {
                'name': event.category.name,
                'icon': event.category.icon
            } if event.category else None,
            'max_attendees': event.max_attendees,
            'organizer': event.organizer.username,
            'is_liked': event.likes.filter(id=request.user.id).exists() if request.user.is_authenticated else False,
            'likes_count': event.likes.count(),
            'is_saved': event.saved_by.filter(id=request.user.id).exists() if request.user.is_authenticated else False
        })
    
    return JsonResponse({'events': events_data})


# ------------------------------------------------------


# ---------------- FUNCIONES DE EDICION DE EVENTOS ----------------

# FUNCION PARA EDITAR EVENTOS SOLO SI EL USUARIO ES EL ORGANIZADOR
@login_required 
def edit_event(request, event_id):
    event = get_object_or_404(Event, id=event_id)
    
    if event.organizer != request.user:
        raise PermissionDenied("No tienes permiso para editar este evento.")
        
    if request.method == 'POST':
        form = EventForm(request.POST, request.FILES, instance=event)
        if form.is_valid():
            form.save()
            messages.success(request, '¡Evento actualizado exitosamente!')
            return redirect('users:profile')
    else:
        form = EventForm(instance=event)
    
    return render(request, 'events/edit_event.html', {
        'form': form,
        'event': event
    })


# FUNCION PARA ELIMINAR EVENTOS SOLO SI EL USUARIO ES EL ORGANIZADOR
@login_required 
def delete_event(request, event_id):
    event = get_object_or_404(Event, id=event_id)
    
    if event.organizer != request.user:
        raise PermissionDenied("No tienes permiso para eliminar este evento.")
        
    if request.method == 'POST':
        event.delete()
        messages.success(request, 'Evento eliminado exitosamente.')
        return redirect('users:profile')
    
    return render(request, 'events/delete_event.html', {'event': event})


# FUNCION PARA CREAR EVENTOS SOLO SI EL USUARIO ES ORGANIZADOR
@login_required 
def create_event(request):
    if not request.user.is_organizer:
        raise PermissionDenied("Solo los organizadores pueden crear eventos.")
    
    if request.method == 'POST':
        form = EventForm(request.POST, request.FILES)
        if form.is_valid():
            event = form.save(commit=False)
            event.organizer = request.user
            event.save()
            messages.success(request, '¡Evento creado exitosamente!')
            return redirect('home')
    else:
        form = EventForm()
    
    context = {
        'form': form,
        **get_base_context()
    }
    return render(request, 'events/create_event.html', context)

# ---------------------------------------------------------------


# ---------------- FUNCIONES DE INTERACCIÓN CON EVENTOS ----------------

# FUNCION PARA DAR LIKE A UN EVENTO
@login_required
def toggle_like(request, event_id):
    event = get_object_or_404(Event, id=event_id)
    if event.likes.filter(id=request.user.id).exists():
        event.likes.remove(request.user)
        liked = False
    else:
        event.likes.add(request.user)
        liked = True
    return JsonResponse({
        'liked': liked,
        'likes_count': event.likes_count
    })


# FUNCION PARA GUARDAR UN EVENTO
@login_required
def toggle_save(request, event_id):
    event = get_object_or_404(Event, id=event_id)
    if event.saved_by.filter(id=request.user.id).exists():
        event.saved_by.remove(request.user)
        saved = False
    else:
        event.saved_by.add(request.user)
        saved = True
    return JsonResponse({'saved': saved})


# FUNCION PARA AÑADIR UN COMENTARIO A UN EVENTO
@login_required
def add_comment(request, event_id):
    if request.method == 'POST':
        event = get_object_or_404(Event, id=event_id)
        try:
            data = json.loads(request.body)
            content = data.get('content')
            
            if not content:
                return JsonResponse({
                    'success': False,
                    'error': 'El comentario no puede estar vacío'
                }, status=400) # 400 (BAD REQUEST)

            comment = Comment.objects.create(
                event=event,
                user=request.user,
                content=content
            )

            return JsonResponse({
                'success': True,
                'comment_id': comment.id,
                'user': comment.user.username,
                'content': comment.content,
                'created_at': comment.created_at.strftime('%d/%m/%Y %H:%M')
            })
        except json.JSONDecodeError:
            return JsonResponse({
                'success': False,
                'error': 'Formato de datos inválido'
            }, status=400) # 400 (BAD REQUEST)

    return JsonResponse({'success': False, 'error': 'Método no permitido'}, status=405) # 405 (METHOD NOT ALLOWED)


# FUNCION PARA OBTENER LOS EVENTOS GUARDADOS POR EL USUARIO
@login_required
def get_saved_events(request):
    events = request.user.saved_events.all()
    events_data = [{
        'id': event.id,
        'name': event.name,
        'date': event.date.strftime('%d/%m/%Y %H:%M'),
        'location': event.location,
        'image_url': event.image.url if event.image else None
    } for event in events]
    return JsonResponse({'events': events_data})


# FUNCION PARA OBTENER LOS COMENTARIOS DE UN EVENTO
def get_event_comments(request, event_id):
    event = get_object_or_404(Event, id=event_id)
    comments = event.comments.all().order_by('-created_at')
    comments_data = [{
        'id': comment.id,
        'content': comment.content,
        'user': comment.user.username,
        'user_id': comment.user.id,
        'created_at': comment.created_at.strftime('%d/%m/%Y %H:%M')
    } for comment in comments]
    return JsonResponse({'comments': comments_data})


# FUNCION PARA ELIMINAR UN COMENTARIO
@login_required
def delete_comment(request, event_id, comment_id):
    if request.method == 'POST':
        comment = get_object_or_404(Comment, id=comment_id, event_id=event_id)
        
        if comment.user != request.user:
            return JsonResponse({
                'success': False,
                'error': 'No tienes permiso para eliminar este comentario'
            }, status=403) # 403 (FORBIDDEN)
            
        comment.delete()
        return JsonResponse({'success': True})
        
    return JsonResponse({'success': False, 'error': 'Método no permitido'}, status=405) # 405 (METHOD NOT ALLOWED)

# ------------------------------------------------------------------

