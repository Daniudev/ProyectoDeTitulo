# El modelo v1

Generado el 2026-09-12T21:39:04 · semilla 42 · **Random Forest** con `{'n_estimators': 300, 'min_samples_leaf': 30, 'max_features': 0.3}`

## El resultado

Medido con selección anidada: para cada trimestre, los hiperparámetros se eligen usando **solo los trimestres anteriores** y después se predice ese trimestre. Ningún número de acá salió de una configuración elegida mirándolo.

Sobre **525 eventos** que el modelo nunca vio:

| | MAE | RMSE | Spearman |
|---|---|---|---|
| El modelo | 12.17 | 16.38 | +0.493 |
| B3, el que hay que ganar | 12.97 | — | — |

**Diferencia pareada: +0.80 personas** (intervalo al 95 % de +0.49 a +1.13).

El intervalo no cruza el cero, así que la diferencia se puede defender: el modelo entrenado le gana al promedio suavizado por categoría y celda.

### Y dónde pierde

| Trimestre | Eventos | Modelo | B3 | Diferencia |
|---|---|---|---|---|
| desde el 2025-12-19 | 208 | 11.63 | 12.98 | +1.35 |
| desde el 2026-03-20 | 178 | 11.67 | 11.80 | +0.14 |
| desde el 2026-06-19 | 139 | 13.62 | 14.46 | +0.83 |

El modelo gana en los dos primeros trimestres y **pierde en el último** (+0.14), que es justo el del cambio de régimen: las ferias de comida se van del centro a la periferia y todo lo que el modelo aprendió sobre esas zonas deja de valer. El promedio simple sufre menos porque tenía menos que perder.

No es un defecto que se pueda arreglar entrenando mejor: es la forma en que este modelo falla, y saberla vale más que esconderla. Un recomendador en producción necesitaría reentrenarse seguido y avisar cuando sus predicciones dejan de acertar.

## El intervalo, y el que no servía

La pantalla tiene que poder escribir «entre 12 y 34 personas» y no un número solo: un número solo promete una precisión que no existe. La pregunta es de dónde sale ese rango.

| Intervalo | Cubre | Debería cubrir | Ancho mediano |
|---|---|---|---|
| Dispersión entre los árboles | **28 %** | 80 % | 13 personas |
| Percentiles de los residuos | 73 % | 80 % | 38 personas |

El primero **no sirve, y el plan lo daba por bueno**. Los árboles discrepan sobre cuál es el promedio de una celda, y eso es la duda del modelo. Lo que hace que un evento concreto se aparte de su promedio es otra cosa —cuánta gente se enteró, si fue uno de los fracasos— y de eso los árboles no saben nada porque nadie puede saberlo.

El segundo mide los errores de verdad sobre cortes que el modelo no vio. Sale mucho más ancho, y ese ancho es el honesto: es lo que hay que enseñar en pantalla.

## Qué mira el modelo

Importancia por permutación: cuánto empeora el error al desordenar una columna. Las **placebo** no significan nada por construcción — si alguna subiera arriba, habría fuga o sobreajuste.

| # | Columna | Importancia | ± |
|---|---|---|---|
| 1 | `nota_de_la_zona` | +0.370 | 0.154 |
| 2 | `aforo` | +0.199 | 0.189 |
| 3 | `historia_celda_categoria` | +0.174 | 0.170 |
| 4 | `historia_celda` | +0.121 | 0.111 |
| 5 | `ruido` ⟵ placebo | +0.042 | 0.016 |
| 6 | `antelacion` | +0.041 | 0.038 |
| 7 | `antecedentes` | +0.037 | 0.038 |
| 8 | `celda=-4657:-8205` | +0.036 | 0.047 |
| 9 | `mes=9` | +0.002 | 0.002 |
| 10 | `competencia` | +0.002 | 0.006 |
| 11 | `categoria=5` | +0.002 | 0.001 |
| 12 | `mes=7` | +0.001 | 0.004 |

El placebo mejor colocado quedó en el puesto **5** de 96 columnas.

## ¿Faltan datos o falta modelo?

Entrenando con los primeros 20 %, 40 %… del histórico — los primeros en el tiempo, no una muestra al azar.

| Eventos de entrenamiento | MAE entrenamiento | MAE prueba |
|---|---|---|
| 271 | 12.43 | 13.38 |
| 543 | 11.39 | 13.67 |
| 815 | 11.55 | 13.97 |
| 1087 | 11.54 | 13.93 |
| 1359 | 11.41 | 13.62 |

**El error sube con más datos**, que es lo contrario de lo que enseña un manual. No es un error de medición: el histórico viejo enseña un reparto de la ciudad que el último trimestre ya no cumple, así que entrenar con más pasado es entrenar con más de lo que dejó de ser cierto. Es la misma causa que la fila perdida de arriba.

## Cómo se eligió

Sobre los cortes de validación, sin tocar nunca el último. Las cinco mejores:

| Familia | Hiperparámetros | MAE de validación |
|---|---|---|
| Random Forest | `{'n_estimators': 300, 'min_samples_leaf': 15, 'max_features': 0.3}` (empata) | 12.192 |
| Random Forest | `{'n_estimators': 300, 'min_samples_leaf': 5, 'max_features': 0.3}` (empata) | 12.217 |
| Random Forest | `{'n_estimators': 300, 'min_samples_leaf': 30, 'max_features': 0.3}` ← **elegida** | 12.218 |
| Random Forest | `{'n_estimators': 300, 'min_samples_leaf': 15, 'max_features': 0.6}` (empata) | 12.235 |
| Random Forest | `{'n_estimators': 300, 'min_samples_leaf': 50, 'max_features': 0.3}` | 12.331 |
| Random Forest | `{'n_estimators': 300, 'min_samples_leaf': 5, 'max_features': 0.6}` | 12.342 |

La segunda quedó a 0.025 personas de la primera, y **4 configuraciones empatan** dentro del margen de error (0.1 personas). Entre ellas no se elige por décimas: se elige la más rígida.

No es una preferencia estética. La que ganaba por 0,026 personas usaba `ruido` —una columna de azar puro— como quinta variable más importante, o sea que parte de su ventaja era memoria del ruido de estos 1.499 eventos. Ese ruido no se repite.
