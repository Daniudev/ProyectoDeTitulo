from django.urls import path
from . import views

app_name = 'events'

urlpatterns = [ 
    path('crear/', views.create_event, name='create'),
    path('<int:event_id>/', views.event_detail, name='detail'),
    path('api/lista/', views.get_events, name='get_events'),
    path('editar/<int:event_id>/', views.edit_event, name='edit'),
    path('eliminar/<int:event_id>/', views.delete_event, name='delete'),
    path('api/events/<int:event_id>/like/', views.toggle_like, name='toggle_like'),
    path('api/events/<int:event_id>/save/', views.toggle_save, name='toggle_save'),
    path('api/events/<int:event_id>/comment/', views.add_comment, name='add_comment'),
    path('api/saved-events/', views.get_saved_events, name='get_saved_events'),
    path('api/events/<int:event_id>/comments/', views.get_event_comments, name='get_event_comments'),
    path('api/events/<int:event_id>/comment/<int:comment_id>/delete/', views.delete_comment, name='delete_comment'),
    path('api/search/', views.search_events, name='search_events'),
]