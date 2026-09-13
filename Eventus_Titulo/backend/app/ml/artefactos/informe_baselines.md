# Baselines del recomendador de zonas

Generado el 2026-09-12T22:05:17 · 1499 eventos del dataset sintético · **705 eventos de prueba** repartidos en 4 cortes temporales.

## Cómo se mide

Origen móvil: cada corte entrena **solo con lo publicado antes** y predice el trimestre siguiente. Con un corte solo quedaban 138 eventos de prueba, y con esa cantidad el error estándar del MAE ronda 1,4 personas — o sea que una diferencia de una persona entre dos baselines no se distinguía del azar.

| Corte | Entrena con | Prueba sobre |
|---|---|---|
| desde el 2025-09-18 | 793 eventos | 178 eventos |
| desde el 2025-12-18 | 971 eventos | 208 eventos |
| desde el 2026-03-19 | 1179 eventos | 179 eventos |
| desde el 2026-06-18 | 1358 eventos | 140 eventos |

## La tabla

«Mejor que B3» es la diferencia **pareada** de error absoluto, evento por evento, con su intervalo al 95 % por bootstrap. Positivo = mejor que B3. Si el intervalo cruza el cero, no hay diferencia que defender.

| | MAE | RMSE | Spearman | Mejor que B3 |
|---|---|---|---|---|
| B0 · el promedio de todo | 13.39 | 17.21 | -0.101 | -1.79 (-2.31 a -1.27) |
| B1 · promedio por categoría | 13.17 | 16.90 | +0.096 | -1.57 (-2.07 a -1.06) |
| B2 · promedio por celda | 11.68 | 15.85 | +0.387 | -0.08 (-0.46 a +0.30) |
| B3 · categoría × celda suavizado | 11.60 | 15.43 | +0.420 | — |
| B4 · Ridge sobre one-hot | 11.53 | 15.49 | +0.444 | +0.07 (-0.33 a +0.46) |
| B4b · Ridge + historia | 11.22 | 15.16 | +0.490 | +0.38 (-0.06 a +0.85) |
| B5 · heurística de spots.js | 13.72 | 17.00 | +0.275 | -2.12 (-2.63 a -1.60) |
| B6 · oráculo (techo) | 9.81 | 13.43 | +0.613 | +1.79 (+1.25 a +2.28) |

El margen entre el baseline fuerte (B3, MAE 11.60) y el techo alcanzable (B6, MAE 9.81) es de **1.79 personas**. Eso es todo lo que un modelo puede ganar: lo que queda por debajo del oráculo es azar por construcción del generador.

## Error según cuánta historia tenía la zona

Un modelo que acierta donde hay cuarenta antecedentes y falla donde hay dos tiene un promedio decente y es inútil: la pregunta que le hacen de verdad es casi siempre sobre una zona de la que sabe poco.

| | sin historia | casi nada | poca | bastante | mucha |
|---|---|---|---|---|---|
| B0 · el promedio de todo | 14.7 | 10.2 | 11.9 | 13.2 | 13.7 |
| B1 · promedio por categoría | 13.7 | 10.5 | 12.5 | 13.2 | 13.3 |
| B2 · promedio por celda | 5.3 | 14.2 | 10.1 | 11.4 | 12.4 |
| B3 · categoría × celda suavizado | 14.7 | 10.0 | 9.1 | 10.9 | 12.3 |
| B4 · Ridge sobre one-hot | 8.9 | 10.3 | 11.1 | 11.4 | 11.9 |
| B4b · Ridge + historia | 9.4 | 11.2 | 9.6 | 11.2 | 11.5 |
| B5 · heurística de spots.js | 14.7 | 10.2 | 11.0 | 13.0 | 14.7 |
| B6 · oráculo (techo) | 3.9 | 7.1 | 6.9 | 9.9 | 10.6 |

Eventos de prueba en cada tramo: sin historia = 23 · casi nada = 10 · poca = 48 · bastante = 268 · mucha = 356.

De los 705 de prueba, **33 caen en zonas con menos de 3 antecedentes**, donde la heurística de `spots.js` dice «sin evidencia» en vez de arriesgar un número.

## Por qué los cortes son temporales y no aleatorios

El mismo Ridge, partiendo al azar: MAE 10.21. Partiendo por fecha: MAE 13.23.

La diferencia de **3.02 personas** no es mejor modelo, es fuga: dos eventos de la misma celda la misma semana son casi duplicados, y el cambio de régimen del último trimestre queda repartido entre entrenamiento y prueba. El split aleatorio deja ver el futuro que se pide predecir.
