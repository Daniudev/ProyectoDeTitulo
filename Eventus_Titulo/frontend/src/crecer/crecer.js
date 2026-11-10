/**
 * Lo que se compra y lo que no, dicho por lo que hace y no por lo que promete.
 *
 * Extraído de `prototipo/VistaApp.jsx` (`CRECER_GRATIS` y `CRECER_DE_PAGO`) con
 * su razonamiento entero, porque es la parte del modelo de negocio que se
 * defiende con palabras y no con código.
 *
 * ------------------------------------------------------------------------
 * El principio que ordena la lista de pago
 * ------------------------------------------------------------------------
 * **Lo pagado puede añadir, nunca quitar; puede enfatizar, nunca esconder.**
 *
 * Y su consecuencia práctica, que es la que descarta cosas: si una superficie no
 * tiene sitio para el rótulo «Promocionado», no puede llevar publicidad. Eso deja
 * fuera el marcador del mapa —a 28 px no hay dónde escribirlo— y deja fuera de
 * plano lo que más se podría vender, que un evento pagado se salga del racimo:
 * eso es comprar una excepción a la regla del mapa y quitarles presencia a los
 * demás.
 *
 * **El mapa es la aplicación.** Si lo que se ve en él se puede comprar, no se
 * puede confiar en nada de lo que muestra, y ahí se cae el producto entero.
 *
 * ------------------------------------------------------------------------
 * Y por qué hay una lista gratis
 * ------------------------------------------------------------------------
 * Porque un organizador que llega a esta pantalla y solo ve precios no aprende
 * nada de cómo funciona Eventus. Las tres cosas de la lista gratuita existen ya
 * —compartir no pide ni cuenta— así que aquí no se promete nada que no esté
 * hecho.
 */

/** Lo que cualquiera tiene sin pagar. */
export const CRECER_GRATIS = [
  {
    clave: 'completar',
    icono: 'check2-square',
    titulo: 'Completa tu evento',
    ayuda: 'Una buena imagen y una descripción clara hacen que más gente se anime.',
  },
  {
    clave: 'compartir',
    icono: 'share',
    titulo: 'Comparte el enlace',
    ayuda: 'Cualquiera puede abrirlo, aunque no tenga cuenta en Eventus.',
  },
  {
    clave: 'responder',
    icono: 'chat-dots',
    titulo: 'Responde las preguntas',
    ayuda: 'Contestar las dudas de los comentarios ayuda a que la gente decida ir.',
  },
]

/*
 * `seguidores` no está en esta lista, y en el prototipo sí.
 *
 * Allí decía «cada vez que publicas, a quien te sigue le llega una notificación»,
 * y aquí eso sería una promesa vacía: no hay tabla de seguidores ni de
 * notificaciones en el backend. Es el mismo criterio que dejó fuera la fila
 * «Notificaciones» del menú — no se ofrece lo que no existe, ni siquiera gratis.
 *
 * Vuelve el día que Daniel decida el backend de seguidores, que es una de las
 * decisiones que tiene pendientes.
 */

/** Lo que se compra. */
export const CRECER_DE_PAGO = [
  {
    clave: 'anticipada',
    icono: 'calendar-plus',
    titulo: 'Aparece antes en el mapa',
    ayuda: 'Se ve hasta 2 meses antes del evento, en vez de 2 semanas.',
  },
  {
    clave: 'lista',
    icono: 'list-stars',
    titulo: 'Más arriba en las listas',
    ayuda: 'Con la etiqueta «Promocionado», cuando coincide con lo que la gente busca.',
  },
  {
    clave: 'apertura',
    icono: 'stars',
    titulo: 'Tarjeta de bienvenida',
    ayuda: 'Se muestra al abrir la app a quien le interesa tu categoría o está cerca.',
  },
]

/*
 * Del prototipo tampoco se portan estos dos, y por lo mismo:
 *
 *   `vacio`    el hueco de «no hay nada cerca». La regla está escrita en
 *              `recomendar.js` (`siNoHayNadaCerca`) pero la pantalla todavía no
 *              lo pinta, y no se cobra lo que no se enseña.
 *   `resumen`  el sitio en el resumen semanal. Es un correo, y no hay servidor de
 *              correo. Es la misma razón por la que no se portó la recuperación
 *              de contraseña.
 *
 * Los dos son buen inventario —el del hueco vacío es el más sano que tiene
 * Eventus, porque vende atención que la persona ya está buscando— así que están
 * anotados y no descartados.
 */
