from django.db import models
from django.conf import settings
from django.core.validators import MinValueValidator, MaxValueValidator


# CLASE CATEGORÍA PARA REPRESENTAR UNA CATEGORÍA EN LA APLICACIÓN 
class Category(models.Model):
    name = models.CharField('Nombre', max_length=100)
    description = models.TextField('Descripción', blank=True)
    icon = models.CharField('Ícono', max_length=50, help_text="Nombre del ícono de Bootstrap", default="calendar-event")

    class Meta:
        verbose_name = 'Categoría'
        verbose_name_plural = 'Categorías'
        ordering = ['name']

    def __str__(self):
        return self.name


# CLASE EVENTO PARA REPRESENTAR UN EVENTO EN LA APLICACIÓN
class Event(models.Model):
    name = models.CharField('Nombre', max_length=200)
    description = models.TextField('Descripción')
    date = models.DateTimeField('Fecha y hora')
    location = models.CharField('Ubicación', max_length=200)
    latitude = models.FloatField('Latitud')
    longitude = models.FloatField('Longitud')
    image = models.ImageField('Imagen', upload_to='events/', null=True, blank=True)
    category = models.ForeignKey(
        Category,
        on_delete=models.SET_NULL,
        null=True,
        verbose_name='Categoría'
    )
    max_attendees = models.PositiveIntegerField(
        'Capacidad máxima',
        null=True,
        blank=True,
        help_text='Dejar en blanco para capacidad ilimitada'
    )
    organizer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        verbose_name='Organizador'
    )
    created_at = models.DateTimeField('Fecha de creación', auto_now_add=True)

    class Meta:
        verbose_name = 'Evento'
        verbose_name_plural = 'Eventos'
        ordering = ['-date']

    def __str__(self):
        return self.name
    likes = models.ManyToManyField(
        settings.AUTH_USER_MODEL,
        related_name='liked_events',
        blank=True
    )
    saved_by = models.ManyToManyField(
        settings.AUTH_USER_MODEL,
        related_name='saved_events',
        blank=True
    )
    @property
    def likes_count(self):
        return self.likes.count()

    
# CLASE COMENTARIO PARA REPRESENTAR UN COMENTARIO EN LA APLICACIÓN
class Comment(models.Model):
    event = models.ForeignKey(
        Event,
        on_delete=models.CASCADE,
        related_name='comments'
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE
    )
    content = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['event', '-created_at']),
        ]
        
