"""
El recomendador de zonas: la rejilla, el dataset y el modelo.

Lo que vive aquí es lo que contesta «¿dónde conviene hacer este evento?», y es
un bloque aparte del resto del backend a propósito: se entrena y se mide fuera
de la aplicación, y la aplicación solo carga el resultado.

No confundir con la minería de texto (`aspectos.js` sobre reseñas y
`preguntas.js` sobre comentarios). Aquella son reglas sobre lo que la gente
escribe y corre en el cliente; esto es un modelo entrenado sobre conteos.
"""
