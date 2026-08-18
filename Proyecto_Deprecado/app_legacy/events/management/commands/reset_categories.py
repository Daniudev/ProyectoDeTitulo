from django.core.management.base import BaseCommand
from django.db import transaction
from events.models import Category

class Command(BaseCommand):
    help = 'Reinicia las categorías a sus valores predeterminados'

    def handle(self, *args, **kwargs):
        with transaction.atomic():
            # Eliminar todas las categorías existentes
            Category.objects.all().delete()
            
            # Crear las categorías base
            categories = [
                {"name": "Conciertos", "icon": "music-note-beamed"},
                {"name": "Deportes", "icon": "trophy"},
                {"name": "Cultural", "icon": "palette"},
                {"name": "Educación", "icon": "book"},
                {"name": "Familiar", "icon": "people"},
                {"name": "Tecnología", "icon": "laptop"},
                {"name": "Fiestas", "icon": "confetti"},
                {"name": "Gastronomía", "icon": "utensils"},
                {"name": "Bienestar", "icon": "spa"},
                {"name": "Negocios", "icon": "briefcase"},
                {"name": "Social", "icon": "users"},
                {"name": "Otros", "icon": "question"}
            ]
            
            for cat in categories:
                Category.objects.create(**cat)
            
            self.stdout.write(self.style.SUCCESS('Categorías reiniciadas exitosamente'))