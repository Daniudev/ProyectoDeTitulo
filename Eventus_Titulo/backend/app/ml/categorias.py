"""
La traducción entre las categorías del modelo y las de la aplicación.

El dataset se sembró con las seis categorías del prototipo y la aplicación tiene
ocho. `CATEGORIA_DEL_PROTOTIPO` traduce en un sentido —del prototipo al nombre
real— y acá está el otro, que es el que hace falta en caliente: alguien pide una
recomendación para «Gastronomía» (id 4 de la base) y el modelo espera saber que
eso es la categoría 4 del prototipo.

------------------------------------------------------------------------------
Tres categorías se quedan sin traducción, y está bien
------------------------------------------------------------------------------
Educación, Negocios y Familiar **no existen en el histórico**. No es un descuido:
la base real tiene 1, 1 y 0 eventos en ellas, así que el dataset se parece a la
realidad. Y es uno de los casos que el plan pide tener — combinaciones con cero
observaciones.

Lo que importa es qué hace el recomendador cuando le preguntan por una de ellas:
**decir que no sabe**. Un número inventado para una categoría sin historia es
peor que una pantalla vacía, porque la pantalla vacía es verdad.
"""
from app.ml.datos.catalogo import CATEGORIA_DEL_PROTOTIPO

#: Del nombre real a la categoría del prototipo con la que se entrenó.
#:
#: «Arte y Cultura» recibe dos del prototipo —Cultura (3) y Teatro (6)— porque el
#: teatro son artes escénicas y separarlos sería mentir sobre el dominio. Se
#: queda con la 3, que es la que tiene el grueso de los eventos; los dos recintos
#: de teatro siguen aportando su historia por celda, que es como el recomendador
#: mira el mundo.
PROTOTIPO_DEL_NOMBRE = {
    "Música": 1,
    "Deportes": 2,
    "Arte y Cultura": 3,
    "Gastronomía": 4,
    "Tecnología": 5,
}

#: Las que no tienen historia. Se nombran para poder decirlo en pantalla.
SIN_HISTORIA = ("Educación", "Negocios", "Familiar")


def prototipo_de(nombre: str | None) -> int | None:
    """La categoría del modelo, o `None` si esa categoría no tiene historia."""
    if not nombre:
        return None
    return PROTOTIPO_DEL_NOMBRE.get(nombre.strip())


def nombre_real_de(categoria_del_prototipo: int) -> str:
    """El nombre que la aplicación le da a una categoría del prototipo."""
    return CATEGORIA_DEL_PROTOTIPO[categoria_del_prototipo]
