"""
El dataset sintético: el mundo latente, el generador y lo que sale de él.

Aquí vive la parte del proyecto que hay que poder defender mejor que ninguna:
si se generan datos con reglas y se entrena un modelo para redescubrir esas
reglas, el ejercicio es circular y no demuestra nada. Lo que lo hace válido es
la separación estricta entre **lo latente** —lo que el generador usa para
decidir qué pasa— y **lo observable** —lo que el modelo recibe como columnas.

`mundo.py` es lo latente. Nada de lo que hay ahí puede acabar siendo una
característica del modelo, y por eso está en su propio archivo con su propio
nombre, en vez de mezclado con las columnas.
"""
