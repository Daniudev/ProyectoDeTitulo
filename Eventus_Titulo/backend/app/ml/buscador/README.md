# El buscador: quién escribió qué, y quién vio qué

El bloque B del plan es un clasificador de consultas: lee lo que alguien escribe en el
buscador y adivina la categoría del evento. Su validez depende de una sola cosa —que el
test lo haya escrito gente que no es el equipo, y que el entrenamiento lo haya escrito
alguien que no vio el test—, así que acá queda escrito cómo se hizo.

## Las piezas

| Pieza | Quién | Qué vio |
|---|---|---|
| `ETIQUETAS.md`, la guía de etiquetado | el equipo (Claude, revisado por Daniel) | el test, por eso **no lleva ejemplos de consultas**: una primera versión los traía, salidos de haber leído el test, y se reescribió antes de que nadie la usara |
| `datos/consultas_entrenamiento.csv`, 600 consultas | un agente aparte, en dos rondas de ~300 | **solo `ETIQUETAS.md`**. Tenía prohibido abrir `Documentacion/` y cualquier archivo de consultas externas, y lo confirmó en las dos rondas |
| `datos/palabras_clave.json`, el baseline tonto | el mismo agente, en diez minutos | solo `ETIQUETAS.md`; quedó fijo antes de la segunda ronda para que no mejorara viendo más datos |
| el test externo, 84 consultas | ocho personas por WhatsApp, sin ejemplos (el mensaje está en `Documentacion/consultas_buscador_mensaje.txt`) | nada del proyecto |
| las etiquetas del test | propuestas por Claude, **revisadas por Daniel** | — |
| `reglas.py`: fechas, comunas, precio | Claude, **después de leer el test** | el test |

## Lo que se puede afirmar, y lo que no

- **El número del clasificador sobre el test externo sí vale**: ni su entrenamiento ni sus
  hiperparámetros ni su umbral de confianza vieron el test. Se mide una sola vez.
- **El acierto de las reglas sobre el test no se reporta.** Se escribieron habiéndolo
  leído; medirlas ahí sería medir la memoria de quien las escribió. Están fijadas por
  `tests/test_buscador_reglas.py` con frases del equipo, que es lo honesto: comprueban que
  hacen lo que dicen, no cuánto aciertan.
- **El número optimista va al lado**: el acierto en validación cruzada sobre las propias
  600 consultas (63 %). La distancia con el del test externo es lo que cuesta que escriba
  otra gente.

## Decisiones que salieron de medir, no de opinar

- **600 consultas y no las ~250 del plan.** La curva de aprendizaje con 296 seguía
  subiendo fuerte (31 % → 43 % → 50 %); con 600 llega a 63 % y empieza a aplanarse.
- **Sin umbral de confianza.** Probarlo destapó que ante una palabra desconocida el
  clasificador igual elige categoría («pulgas este mes» → Música, 24 %). Se probó un umbral
  elegido por validación cruzada y **cualquiera empeora el F1** (0,63 → 0,59 con 0,3). Se
  deja en 0; el código lo admite si algún día se justifica.

## Cómo se corre

```bash
cd Eventus_Titulo/backend
PYTHONPATH=. ./venv_linux/bin/python -m app.ml.buscador.entrenar
```

Sin `datos/consultas_externas.csv` entrena, elige y guarda el modelo sin medir. Con él,
además lo mide contra la clase mayoritaria y las palabras clave, y escribe
`artefactos/informe_buscador.md`.
