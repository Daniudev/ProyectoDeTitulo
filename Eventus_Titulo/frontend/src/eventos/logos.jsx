/**
 * Las marcas de las apps de navegación.
 *
 * Van **en `currentColor`, como todo lo demás**: los iconos de compartir son
 * glifos de `bootstrap-icons` que heredan el color del menú —gris en reposo,
 * azul de marca al pasar por encima, y lo que toque en tema oscuro—, y dos
 * logotipos a todo color en la misma hilera no conversaban con ellos. La
 * silueta ya distingue una app de otra; el color aquí lo pone la página.
 *
 * Waze es **provisional**: es un dibujo propio con el mismo peso de trazo que
 * los glifos de al lado, no el logotipo oficial. Cuando aparezca un vector
 * decente, el repositorio ya tiene con qué convertirlo
 * (`scripts/vectorizar-logo.sh`, imagemagick + potrace, el mismo camino que
 * siguió el isotipo de Eventus) y solo hay que cambiar este archivo.
 */

/**
 * Google sí está en `bootstrap-icons`, así que se usa su glifo en vez de
 * redibujarlo: mismo trazo, mismo tamaño y mismo color que Instagram o
 * WhatsApp sin escribir una línea de SVG.
 *
 * Es la G y no el alfiler del icono de Maps porque un alfiler dice «un mapa»,
 * no «Google Maps», y encima repetiría la forma que ya llevan el pin de la
 * lista y la fila «Dónde».
 */
export const LogoGoogleMaps = () => <i className="bi bi-google" aria-hidden="true" />

/**
 * Waze no está en `bootstrap-icons`, así que va dibujado: el bocadillo con
 * cara, que es lo único de su logotipo que sobrevive a 20 px y no se parece a
 * nada más de la hilera.
 *
 * `stroke-width: 1.4` sobre un lienzo de 24 para que el trazo case con el de
 * los glifos de al lado; más grueso y canta que es de otra familia.
 */
export const LogoWaze = (props) => (
  <svg
    viewBox="0 0 24 24"
    width="1em"
    height="1em"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.4"
    aria-hidden="true"
    focusable="false"
    {...props}
  >
    <path d="M12 3.1c-5 0-9.1 3.4-9.1 7.6 0 2.3 1.2 4.3 3.1 5.7.1 1.1-.4 2.3-1.2 3.1-.3.3 0 .8.4.7 1.8-.2 3.4-1 4.4-1.8.8.2 1.6.3 2.4.3 5 0 9.1-3.4 9.1-7.6S17 3.1 12 3.1Z" />
    {/* Los ojos son lo único que separa esto de `bi-chat`, que ya se usa para
        los comentarios: por debajo de este radio se pierden al tamaño real y
        Waze pasa a ser un bocadillo cualquiera. */}
    <circle cx="9.2" cy="9.7" r="1.35" fill="currentColor" stroke="none" />
    <circle cx="14.8" cy="9.7" r="1.35" fill="currentColor" stroke="none" />
    <path d="M9.2 13.3c.7 1 1.6 1.5 2.8 1.5s2.1-.5 2.8-1.5" strokeLinecap="round" />
  </svg>
)
