# Rejilla fija contra agrupamiento aprendido

1480 eventos, más 20 publicados después. Coordenadas proyectadas a metros antes de agrupar: KMeans sobre latitud y longitud crudas estira el mapa un 20 % en una dirección, porque en Santiago un grado de longitud son ~92,9 km y uno de latitud ~111,32.

## Los tres números

| | Zonas | Se quedan sin zona | Cambian de zona al publicar 20 eventos |
|---|---|---|---|
| Rejilla de 800 m | 55 | 0 % | **0 %** |
| KMeans | 55 | 0 % | **15 %** |
| DBSCAN | 15 | 3.1 % | — |

## Qué dice cada columna

**KMeans reclasifica el 15 % de los eventos que nadie tocó.** Se publicaron veinte eventos nuevos —una semana tranquila— y los centroides se recolocaron, así que eventos de hace un año cambiaron de zona. Para un organizador eso significa que la recomendación que vio ayer puede ser otra hoy sin que él haya hecho nada, y **una recomendación que cambia porque alguien publicó un evento no es una recomendación**. El índice de Rand ajustado entre las dos particiones es 0.798: 1,0 sería la misma partición.

**DBSCAN no falla por donde se esperaba.** El plan anticipaba que dejaría un 25-35 % de los eventos sin zona; se midió y son el 3.1 %. La predicción estaba equivocada y el problema real es otro, más grave y más fácil de enseñar.

De sus 15 grupos, **12 caben en menos de 300 metros**: no son zonas, son recintos con otro nombre. Y el más extenso abarca 0.8 × 0.3 km con el 8 % de los eventos dentro, porque el encadenado une el centro entero en una sola mancha.

O sea que DBSCAN entrega, a la vez, zonas demasiado chicas para ser zonas y una demasiado grande para significar algo. Y las dos cosas salen del mismo radio: no hay un valor que arregle las dos, porque la ciudad no tiene una sola densidad.

**La rejilla reclasifica cero, y no por suerte.** `celda_de(lat, lng)` es aritmética pura: divide y redondea. No depende de qué otros eventos existan, así que publicar uno nuevo no puede mover a ninguno. Lo mismo la vuelve auditable — se puede dibujar la celda exacta sobre la que se midió — y defendible en unidades físicas: 800 m son diez minutos caminando, y un `k` no es nada.

## Lo que esto no dice

Que KMeans y DBSCAN sean malos algoritmos. Son los correctos para descubrir estructura donde no se sabe qué buscar. Acá la estructura se conoce —una ciudad con distancias que importan en metros— y lo que hace falta es una partición **estable**, que es otro requisito. La comparación está para poder decir eso con números en vez de con una preferencia.
