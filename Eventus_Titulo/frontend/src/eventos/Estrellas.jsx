/**
 * Estrellas. `nota` es un decimal, así que la última se pinta a medias.
 *
 * Vive aparte porque la usan el perfil del organizador y la evaluación de un
 * evento, y dos copias de esto se habrían desincronizado en el primer cambio.
 * Es decorativa: la cifra siempre está escrita al lado, así que aquí no hay
 * nada que leer para un lector de pantalla.
 */
const Estrellas = ({ nota }) => (
  <span className="ev-estrellas" aria-hidden="true">
    {[1, 2, 3, 4, 5].map((i) => (
      <i key={i} className={`bi bi-star${nota >= i ? '-fill' : nota >= i - 0.5 ? '-half' : ''}`} />
    ))}
  </span>
)

export default Estrellas
