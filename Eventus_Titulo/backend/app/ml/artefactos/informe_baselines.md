# Baselines del recomendador de zonas

Generado el 2026-09-12T21:39:37 · 1499 eventos del dataset sintético · **698 eventos de prueba** repartidos en 4 cortes temporales.

## Cómo se mide

Origen móvil: cada corte entrena **solo con lo publicado antes** y predice el trimestre siguiente. Con un corte solo quedaban 138 eventos de prueba, y con esa cantidad el error estándar del MAE ronda 1,4 personas — o sea que una diferencia de una persona entre dos baselines no se distinguía del azar.

| Corte | Entrena con | Prueba sobre |
|---|---|---|
| desde el 2025-09-19 | 800 eventos | 173 eventos |
| desde el 2025-12-19 | 973 eventos | 208 eventos |
| desde el 2026-03-20 | 1181 eventos | 178 eventos |
| desde el 2026-06-19 | 1359 eventos | 139 eventos |

## La tabla

«Mejor que B3» es la diferencia **pareada** de error absoluto, evento por evento, con su intervalo al 95 % por bootstrap. Positivo = mejor que B3. Si el intervalo cruza el cero, no hay diferencia que defender.

| | MAE | RMSE | Spearman | Mejor que B3 |
|---|---|---|---|---|
| B0 · el promedio de todo | 14.82 | 19.59 | -0.057 | -1.64 (-2.26 a -1.01) |
| B1 · promedio por categoría | 14.35 | 19.27 | +0.176 | -1.17 (-1.69 a -0.61) |
| B2 · promedio por celda | 13.19 | 18.00 | +0.379 | -0.01 (-0.40 a +0.39) |
| B3 · categoría × celda suavizado | 13.18 | 17.63 | +0.411 | — |
| B4 · Ridge sobre one-hot | 12.86 | 17.52 | +0.428 | +0.32 (-0.06 a +0.70) |
| B4b · Ridge + historia | 12.68 | 16.92 | +0.502 | +0.49 (+0.02 a +0.99) |
| B5 · heurística de spots.js | 15.32 | 19.40 | +0.305 | -2.14 (-2.68 a -1.58) |
| B6 · oráculo (techo) | 10.75 | 15.16 | +0.615 | +2.43 (+1.90 a +2.95) |

El margen entre el baseline fuerte (B3, MAE 13.18) y el techo alcanzable (B6, MAE 10.75) es de **2.43 personas**. Eso es todo lo que un modelo puede ganar: lo que queda por debajo del oráculo es azar por construcción del generador.

## Error según cuánta historia tenía la zona

Un modelo que acierta donde hay cuarenta antecedentes y falla donde hay dos tiene un promedio decente y es inútil: la pregunta que le hacen de verdad es casi siempre sobre una zona de la que sabe poco.

| | sin historia | casi nada | poca | bastante | mucha |
|---|---|---|---|---|---|
| B0 · el promedio de todo | 16.2 | 17.5 | 15.9 | 16.5 | 13.4 |
| B1 · promedio por categoría | 13.8 | 17.9 | 18.0 | 15.9 | 12.8 |
| B2 · promedio por celda | 12.7 | 8.2 | 11.8 | 13.9 | 13.1 |
| B3 · categoría × celda suavizado | 16.2 | 14.0 | 12.4 | 13.5 | 12.9 |
| B4 · Ridge sobre one-hot | 10.2 | 9.8 | 13.6 | 13.2 | 12.8 |
| B4b · Ridge + historia | 8.9 | 8.8 | 12.6 | 13.4 | 12.6 |
| B5 · heurística de spots.js | 16.2 | 17.5 | 15.0 | 15.7 | 15.0 |
| B6 · oráculo (techo) | 5.7 | 4.2 | 10.3 | 11.9 | 10.6 |

Eventos de prueba en cada tramo: sin historia = 24 · casi nada = 10 · poca = 56 · bastante = 233 · mucha = 375.

De los 698 de prueba, **34 caen en zonas con menos de 3 antecedentes**, donde la heurística de `spots.js` dice «sin evidencia» en vez de arriesgar un número.

## Por qué los cortes son temporales y no aleatorios

El mismo Ridge, partiendo al azar: MAE 11.06. Partiendo por fecha: MAE 13.32.

La diferencia de **2.26 personas** no es mejor modelo, es fuga: dos eventos de la misma celda la misma semana son casi duplicados, y el cambio de régimen del último trimestre queda repartido entre entrenamiento y prueba. El split aleatorio deja ver el futuro que se pide predecir.
