from django.shortcuts import render, redirect
from django.contrib.auth.decorators import login_required
from django.contrib import messages
from django.core.mail import send_mail
from django.conf import settings
from .forms import SupportTicketForm

@login_required
def create_ticket(request):
    if request.method == 'POST':
        form = SupportTicketForm(request.POST, request.FILES)
        if form.is_valid():
            ticket = form.save(commit=False)
            ticket.user = request.user
            ticket.save()

            # Enviar email al soporte
            subject = f'Nuevo ticket de soporte: {ticket.subject}'
            message = f'''
            Tipo: {ticket.get_ticket_type_display()}
            Prioridad: {ticket.get_priority_display()}
            Usuario: {ticket.user.username} ({ticket.user.email})
            Descripción: {ticket.description}
            '''
            
            try:
                send_mail(
                    subject,
                    message,
                    settings.DEFAULT_FROM_EMAIL,
                    ['soporte@eventus.com'],
                    fail_silently=False,
                )
                messages.success(request, 'Tu ticket ha sido enviado correctamente. Te contactaremos pronto.')
            except Exception as e:
                messages.warning(request, 'Tu ticket se ha registrado pero hubo un problema al enviar la notificación.')
            
            return redirect('home')
    else:
        form = SupportTicketForm()
    
    return render(request, 'support/create_ticket.html', {'form': form})