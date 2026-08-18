from django.contrib import admin 
from django.contrib.auth.admin import UserAdmin
from .models import CustomUser

# CLASE USUARIO ADMIN PERSONALIZADO
class CustomUserAdmin(UserAdmin):
    list_display = ('username', 'email', 'is_organizer', 'is_staff')
    list_filter = ('is_organizer', 'is_staff', 'is_superuser') 
    fieldsets = UserAdmin.fieldsets + ( 
        ('Información adicional', {'fields': ('is_organizer', 'phone')}), 
    )
    add_fieldsets = UserAdmin.add_fieldsets + ( 
        ('Información adicional', { 
            'classes': ('wide',), 
            'fields': ('is_organizer', 'phone'), 
        }),
    )

admin.site.register(CustomUser, CustomUserAdmin) 