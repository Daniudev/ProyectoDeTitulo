// Inicialización de Leaflet y manejo de eventos en el frontend
document.addEventListener('DOMContentLoaded', function() { 
    let currentEventId = null; 
    let markers = {}; 

    // Inicializar el mapa 
    const map = L.map('map').setView([-33.4489, -70.6693], 13); 
    
    // Capa de OpenStreetMap
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { 
        attribution: '© OpenStreetMap contributors' 
    }).addTo(map); 

    // Elementos DOM
    const menuToggle = document.getElementById('menuToggle'); 
    const sideMenu = document.getElementById('sideMenu'); 
    const eventCard = document.getElementById('eventCard'); 
    const closeEventCard = document.getElementById('closeEventCard'); 
    const searchInput = document.querySelector('.search-container input'); 
    const searchButton = document.querySelector('.search-container button'); 
    
    // Elementos DOM adicionales para búsqueda
    const categoryFilter = document.getElementById('categoryFilter'); 


    // Función para obtener el token CSRF
    function getCsrfToken() {
        return document.querySelector('[name=csrfmiddlewaretoken]').value; 
    }


    // Función para cargar eventos
    async function loadEvents(searchQuery = '', categoryId = '') { 
        try { 
            let url = '/eventos/api/lista/'; 
            const params = new URLSearchParams(); 
            
            if (searchQuery) params.append('query', searchQuery); 
            if (categoryId) params.append('category', categoryId); 
            
            if (params.toString()) { 
                url += '?' + params.toString(); 
            }

            const response = await fetch(url); 
            const data = await response.json(); 
            
            // Limpiar marcadores existentes
            Object.values(markers).forEach(marker => map.removeLayer(marker)); 
            markers = {}; 

            // Añadir nuevos marcadores
            if (data.events.length === 0) { 
                // Mostrar mensaje de no resultados
                const bounds = map.getBounds(); 
                const center = bounds.getCenter(); 
                const popup = L.popup() 
                    .setLatLng(center) 
                    .setContent('No se encontraron eventos') 
                    .openOn(map); 
                return; 
            }

            const bounds = L.latLngBounds(); 
            data.events.forEach(event => { 
                const marker = L.marker([event.latitude, event.longitude]) 
                    .addTo(map) 
                    .bindPopup(event.name); 

                marker.eventData = event; 
                marker.on('click', () => showEventDetails(event)); 
                markers[event.id] = marker; 
                bounds.extend([event.latitude, event.longitude]); 
            });

            // Ajustar el mapa para mostrar todos los resultados
            if (Object.keys(markers).length > 0) { 
                map.fitBounds(bounds, { padding: [50, 50] }); 
            }
        } catch (error) { 
            console.error('Error cargando eventos:', error); 
        }
    }


    // Función para cargar comentarios
    async function loadEventComments(eventId) { 
        try { 
            const response = await fetch(`/eventos/api/events/${eventId}/comments/`); 
            const data = await response.json(); 
            
            const commentsList = document.getElementById('commentsList'); 
            commentsList.innerHTML = ''; 
            
            if (data.comments && data.comments.length > 0) { 
                data.comments.forEach(comment => { 
                    const commentElement = document.createElement('div'); 
                    commentElement.className = 'comment mb-2'; 
                    // Verificar si el usuario actual es el autor del comentario
                    const isAuthor = comment.user_id === currentUserId; 
                    
                    commentElement.innerHTML = ` 
                        <div class="d-flex justify-content-between align-items-start">
                            <div>
                                <div class="d-flex justify-content-between">
                                    <strong>${comment.user}</strong>
                                    <small class="text-muted ms-2">${comment.created_at}</small> 
                                </div>
                                <p class="mb-0">${comment.content}</p>
                            </div>
                            ${isAuthor ? `
                                <button class="btn btn-link text-danger btn-sm delete-comment" 
                                        data-comment-id="${comment.id}">
                                    <i class="bi bi-trash"></i>
                                </button>
                            ` : ''}
                        </div>
                    `;
                    
                    commentsList.appendChild(commentElement); 
                    
                    // Añadir event listener para el botón de eliminar
                    if (isAuthor) { 
                        const deleteButton = commentElement.querySelector('.delete-comment'); 
                        deleteButton.addEventListener('click', () => deleteComment(eventId, comment.id)); 
                    }
                });
            } else { 
                commentsList.innerHTML = '<div class="text-center text-muted">No hay comentarios aún</div>'; 
            }
        } catch (error) { 
            console.error('Error al cargar comentarios:', error);  
        }
    }
    

    // Función para eliminar comentarios
    async function deleteComment(eventId, commentId) { 
        if (!confirm('¿Estás seguro de que quieres eliminar este comentario?')) { 
            return; 
        }
    
        try { 
            const response = await fetch(`/eventos/api/events/${eventId}/comment/${commentId}/delete/`, { 
                method: 'POST', 
                headers: { 
                    'X-CSRFToken': getCsrfToken(), 
                }
            });
    
            if (response.ok) { 
                // Recargar los comentarios
                loadEventComments(eventId); 
            } else { 
                const data = await response.json(); 
                alert(data.error || 'No se pudo eliminar el comentario'); 
            }
        } catch (error) { 
            console.error('Error al eliminar comentario:', error); 
            alert('Error al eliminar el comentario'); 
        }
    }


    // Función para mostrar detalles del evento
    function showEventDetails(event) { 
        currentEventId = event.id; 
        
        const title = document.getElementById('eventTitle'); 
        const dateEl = document.getElementById('eventDate').querySelector('span'); 
        const locationEl = document.getElementById('eventLocation').querySelector('span'); 
        const description = document.getElementById('eventDescription'); 
        
        // Información básica
        title.textContent = event.name; 
        dateEl.textContent = event.date; 
        locationEl.textContent = event.location; 
        description.textContent = event.description; 

        // Imagen
        const img = document.querySelector('.event-image img'); 
        const placeholder = document.querySelector('.event-image .placeholder-text'); 
        if (event.image_url) { 
            img.src = event.image_url; 
            img.classList.remove('d-none'); 
            placeholder.classList.add('d-none'); 
        } else { 
            img.classList.add('d-none'); 
            placeholder.classList.remove('d-none'); 
        }

        // Likes
        const likeButton = document.getElementById('likeButton'); 
        const likesCount = document.getElementById('likesCount'); 
        if (likeButton && likesCount) { 
            likeButton.querySelector('i').className = `bi bi-heart${event.is_liked ? '-fill' : ''}`; 
            likesCount.textContent = event.likes_count || 0; 
        }

        // Guardados
        const saveButton = document.getElementById('saveButton'); 
        if (saveButton) { 
            saveButton.querySelector('i').className = `bi bi-bookmark${event.is_saved ? '-fill' : ''}`; 
        }

        // Valoración
        const averageRating = document.getElementById('averageRating'); 
        if (averageRating) { 
            averageRating.textContent = event.average_rating?.toFixed(1) || '0.0'; 
        }

        // Cargar comentarios
        loadEventComments(currentEventId); 

        // Mostrar la card
        eventCard.classList.remove('d-none'); 
    }


    // Función para cargar eventos
    async function loadEvents() { 
        try { 
            const response = await fetch('/eventos/api/lista/'); 
            const data = await response.json(); 
            
            // Limpiar marcadores existentes
            Object.values(markers).forEach(marker => map.removeLayer(marker)); 
            markers = {}; 

            // Añadir nuevos marcadores
            data.events.forEach(event => { 
                const marker = L.marker([event.latitude, event.longitude]) 
                    .addTo(map) 
                    .bindPopup(event.name); 

                marker.eventData = event; 
                marker.on('click', () => showEventDetails(event)); 
                markers[event.id] = marker; 
            });
        } catch (error) { 
            console.error('Error cargando eventos:', error); 
        }
    }


    // Función para manejar likes
    async function handleLike() {
        if (!currentEventId) return;
        
        try {
            const response = await fetch(`/eventos/api/events/${currentEventId}/like/`, {
                method: 'POST',
                headers: {
                    'X-CSRFToken': getCsrfToken(),
                }
            });
            const data = await response.json();
            
            const likeButton = document.getElementById('likeButton');
            const likesCount = document.getElementById('likesCount');
            const icon = likeButton.querySelector('i');
            
            icon.className = `bi bi-heart${data.liked ? '-fill' : ''}`;
            likesCount.textContent = data.likes_count;

            if (data.liked) {
                icon.style.animation = 'none';
                icon.offsetHeight; 
                icon.style.animation = 'heartBeat 0.3s ease';
            }
        } catch (error) {
            console.error('Error al dar like:', error);
        }
    }


    // Función para actualizar contador de eventos guardados
    async function loadSavedEventsCount() { 
        try { 
            const response = await fetch('/eventos/api/saved-events/'); 
            const data = await response.json(); 
            const countElement = document.getElementById('savedEventsCount'); 
            if (countElement) { 
                countElement.textContent = data.events.length; 
            }
        } catch (error) { 
            console.error('Error al cargar contador:', error);  
        }
    }


    // Función para guardar eventos
    async function handleSave() { 
        if (!currentEventId) return; 
        
        try { 
            const response = await fetch(`/eventos/api/events/${currentEventId}/save/`, { 
                method: 'POST', 
                headers: { 
                    'X-CSRFToken': getCsrfToken(), 
                }
            });
            const data = await response.json(); 
            
            const saveButton = document.getElementById('saveButton'); 
            saveButton.querySelector('i').className = `bi bi-bookmark${data.saved ? '-fill' : ''}`; 
            
            // Actualizar contador
            await loadSavedEventsCount(); 
        } catch (error) { 
            console.error('Error al guardar evento:', error); 
        }
    }


    // Función para cargar eventos guardados
    async function loadSavedEvents() { 
        try { 
            const response = await fetch('/eventos/api/saved-events/'); 
            const data = await response.json(); 
            
            const modal = new bootstrap.Modal(document.getElementById('savedEventsModal')); 
            const savedEventsList = document.getElementById('savedEventsList'); 
            savedEventsList.innerHTML = ''; 
            
            if (data.events.length === 0) { 
                savedEventsList.innerHTML = '<div class="text-center p-3">No tienes eventos guardados</div>'; 
            } else { 
                data.events.forEach(event => { 
                    const eventElement = document.createElement('a'); 
                    eventElement.href = '#'; 
                    eventElement.className = 'list-group-item list-group-item-action'; 
                    eventElement.innerHTML = ` 
                        <div class="d-flex w-100 justify-content-between">
                            <h6 class="mb-1">${event.name}</h6>
                            <small>${event.date}</small>
                        </div>
                        <p class="mb-1">${event.location}</p>
                    `; 
                    eventElement.addEventListener('click', (e) => { 
                        e.preventDefault(); 
                        modal.hide(); 
                        map.setView([event.latitude, event.longitude], 15); 
                        showEventDetails(event); 
                    });
                    savedEventsList.appendChild(eventElement); 
                });
            }
            
            modal.show(); 
        } catch (error) { 
            console.error('Error al cargar eventos guardados:', error); 
        }
    }


    // Función para manejar comentarios
    async function handleComment(e) { 
        e.preventDefault(); 
        if (!currentEventId) return; 
    
        const commentForm = document.getElementById('commentForm'); 
        const commentInput = commentForm.querySelector('input'); 
        const content = commentInput.value.trim(); 
        
        if (!content) return; 
    
        try { 
            const response = await fetch(`/eventos/api/events/${currentEventId}/comment/`, { 
                method: 'POST', 
                headers: { 
                    'X-CSRFToken': getCsrfToken(), 
                    'Content-Type': 'application/json' 
                },
                body: JSON.stringify({ content }) 
            });
            
            if (!response.ok) { 
                throw new Error('Error al enviar el comentario'); 
            }
            
            const data = await response.json(); 
            
            if (data.success) { 
                // Añadir comentario a la lista
                const commentsList = document.getElementById('commentsList'); 
                const commentElement = document.createElement('div'); 
                commentElement.className = 'comment mb-2'; 
                commentElement.innerHTML = ` 
                    <div class="d-flex justify-content-between">
                        <strong>${data.user}</strong>
                        <small class="text-muted">${data.created_at}</small>
                    </div>
                    <p class="mb-0">${data.content}</p>
                `; 
                commentsList.insertBefore(commentElement, commentsList.firstChild); 
                commentInput.value = ''; 
            }
        } catch (error) { 
            console.error('Error al comentar:', error); 
            alert('No se pudo enviar el comentario. Por favor, intenta de nuevo.'); 
        }
    }


    // Event Listeners
    menuToggle?.addEventListener('click', (e) => { 
        e.stopPropagation(); 
        sideMenu.classList.toggle('d-none'); 
    });


    closeEventCard?.addEventListener('click', () => { 
        eventCard.classList.add('d-none'); 
    });

    document.getElementById('likeButton')?.addEventListener('click', handleLike); 
    document.getElementById('saveButton')?.addEventListener('click', handleSave); 
    document.getElementById('savedEventsButton')?.addEventListener('click', loadSavedEvents); 
    document.getElementById('commentForm')?.addEventListener('submit', handleComment); 


    // Cerrar menú y card al hacer clic en el mapa
    map.on('click', () => { 
        sideMenu.classList.add('d-none'); 
        eventCard.classList.add('d-none'); 
    });


    // Prevenir que los clics en el menú y la card se propaguen
    sideMenu?.addEventListener('click', e => e.stopPropagation()); 
    eventCard?.addEventListener('click', e => e.stopPropagation()); 


    // Búsqueda de eventos
    searchButton?.addEventListener('click', () => { 
        const searchTerm = searchInput.value.toLowerCase(); 
        Object.values(markers).forEach(marker => { 
            const eventData = marker.eventData; 
            if (eventData && ( 
                eventData.name.toLowerCase().includes(searchTerm) ||  
                eventData.description.toLowerCase().includes(searchTerm) || 
                eventData.location.toLowerCase().includes(searchTerm) 
            )) {
                map.setView(marker.getLatLng(), 15); 
                showEventDetails(eventData); 
            }
        });
    });

    searchInput?.addEventListener('keypress', e => { 
        if (e.key === 'Enter') searchButton.click();  
    });

    // Inicialización
    loadEvents(); 
    loadSavedEventsCount(); 

    // Función para realizar búsqueda
    async function performSearch() {
        const query = searchInput.value.trim();
        const category = categoryFilter.value;
        
        try {
            // Construir URL con parámetros de búsqueda
            const params = new URLSearchParams();
            if (query) params.append('query', query);
            if (category) params.append('category', category);
            
            // Realizar la búsqueda
            const response = await fetch(`/eventos/api/search/?${params.toString()}`);
            const data = await response.json();
            
            // Limpiar marcadores existentes
            Object.values(markers).forEach(marker => map.removeLayer(marker));
            markers = {};
            
            if (data.events.length === 0) {
                // Mostrar mensaje de no resultados
                const bounds = map.getBounds();
                const center = bounds.getCenter();
                const popup = L.popup()
                    .setLatLng(center)
                    .setContent(`
                        <div class="text-center">
                            <p class="mb-0">No se encontraron eventos</p>
                            <small class="text-muted">Intenta con otros criterios de búsqueda</small>
                        </div>
                    `)
                    .openOn(map);
                return;
            }

            // Añadir nuevos marcadores
            const bounds = L.latLngBounds();
            data.events.forEach(event => {
                const marker = L.marker([event.latitude, event.longitude])
                    .addTo(map)
                    .bindPopup(`
                        <strong>${event.name}</strong>
                        ${event.category ? `<br><small>${event.category.name}</small>` : ''}
                    `);

                marker.eventData = event; // Guardar datos del evento en el marcador
                marker.on('click', () => showEventDetails(event));
                markers[event.id] = marker;
                
                bounds.extend([event.latitude, event.longitude]);
            });

            // Ajustar el mapa para mostrar todos los resultados
            if (Object.keys(markers).length > 0) {
                map.fitBounds(bounds, { padding: [50, 50] });
            }
            
        } catch (error) {
            console.error('Error en la búsqueda:', error);
        }
    }

    // Event listeners
    searchButton.addEventListener('click', performSearch);
    searchInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            performSearch();
        }
    });
    categoryFilter.addEventListener('change', performSearch);

    // Realizar búsqueda inicial para mostrar todos los eventos
    performSearch();

});

