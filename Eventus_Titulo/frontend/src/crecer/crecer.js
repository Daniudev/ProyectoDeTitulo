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
    titulo: 'Completa la publicación',
    ayuda:
      'Un evento con imagen, aforo y una descripción que diga qué va a pasar se lee mejor en la lista y en la ficha, y eso decide más que cualquier destacado.',
  },
  {
    clave: 'compartir',
    icono: 'share',
    titulo: 'Comparte el enlace',
    ayuda:
      'Quien lo reciba puede ver la ficha sin registrarse. Es la única acción de Eventus que no pide cuenta.',
  },
  {
    clave: 'responder',
    icono: 'chat-dots',
    titulo: 'Responde las preguntas',
    ayuda:
      'Los comentarios de un evento son dudas de logística de quien está decidiendo si va. Contestarlas es gratis y es lo que convierte una duda en una asistencia.',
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
    titulo: 'Entrada anticipada al mapa',
    ayuda:
      'El mapa muestra los próximos 14 días. Con esto tu evento entra a 60, así que aparece antes. No cambia el orden ni el aspecto de nadie.',
  },
  {
    clave: 'lista',
    icono: 'list-stars',
    titulo: 'Un sitio reservado en la lista',
    ayuda:
      'Rotulado, y solo si tu evento cumple el filtro y la cercanía que se están pidiendo. El dinero ordena entre los que coinciden; no mete a los que no.',
  },
  {
    clave: 'apertura',
    icono: 'stars',
    titulo: 'La tarjeta de la apertura',
    ayuda:
      'A quien tiene tu categoría entre sus intereses o está en tu radio, cuando abre la aplicación. Un evento a la vez, con tu texto y tu imagen.',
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
