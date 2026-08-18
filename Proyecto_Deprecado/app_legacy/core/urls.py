from django.contrib import admin
from django.urls import path, include
from django.conf import settings
from django.conf.urls.static import static
from django.contrib.auth import views as auth_views
from django.views.generic import TemplateView
from users.views import CustomLoginView
from events.views import HomeView           


urlpatterns = [ 
    path('', HomeView.as_view(), name='home'),
    path('admin/', admin.site.urls),
    path('usuarios/', include('users.urls')),
    path('eventos/', include('events.urls')),
    path('login/', CustomLoginView.as_view(template_name='users/login.html'), name='login'),
    path('logout/', auth_views.LogoutView.as_view(next_page='home'), name='logout'),
    path('soporte/', include('support.urls')),
] + static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)