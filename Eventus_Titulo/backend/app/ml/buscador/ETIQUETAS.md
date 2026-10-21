# Guía de etiquetado del buscador

Una consulta es lo que alguien escribe en el buscador de Eventus, una app de panoramas y
eventos en Santiago de Chile. El clasificador contesta **una sola pregunta**: ¿de qué
categoría de evento habla la consulta? Todo lo demás —cuándo, dónde, cuánto cuesta, con quién—
lo sacan reglas aparte y **no cuenta para la etiqueta**.

Cada consulta lleva **exactamente una** de estas nueve etiquetas. Es la misma guía para
escribir el entrenamiento, para etiquetar el test externo y para revisarlo: dos personas que
leyeran la misma consulta tendrían que llegar a la misma etiqueta mirando solo esta hoja.

> Esta guía está escrita a propósito **sin ejemplos de consultas**. Quien escribió el
> entrenamiento no podía ver el test externo, y cualquier ejemplo puesto acá habría salido,
> sin querer, de haberlo leído. Ver `README.md`.

| Etiqueta | Cuándo |
|---|---|
| `Música` | Lo central es la música: oírla en vivo, bailarla, cantarla. |
| `Arte y Cultura` | Artes escénicas y visuales, cine, museos, patrimonio, literatura, y ferias o convenciones de cultura (de época, de cultura pop, de artesanía y oficios). |
| `Gastronomía` | Lo central es comer o beber: ferias y festivales de comida o bebida, catas, y locales **si lo que se busca es comer o beber**. |
| `Deportes` | Hacer o ver actividad física o deporte, competitiva o recreativa, incluida la de montaña y la de motor. |
| `Tecnología` | Tecnología, programación, videojuegos, ciencia aplicada: charlas, ferias, convenciones, competencias. |
| `Educación` | Aprender algo que no sea tecnología: talleres, cursos, seminarios, charlas formativas. |
| `Negocios` | Emprender, vender o hacer contactos profesionales. |
| `Familiar` | Se busca **porque es para niños o para la familia**, y eso es todo lo que se dice del evento. |
| `sin categoría` | La consulta no dice de qué tipo es el evento: solo pide lugar, fecha, precio, compañía o un atributo que no es una categoría. También lo que **no es un evento**: una tienda, un servicio, un local o un espacio fijo buscado por sí mismo. |

## Reglas de desempate

1. **Lo específico gana a lo general.** Si dice qué tipo de evento y además con quién, manda
   el tipo. `Familiar` es solo cuando la familia es el único dato.
2. **Una feria se etiqueta por lo que se vende o se muestra**, no por ser feria.
3. **Si nombra dos categorías al mismo nivel**, la primera que aparece.
4. **Un espacio no es una categoría salvo que diga qué panorama es.** Un espacio abierto
   genérico es `sin categoría`; un espacio que ya es un tipo de panorama (una sala de teatro, un
   museo, un estadio) lleva la categoría de ese panorama.
5. **En duda entre una categoría y `sin categoría`, `sin categoría`.** Es la etiqueta que
   menos promete, y un buscador que no adivina se equivoca menos que uno que inventa.
