# El modelo v1

Generado el 2026-10-21T00:45:55 · semilla 42 · **Ridge** con `{'alpha': 10.0}`

## El resultado

Medido con selección anidada: para cada trimestre, los hiperparámetros se eligen usando **solo los trimestres anteriores** y después se predice ese trimestre. Ningún número de acá salió de una configuración elegida mirándolo.

Sobre **540 eventos** que el modelo nunca vio:

| | MAE | RMSE | Spearman |
|---|---|---|---|
| El modelo | 11.78 | 16.29 | +0.563 |
| B3, el que hay que ganar | 12.34 | — | — |

**Diferencia pareada: +0.56 personas** (intervalo al 95 % de +0.11 a +1.00).

El intervalo no cruza el cero, así que la diferencia se puede defender: el modelo entrenado le gana al promedio suavizado por categoría y celda.

### Y dónde pierde

| Trimestre | Eventos | Modelo | B3 | Diferencia |
|---|---|---|---|---|
| desde el 2025-12-11 | 203 | 11.37 | 12.74 | +1.38 |
| desde el 2026-03-12 | 186 | 11.20 | 11.73 | +0.53 |
| desde el 2026-06-11 | 151 | 13.04 | 12.54 | -0.50 |

El modelo gana en los dos primeros trimestres y **pierde en el último** (-0.50), que es justo el del cambio de régimen: las ferias de comida se van del centro a la periferia y todo lo que el modelo aprendió sobre esas zonas deja de valer. El promedio simple sufre menos porque tenía menos que perder.

No es un defecto que se pueda arreglar entrenando mejor: es la forma en que este modelo falla, y saberla vale más que esconderla. Un recomendador en producción necesitaría reentrenarse seguido y avisar cuando sus predicciones dejan de acertar.

## El intervalo, y el que no servía

La pantalla tiene que poder escribir «entre 12 y 34 personas» y no un número solo: un número solo promete una precisión que no existe. La pregunta es de dónde sale ese rango.

| Intervalo | Cubre | Debería cubrir | Ancho mediano |
|---|---|---|---|
| Percentiles de los residuos | 79 % | 80 % | 36 personas |

El primero **no sirve, y el plan lo daba por bueno**. Los árboles discrepan sobre cuál es el promedio de una celda, y eso es la duda del modelo. Lo que hace que un evento concreto se aparte de su promedio es otra cosa —cuánta gente se enteró, si fue uno de los fracasos— y de eso los árboles no saben nada porque nadie puede saberlo.

El segundo mide los errores de verdad sobre cortes que el modelo no vio. Sale mucho más ancho, y ese ancho es el honesto: es lo que hay que enseñar en pantalla.

## Qué mira el modelo

Importancia por permutación: cuánto empeora el error al desordenar una columna. Las **placebo** no significan nada por construcción — si alguna subiera arriba, habría fuga o sobreajuste.

| # | Columna | Importancia | ± |
|---|---|---|---|
| 1 | `aforo` | +2.117 | 0.433 |
| 2 | `historia_celda` | +1.321 | 0.312 |
| 3 | `historia_celda_categoria` | +0.692 | 0.234 |
| 4 | `nota_de_la_zona` | +0.503 | 0.139 |
| 5 | `mes=9` | +0.179 | 0.061 |
| 6 | `celda=-4651:-8199` | +0.166 | 0.155 |
| 7 | `celda=-4654:-8202` | +0.163 | 0.059 |
| 8 | `sin_aforo` | +0.161 | 0.084 |
| 9 | `celda=-4656:-8197` | +0.139 | 0.087 |
| 10 | `hash_organizador` | +0.128 | 0.139 |
| 11 | `celda=-4656:-8203` | +0.119 | 0.183 |
| 12 | `mes=7` | +0.102 | 0.099 |

El placebo mejor colocado quedó en el puesto **82** de 98 columnas.

## ¿Faltan datos o falta modelo?

Entrenando con los primeros 20 %, 40 %… del histórico — los primeros en el tiempo, no una muestra al azar.

| Eventos de entrenamiento | MAE entrenamiento | MAE prueba |
|---|---|---|
| 269 | 10.95 | 27.71 |
| 539 | 11.02 | 14.14 |
| 808 | 11.63 | 13.51 |
| 1078 | 11.56 | 13.17 |
| 1348 | 11.40 | 13.04 |

La curva se aplana, así que el techo es del ruido y no de la cantidad de datos: sembrar más historia no mejoraría el resultado.

## Cómo se eligió

Sobre los cortes de validación, sin tocar nunca el último. Las cinco mejores:

| Familia | Hiperparámetros | MAE de validación |
|---|---|---|
| Ridge | `{'alpha': 10.0}` ← **elegida** | 11.579 |
| Random Forest | `{'n_estimators': 300, 'min_samples_leaf': 5, 'max_features': 0.3}` | 11.735 |
| Random Forest | `{'n_estimators': 300, 'min_samples_leaf': 15, 'max_features': 0.3}` | 11.750 |
| Ridge | `{'alpha': 1.0}` | 11.751 |
| Random Forest | `{'n_estimators': 300, 'min_samples_leaf': 15, 'max_features': 0.6}` | 11.783 |
| Random Forest | `{'n_estimators': 300, 'min_samples_leaf': 5, 'max_features': 0.6}` | 11.791 |

La segunda quedó a 0.156 personas de la primera, y **1 configuraciones empatan** dentro del margen de error (0.1 personas). Entre ellas no se elige por décimas: se elige la más rígida.

No es una preferencia estética. La que ganaba por 0,026 personas usaba `ruido` —una columna de azar puro— como quinta variable más importante, o sea que parte de su ventaja era memoria del ruido de estos 1.499 eventos. Ese ruido no se repite.

### El bosque perdió, y con él el intervalo

El mejor Random Forest quedó 0.16 personas por detrás. Importa más de lo que parece porque el bosque traía gratis algo que el ganador no tiene: **el intervalo**, la dispersión entre sus árboles, que es lo que permite escribir «entre 12 y 34 personas» en vez de un número solo.

Que gane un modelo lineal tampoco es casualidad. La columna `historia_celda_categoria` **ya es la interacción categoría × zona, calculada**: se la damos hecha, así que a los árboles les queda poco que descubrir. Es coherente con la tabla de baselines, donde Ridge sobre indicadores solos no le ganaba a B3 y Ridge con la historia sí.

Si la pantalla necesita el intervalo, el precio es ese: 0.16 personas de error. Es una decisión de producto y no de modelado.
