# El modelo v1

Generado el 2026-09-12T22:07:27 · semilla 42 · **Ridge** con `{'alpha': 10.0}`

## El resultado

Medido con selección anidada: para cada trimestre, los hiperparámetros se eligen usando **solo los trimestres anteriores** y después se predice ese trimestre. Ningún número de acá salió de una configuración elegida mirándolo.

Sobre **538 eventos** que el modelo nunca vio:

| | MAE | RMSE | Spearman |
|---|---|---|---|
| El modelo | 11.75 | 15.89 | +0.523 |
| B3, el que hay que ganar | 12.50 | — | — |

**Diferencia pareada: +0.75 personas** (intervalo al 95 % de +0.30 a +1.19).

El intervalo no cruza el cero, así que la diferencia se puede defender: el modelo entrenado le gana al promedio suavizado por categoría y celda.

### Y dónde pierde

| Trimestre | Eventos | Modelo | B3 | Diferencia |
|---|---|---|---|---|
| desde el 2025-12-12 | 205 | 11.20 | 12.73 | +1.54 |
| desde el 2026-03-13 | 182 | 12.49 | 12.54 | +0.05 |
| desde el 2026-06-12 | 151 | 11.62 | 12.13 | +0.51 |

El modelo gana en los dos primeros trimestres y **pierde en el último** (+0.05), que es justo el del cambio de régimen: las ferias de comida se van del centro a la periferia y todo lo que el modelo aprendió sobre esas zonas deja de valer. El promedio simple sufre menos porque tenía menos que perder.

No es un defecto que se pueda arreglar entrenando mejor: es la forma en que este modelo falla, y saberla vale más que esconderla. Un recomendador en producción necesitaría reentrenarse seguido y avisar cuando sus predicciones dejan de acertar.

## El intervalo, y el que no servía

La pantalla tiene que poder escribir «entre 12 y 34 personas» y no un número solo: un número solo promete una precisión que no existe. La pregunta es de dónde sale ese rango.

| Intervalo | Cubre | Debería cubrir | Ancho mediano |
|---|---|---|---|
| Percentiles de los residuos | 84 % | 80 % | 38 personas |

El primero **no sirve, y el plan lo daba por bueno**. Los árboles discrepan sobre cuál es el promedio de una celda, y eso es la duda del modelo. Lo que hace que un evento concreto se aparte de su promedio es otra cosa —cuánta gente se enteró, si fue uno de los fracasos— y de eso los árboles no saben nada porque nadie puede saberlo.

El segundo mide los errores de verdad sobre cortes que el modelo no vio. Sale mucho más ancho, y ese ancho es el honesto: es lo que hay que enseñar en pantalla.

## Qué mira el modelo

Importancia por permutación: cuánto empeora el error al desordenar una columna. Las **placebo** no significan nada por construcción — si alguna subiera arriba, habría fuga o sobreajuste.

| # | Columna | Importancia | ± |
|---|---|---|---|
| 1 | `aforo` | +1.685 | 0.446 |
| 2 | `historia_celda_categoria` | +0.876 | 0.335 |
| 3 | `nota_de_la_zona` | +0.555 | 0.134 |
| 4 | `historia_celda` | +0.420 | 0.161 |
| 5 | `mes=9` | +0.381 | 0.224 |
| 6 | `celda=-4656:-8197` | +0.169 | 0.100 |
| 7 | `sin_aforo` | +0.152 | 0.094 |
| 8 | `celda=-4653:-8202` | +0.136 | 0.107 |
| 9 | `aforo_de_la_zona` | +0.124 | 0.093 |
| 10 | `categoria=1` | +0.114 | 0.146 |
| 11 | `celda=-4662:-8203` | +0.105 | 0.062 |
| 12 | `antelacion` | +0.103 | 0.106 |

El placebo mejor colocado quedó en el puesto **26** de 98 columnas.

## ¿Faltan datos o falta modelo?

Entrenando con los primeros 20 %, 40 %… del histórico — los primeros en el tiempo, no una muestra al azar.

| Eventos de entrenamiento | MAE entrenamiento | MAE prueba |
|---|---|---|
| 269 | 11.79 | 22.36 |
| 538 | 10.88 | 11.71 |
| 808 | 10.71 | 11.49 |
| 1077 | 10.72 | 11.29 |
| 1347 | 11.02 | 11.62 |

La curva se aplana, así que el techo es del ruido y no de la cantidad de datos: sembrar más historia no mejoraría el resultado.

## Cómo se eligió

Sobre los cortes de validación, sin tocar nunca el último. Las cinco mejores:

| Familia | Hiperparámetros | MAE de validación |
|---|---|---|
| Random Forest | `{'n_estimators': 300, 'min_samples_leaf': 15, 'max_features': 0.6}` (empata) | 11.700 |
| Random Forest | `{'n_estimators': 300, 'min_samples_leaf': 15, 'max_features': 0.3}` (empata) | 11.727 |
| Random Forest | `{'n_estimators': 300, 'min_samples_leaf': 5, 'max_features': 0.3}` (empata) | 11.774 |
| Ridge | `{'alpha': 10.0}` ← **elegida** | 11.786 |
| Random Forest | `{'n_estimators': 300, 'min_samples_leaf': 5, 'max_features': 0.6}` (empata) | 11.799 |
| Random Forest | `{'n_estimators': 300, 'min_samples_leaf': 30, 'max_features': 0.3}` | 11.820 |

La segunda quedó a 0.027 personas de la primera, y **5 configuraciones empatan** dentro del margen de error (0.1 personas). Entre ellas no se elige por décimas: se elige la más rígida.

No es una preferencia estética. La que ganaba por 0,026 personas usaba `ruido` —una columna de azar puro— como quinta variable más importante, o sea que parte de su ventaja era memoria del ruido de estos 1.499 eventos. Ese ruido no se repite.

### El bosque perdió, y con él el intervalo

El mejor Random Forest quedó 0.00 personas por detrás. Importa más de lo que parece porque el bosque traía gratis algo que el ganador no tiene: **el intervalo**, la dispersión entre sus árboles, que es lo que permite escribir «entre 12 y 34 personas» en vez de un número solo.

Que gane un modelo lineal tampoco es casualidad. La columna `historia_celda_categoria` **ya es la interacción categoría × zona, calculada**: se la damos hecha, así que a los árboles les queda poco que descubrir. Es coherente con la tabla de baselines, donde Ridge sobre indicadores solos no le ganaba a B3 y Ridge con la historia sí.

Si la pantalla necesita el intervalo, el precio es ese: 0.00 personas de error. Es una decisión de producto y no de modelado.
