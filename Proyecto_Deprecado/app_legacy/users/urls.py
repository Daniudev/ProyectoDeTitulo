from django.urls import path 
from . import views 
 
app_name = 'users' 

urlpatterns = [ 
    path('registro/', views.SignUpView.as_view(), name='signup'), 
    path('perfil/', views.profile_view, name='profile'), 
    path('convertir-organizador', views.become_organizer, name='become_organizer'), 
]