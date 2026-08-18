// Funcionalidades para crear un evento
document.addEventListener('DOMContentLoaded', function() {
    // ELEMENTOS DEL DOM
    const locationInput = document.getElementById('id_location');
    const latitudeInput = document.getElementById('id_latitude');
    const longitudeInput = document.getElementById('id_longitude');
    const searchButton = document.getElementById('searchLocation');
    const suggestionsDiv = document.getElementById('locationSuggestions');
    
    // INICIALIZACIÓN DEL MAPA (Santiago, Chile)
    const map = L.map('map').setView([-33.4489, -70.6693], 13);
    
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors'
    }).addTo(map);

    let marker = null;

    // FUNCION PARA AÑADIR O ACTUALIZAR MARCADOR
    function updateMarker(lat, lng) {
        if (marker) {
            map.removeLayer(marker);
        }
        marker = L.marker([lat, lng]).addTo(map);
        map.setView([lat, lng], 15);
        
        // ACTUALIZAR VALORES DE LATITUD Y LONGITUD (OCULTOS)
        latitudeInput.value = lat;
        longitudeInput.value = lng;
    }

    // FUNCION PARA BUSCAR UBICACIÓN
    async function searchLocation(query) {
        try {
            const response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=5&countrycodes=cl`);
            const data = await response.json();
            
            // LIMPIAR SUGERENCIAS Y MOSTRAR NUEVAS
            suggestionsDiv.innerHTML = '';
            if (data.length > 0) {
                data.forEach(place => {
                    const div = document.createElement('div');
                    div.className = 'location-suggestion-item';
                    div.textContent = place.display_name;
                    div.addEventListener('click', () => {
                        locationInput.value = place.display_name;
                        updateMarker(place.lat, place.lon);
                        suggestionsDiv.style.display = 'none';
                    });
                    suggestionsDiv.appendChild(div);
                });
                suggestionsDiv.style.display = 'block';
            }
        } catch (error) {
            console.error('Error buscando ubicación:', error);
        }
    }

    // EVENTOS DE BUSQUEDA DE UBICACIÓN
    searchButton.addEventListener('click', () => {
        if (locationInput.value) {
            searchLocation(locationInput.value);
        }
    });

    locationInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            searchLocation(locationInput.value);
        }
    });

    // CERRAR SUGERENCIAS AL HACER CLICK FUERA DE ELLAS
    document.addEventListener('click', (e) => {
        if (!suggestionsDiv.contains(e.target) && e.target !== locationInput) {
            suggestionsDiv.style.display = 'none';
        }
    });

    // AJUSTES DEL MAPA MANUALMENTE
    map.on('click', function(e) {
        updateMarker(e.latlng.lat, e.latlng.lng);
        
        // OBTENCION DE NOMBRE DE LA UBICACION (GEOCODIFICACION INVERSA)
        fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${e.latlng.lat}&lon=${e.latlng.lng}`)
            .then(response => response.json())
            .then(data => {
                if (data.display_name) {
                    locationInput.value = data.display_name;
                }
            })
            .catch(error => console.error('Error en geocodificación inversa:', error));
    });
});