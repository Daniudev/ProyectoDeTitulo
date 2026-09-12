# Baselines del recomendador de zonas

Generado el 2026-09-12T20:35:17 · 1499 eventos del dataset sintético · **706 eventos de prueba** repartidos en 4 cortes temporales.

## Cómo se mide

Origen móvil: cada corte entrena **solo con lo publicado antes** y predice el trimestre siguiente. Con un corte solo quedaban 138 eventos de prueba, y con esa cantidad el error estándar del MAE ronda 1,4 personas — o sea que una diferencia de una persona entre dos baselines no se distinguía del azar.

| Corte | Entrena con | Prueba sobre |
|---|---|---|
| desde el 2025-09-17 | 792 eventos | 178 eventos |
| desde el 2025-12-17 | 970 eventos | 206 eventos |
| desde el 2026-03-18 | 1176 eventos | 185 eventos |
| desde el 2026-06-17 | 1361 eventos | 137 eventos |

## La tabla

«Mejor que B3» es la diferencia **pareada** de error absoluto, evento por evento, con su intervalo al 95 % por bootstrap. Positivo = mejor que B3. Si el intervalo cruza el cero, no hay diferencia que defender.

| | MAE | RMSE | Spearman | Mejor que B3 |
|---|---|---|---|---|
| B0 · el promedio de todo | 14.12 | 17.90 | +0.026 | -1.39 (-1.91 a -0.90) |
| B1 · promedio por categoría | 13.70 | 17.60 | +0.211 | -0.97 (-1.40 a -0.53) |
| B2 · promedio por celda | 12.65 | 16.61 | +0.397 | +0.08 (-0.25 a +0.39) |
| B3 · categoría × celda suavizado | 12.73 | 16.59 | +0.403 | — |
| B4 · Ridge sobre one-hot | 12.40 | 16.62 | +0.415 | +0.33 (-0.06 a +0.72) |
| B4b · Ridge + historia | 11.94 | 16.09 | +0.458 | +0.79 (+0.29 a +1.29) |
| B5 · heurística de spots.js | 14.49 | 17.77 | +0.324 | -1.76 (-2.24 a -1.29) |
| B6 · oráculo (techo) | 10.05 | 14.04 | +0.604 | +2.68 (+2.17 a +3.20) |

El margen entre el baseline fuerte (B3, MAE 12.73) y el techo alcanzable (B6, MAE 10.05) es de **2.68 personas**. Eso es todo lo que un modelo puede ganar: lo que queda por debajo del oráculo es azar por construcción del generador.

## Error según cuánta historia tenía la zona

Un modelo que acierta donde hay cuarenta antecedentes y falla donde hay dos tiene un promedio decente y es inútil: la pregunta que le hacen de verdad es casi siempre sobre una zona de la que sabe poco.

| | sin historia | casi nada | poca | bastante | mucha |
|---|---|---|---|---|---|
| B0 · el promedio de todo | 14.0 | 15.1 | 15.5 | 14.5 | 13.7 |
| B1 · promedio por categoría | 12.3 | 15.6 | 13.9 | 14.1 | 13.4 |
| B2 · promedio por celda | 11.3 | 8.2 | 14.3 | 12.3 | 12.9 |
| B3 · categoría × celda suavizado | 14.0 | 12.5 | 13.9 | 12.2 | 12.9 |
| B4 · Ridge sobre one-hot | 10.2 | 10.5 | 13.7 | 12.0 | 12.7 |
| B4b · Ridge + historia | 10.2 | 11.4 | 12.4 | 11.8 | 12.1 |
| B5 · heurística de spots.js | 14.0 | 15.1 | 14.6 | 14.2 | 14.7 |
| B6 · oráculo (techo) | 4.3 | 6.2 | 9.1 | 10.1 | 10.6 |

Eventos de prueba en cada tramo: sin historia = 19 · casi nada = 13 · poca = 54 · bastante = 254 · mucha = 366.

De los 706 de prueba, **32 caen en zonas con menos de 3 antecedentes**, donde la heurística de `spots.js` dice «sin evidencia» en vez de arriesgar un número.

## Por qué los cortes son temporales y no aleatorios

El mismo Ridge, partiendo al azar: MAE 10.92. Partiendo por fecha: MAE 13.16.

La diferencia de **2.24 personas** no es mejor modelo, es fuga: dos eventos de la misma celda la misma semana son casi duplicados, y el cambio de régimen del último trimestre queda repartido entre entrenamiento y prueba. El split aleatorio deja ver el futuro que se pide predecir.
