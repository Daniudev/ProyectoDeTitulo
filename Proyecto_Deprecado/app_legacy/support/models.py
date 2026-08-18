from django.db import models
from django.conf import settings

class SupportTicket(models.Model):
    PRIORITY_CHOICES = [
        ('low', 'Baja'),
        ('medium', 'Media'),
        ('high', 'Alta')
    ]

    TYPE_CHOICES = [
        ('bug', 'Error en la aplicación'),
        ('feature', 'Sugerencia de mejora'),
        ('question', 'Consulta general'),
        ('other', 'Otro')
    ]

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    ticket_type = models.CharField('Tipo', max_length=20, choices=TYPE_CHOICES)
    priority = models.CharField('Prioridad', max_length=10, choices=PRIORITY_CHOICES)
    subject = models.CharField('Asunto', max_length=200)
    description = models.TextField('Descripción')
    screenshot = models.ImageField('Captura de pantalla', upload_to='support/', null=True, blank=True)
    created_at = models.DateTimeField('Fecha de creación', auto_now_add=True)
    resolved = models.BooleanField('Resuelto', default=False)

    class Meta:
        verbose_name = 'Ticket de soporte'
        verbose_name_plural = 'Tickets de soporte'
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.get_ticket_type_display()} - {self.subject}"