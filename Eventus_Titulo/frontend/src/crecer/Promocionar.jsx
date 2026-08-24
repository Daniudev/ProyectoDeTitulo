import { useState } from 'react'

import Badge from '../ui/Badge'
import Button from '../ui/Button'
import { cuando } from '../eventos'
import { CRECER_DE_PAGO, CRECER_GRATIS } from './crecer'

/** Cuánto puede escribir un gancho. Es el `max_length` de `anuncio_gancho`. */
const LARGO_DEL_GANCHO = 140

/**
 * Promocionar un evento: la pantalla donde se compra visibilidad.
 *
 * Portada del bloque `va__promo` de `prototipo/VistaApp.jsx`, con sus clases y
 * sus tamaños, más los dos catálogos de `crecer.js`.
 *
 * ------------------------------------------------------------------------
 * La diferencia con el prototipo, y es a favor
 * ------------------------------------------------------------------------
 * Allí esto era **un interruptor y no una compra**, y lo decía: «no hay pasarela
 * de pago en el prototipo. El interruptor sirve para ver el efecto».
 *
 * Aquí es una compra de verdad, o su negativa de verdad. `POST
 * /api/events/{id}/promocionar` comprueba de quién es el evento y qué plan tiene:
 * el plan Productora lo incluye y se enciende; el gratuito recibe un **402
 * Payment Required** con el precio. O sea que el botón hace lo que dice, y cuando
 * exista la pasarela el 402 deja de ser el final del camino y pasa a ser el
 * principio — no hay que cambiar esta pantalla, solo lo que ocurre después del
 * 402.
 *
 * ------------------------------------------------------------------------
 * Lo gratis va primero, y no es cortesía
 * ------------------------------------------------------------------------
 * Es lo que hace creíble lo de pagar. Un panel que solo vende no se defiende ante
 * nadie, y además la mayoría de los organizadores de Eventus no va a pagar nunca
 * — son el inventario que hace que la plataforma valga la pena para quien busca
 * algo que hacer.
 *
 * ------------------------------------------------------------------------
 * El límite se escribe donde se vende
 * ------------------------------------------------------------------------
 * No en una página de condiciones. La credibilidad del producto entero cuelga de
 * esto: **el mapa es la aplicación**, así que si lo que se ve en él se puede
 * comprar, no se puede confiar en nada de lo que muestra.
 *
 * ------------------------------------------------------------------------
 * El anuncio se guarda aunque la promoción esté apagada
 * ------------------------------------------------------------------------
 * Es la decisión del prototipo, donde `anuncios` vivía aparte de `promocionados`:
 * apagar y volver a encender **no debe borrar el texto que alguien escribió**. En
 * el backend son dos columnas del evento por lo mismo. Así que el campo del
 * gancho aparece con el evento promocionado o sin él.
 */
const Promocionar = ({
  eventos = [],
  // `{ [id]: 'guardando' | 'listo' }`, para que cada fila diga lo suyo.
  estados = {},
  // El 402 y cualquier otro rechazo, por evento.
  avisos = {},
  onPromocionar,
  onQuitar,
  onGuardarAnuncio,
  onCerrar,
}) => {
  /*
   * Lo escrito, mientras se escribe. Vive aquí y no en el padre porque el padre
   * solo necesita saberlo al guardar: con el estado arriba, cada tecla
   * atravesaría el componente entero.
   */
  const [ganchos, setGanchos] = useState(() =>
    Object.fromEntries(eventos.map((e) => [e.id, e.anuncio_gancho ?? ''])),
  )

  const escribir = (id, texto) => setGanchos((g) => ({ ...g, [id]: texto }))

  return (
    <>
      <div className="va__ficha-cabecera">
        <div>
          <h2 className="va__ficha-titulo">Promocionar un evento</h2>
          <p className="va__ficha-lugar">Elige cuál. Se puede quitar en cualquier momento.</p>
        </div>
        <button
          type="button"
          className="va__ficha-cerrar"
          onClick={onCerrar}
          aria-label="Cerrar"
        >
          <i className="bi bi-x-lg" aria-hidden="true" />
        </button>
      </div>

      <div className="va__ficha-cuerpo va__promo">
        {/* ------------------------------------------------ lo que es gratis */}
        <section className="ev-perfil__bloque">
          <p className="ev-perfil__bloque-titulo">Sin pagar nada</p>
          <div className="ev-perfil__plegado">
            {CRECER_GRATIS.map((g) => (
              <div className="ev-panel__crecer" key={g.clave}>
                <span className="ev-panel__crecer-titulo">
                  <i className={`bi bi-${g.icono}`} aria-hidden="true" />
                  {g.titulo}
                </span>
                <span className="ev-panel__crecer-ayuda">{g.ayuda}</span>
              </div>
            ))}
          </div>
        </section>

        {/* ------------------------------------------------- lo que se compra */}
        <section className="ev-perfil__bloque">
          <p className="ev-perfil__bloque-titulo">Qué compras</p>
          <div className="ev-perfil__plegado">
            {CRECER_DE_PAGO.map((p) => (
              <div className="ev-panel__crecer" key={p.clave}>
                <span className="ev-panel__crecer-titulo">
                  <i className={`bi bi-${p.icono}`} aria-hidden="true" />
                  {p.titulo}
                </span>
                <span className="ev-panel__crecer-ayuda">{p.ayuda}</span>
              </div>
            ))}
          </div>
          {/* Ver la nota de cabecera: esto va aquí y no en unas condiciones. */}
          <p className="ev-eval__limite">
            Nada de esto cambia lo que el mapa muestra o esconde. No se vende el
            aspecto de un marcador, ni salirse de un grupo, ni la posición. Y todo
            lo pagado va rotulado como «Promocionado».
          </p>
        </section>

        {/* ------------------------------------------------------ tus eventos */}
        <section className="ev-perfil__bloque">
          <p className="ev-perfil__bloque-titulo">Tus eventos por delante</p>

          {eventos.length === 0 ? (
            <p className="ev-resenas__aviso">
              <i className="bi bi-calendar-plus" aria-hidden="true" />
              <span>
                No tienes eventos por delante. Promocionar algo que ya pasó no
                serviría de nada, así que aquí solo salen los que están por venir.
              </span>
            </p>
          ) : (
            eventos.map((e) => {
              const puesto = Boolean(e.destacado)
              const gancho = ganchos[e.id] ?? ''
              const trabajando = estados[e.id] === 'guardando'
              return (
                <div className="va__promo-bloque" key={e.id}>
                  <div className="va__promo-fila">
                    <span>
                      <strong>{e.name}</strong>
                      <span className="va__promo-cuando">{cuando(e)}</span>
                    </span>
                    {/*
                      Un botón y no un casillero, porque esto **no es una
                      preferencia, es una compra**: un casillero se marca sin
                      pensar y promete que se puede desmarcar igual de barato.
                      Al quitar sí es un gesto simétrico, y por eso ahí sí es un
                      botón discreto.
                    */}
                    {puesto ? (
                      <span className="va__promo-fila-acciones">
                        <Badge variant="brand" icon="megaphone">
                          Promocionado
                        </Badge>
                        <Button
                          variant="ghost"
                          size="sm"
                          icon="x-lg"
                          loading={trabajando}
                          onClick={() => onQuitar?.(e)}
                        >
                          Quitar
                        </Button>
                      </span>
                    ) : (
                      <Button
                        variant="accent"
                        size="sm"
                        icon="megaphone"
                        loading={trabajando}
                        onClick={() => onPromocionar?.(e)}
                      >
                        Promocionar
                      </Button>
                    )}
                  </div>

                  {/*
                    El rechazo del servidor, escrito aquí y no en consola. Es un
                    402 con el precio dentro: es exactamente lo que esta persona
                    necesita leer, y es el momento en que lo necesita.
                  */}
                  {avisos[e.id] && (
                    <p className="ev-resenas__aviso" role="alert">
                      <i className="bi bi-cash-coin" aria-hidden="true" />
                      <span>{avisos[e.id]}</span>
                    </p>
                  )}

                  {/*
                    El anuncio. Se puede escribir con la promoción apagada: ver la
                    nota de cabecera. Lo que no se hace es enseñar los campos
                    apagados, que sería poner controles que no responden.
                  */}
                  <div className="va__promo-anuncio">
                    <label className="ev-punto__campo">
                      <span>Tu gancho</span>
                      <textarea
                        rows={2}
                        maxLength={LARGO_DEL_GANCHO}
                        value={gancho}
                        onChange={(ev) => escribir(e.id, ev.target.value)}
                        placeholder={e.description?.slice(0, 70)}
                      />
                    </label>
                    {/* El límite se dice antes de llegar a él, no cuando el campo
                        deja de aceptar letras. */}
                    <p className="va__promo-ayuda">
                      {gancho.length}/{LARGO_DEL_GANCHO} · Si lo dejas vacío se usa la
                      descripción del evento.
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      icon="save"
                      loading={trabajando}
                      disabled={gancho === (e.anuncio_gancho ?? '')}
                      onClick={() => onGuardarAnuncio?.(e, gancho)}
                    >
                      {estados[e.id] === 'listo' ? 'Guardado' : 'Guardar el gancho'}
                    </Button>

                    {/*
                      La elección de imagen del prototipo no se porta: nuestro
                      modelo tiene **una** imagen por evento (`image_url`), así
                      que no hay entre qué elegir. Su propio texto ya contemplaba
                      el caso —«este evento tiene una sola imagen, así que no hay
                      entre qué elegir»—, y la columna `anuncio_imagen` está
                      puesta para el día que un evento tenga varias.
                    */}
                    <p className="va__promo-ayuda">
                      El anuncio usa la imagen del evento. Cuando un evento pueda
                      tener varias, aquí se elegirá cuál.
                    </p>
                  </div>
                </div>
              )
            })
          )}
        </section>
      </div>
    </>
  )
}

export default Promocionar
