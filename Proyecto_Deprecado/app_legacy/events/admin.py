from django.contrib import admin
from .models import Event, Category

# CLASE CATEGORYADMIN PARA ADMINISTRAR LAS CATEGORIAS
@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = ('name', 'description', 'icon')
    search_fields = ('name', 'description')

# CLASE EVENTADMIN PARA ADMINISTRAR LOS EVENTOS
@admin.register(Event)
class EventAdmin(admin.ModelAdmin):
    list_display = ('name', 'date', 'location', 'category', 'max_attendees', 'organizer')
    list_filter = ('category', 'date', 'organizer')
    search_fields = ('name', 'description', 'location')