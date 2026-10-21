# Baselines del recomendador de zonas

Generado el 2026-10-21T00:45:30 · 1500 eventos del dataset sintético · **726 eventos de prueba** repartidos en 4 cortes temporales.

## Cómo se mide

Origen móvil: cada corte entrena **solo con lo publicado antes** y predice el trimestre siguiente. Con un corte solo quedaban 138 eventos de prueba, y con esa cantidad el error estándar del MAE ronda 1,4 personas — o sea que una diferencia de una persona entre dos baselines no se distinguía del azar.

| Corte | Entrena con | Prueba sobre |
|---|---|---|
| desde el 2025-09-11 | 773 eventos | 186 eventos |
| desde el 2025-12-11 | 959 eventos | 203 eventos |
| desde el 2026-03-12 | 1162 eventos | 186 eventos |
| desde el 2026-06-11 | 1348 eventos | 151 eventos |

## La tabla

«Mejor que B3» es la diferencia **pareada** de error absoluto, evento por evento, con su intervalo al 95 % por bootstrap. Positivo = mejor que B3. Si el intervalo cruza el cero, no hay diferencia que defender.

| | MAE | RMSE | Spearman | Mejor que B3 |
|---|---|---|---|---|
| B0 · el promedio de todo | 15.88 | 20.24 | -0.091 | -3.16 (-3.90 a -2.41) |
| B1 · promedio por categoría | 14.32 | 19.14 | +0.278 | -1.59 (-2.21 a -0.95) |
| B2 · promedio por celda | 12.44 | 17.12 | +0.549 | +0.29 (-0.10 a +0.68) |
| B3 · categoría × celda suavizado | 12.73 | 17.08 | +0.507 | — |
| B4 · Ridge sobre one-hot | 12.44 | 17.08 | +0.557 | +0.29 (-0.15 a +0.73) |
| B4b · Ridge + historia | 12.02 | 16.83 | +0.556 | +0.70 (+0.16 a +1.25) |
| B5 · heurística de spots.js | 16.31 | 20.02 | +0.316 | -3.59 (-4.20 a -2.94) |
| B6 · oráculo (techo) | 10.71 | 15.32 | +0.656 | +2.02 (+1.50 a +2.55) |

El margen entre el baseline fuerte (B3, MAE 12.73) y el techo alcanzable (B6, MAE 10.71) es de **2.02 personas**. Eso es todo lo que un modelo puede ganar: lo que queda por debajo del oráculo es azar por construcción del generador.

## Error según cuánta historia tenía la zona

Un modelo que acierta donde hay cuarenta antecedentes y falla donde hay dos tiene un promedio decente y es inútil: la pregunta que le hacen de verdad es casi siempre sobre una zona de la que sabe poco.

| | sin historia | casi nada | poca | bastante | mucha |
|---|---|---|---|---|---|
| B0 · el promedio de todo | 15.7 | 17.6 | 15.4 | 14.7 | 16.8 |
| B1 · promedio por categoría | 15.2 | 15.6 | 16.2 | 12.9 | 14.7 |
| B2 · promedio por celda | 5.6 | 6.5 | 10.5 | 10.4 | 15.1 |
| B3 · categoría × celda suavizado | 15.7 | 14.4 | 11.1 | 9.8 | 15.0 |
| B4 · Ridge sobre one-hot | 7.2 | 8.5 | 11.3 | 10.3 | 14.7 |
| B4b · Ridge + historia | 6.3 | 8.6 | 10.8 | 9.9 | 14.3 |
| B5 · heurística de spots.js | 15.7 | 17.6 | 13.8 | 14.5 | 18.2 |
| B6 · oráculo (techo) | 3.7 | 4.5 | 7.6 | 8.9 | 13.5 |

Eventos de prueba en cada tramo: sin historia = 21 · casi nada = 18 · poca = 90 · bastante = 248 · mucha = 349.

De los 726 de prueba, **39 caen en zonas con menos de 3 antecedentes**, donde la heurística de `spots.js` dice «sin evidencia» en vez de arriesgar un número.

## Por qué los cortes son temporales y no aleatorios

El mismo Ridge, partiendo al azar: MAE 11.82. Partiendo por fecha: MAE 13.06.

La diferencia de **1.23 personas** no es mejor modelo, es fuga: dos eventos de la misma celda la misma semana son casi duplicados, y el cambio de régimen del último trimestre queda repartido entre entrenamiento y prueba. El split aleatorio deja ver el futuro que se pide predecir.
