import { useState } from 'react'

import Badge from '../ui/Badge'
import Button from '../ui/Button'
import ComoFunciona from '../ui/ComoFunciona'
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
 * Aquí es una compra de verdad. `POST /api/events/{id}/promocionar` comprueba de
 * quién es el evento y qué plan tiene: el plan Productora lo incluye y se
 * enciende; el gratuito recibe un **402 Payment Required** con el precio. Y desde
 * que existe la pasarela (9 de noviembre de 2026) ese 402 ya no es el final del
 * camino sino el principio: debajo del precio aparece «Pagar con Webpay», que
 * lleva a pagar y vuelve con el comprobante.
 *
 * Solo salen los eventos **publicados** y por venir. Lo decidió Daniel: pagar
 * por destacar algo que todavía está en revisión, o que fue rechazado, es cobrar
 * por algo que nadie puede ver.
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
  // `{ [id]: true }` para los que recibieron el 402: se pueden pagar.
  porPagar = {},
  onPromocionar,
  onPagar,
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
  /*
   * El anuncio de qué evento está abierto. Plegado por defecto (9 de noviembre
   * de 2026): antes cada fila traía su recuadro de texto y dos notas, cinco veces
   * seguidas, y la lista de eventos —que es a lo que se viene— quedaba enterrada.
   */
  const [anuncioAbierto, setAnuncioAbierto] = useState(null)

  const escribir = (id, texto) => setGanchos((g) => ({ ...g, [id]: texto }))

  return (
    <>
      <div className="va__ficha-cabecera">
        <div>
          <h2 className="va__ficha-titulo">Promocionar un evento</h2>
          <p className="va__ficha-lugar">Destaca un evento para que más gente lo vea.</p>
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
        {/* ------------------------------------------- lo que se gana pagando */}
        <section className="ev-perfil__bloque">
          <p className="ev-perfil__bloque-titulo">Qué gana tu evento</p>
          <ul className="ev-puntos">
            {CRECER_DE_PAGO.map((p) => (
              <li key={p.clave}>
                <i className={`bi bi-${p.icono}`} aria-hidden="true" />
                <span><strong>{p.titulo}.</strong> {p.ayuda}</span>
              </li>
            ))}
          </ul>
          {/* El límite, escrito donde se vende: ver la nota de cabecera. */}
          <p className="ev-eval__limite">
            Promocionar no esconde a nadie: los demás eventos siguen apareciendo igual.
          </p>
        </section>

        {/* ------------------------------------------------------ tus eventos */}
        <section className="ev-perfil__bloque">
          <p className="ev-perfil__bloque-titulo">Tus eventos publicados</p>

          {eventos.length === 0 ? (
            <p className="ev-resenas__aviso">
              <i className="bi bi-calendar-plus" aria-hidden="true" />
              <span>
                Todavía no tienes eventos publicados por delante. Los que están en
                revisión se pueden promocionar en cuanto se aprueben.
              </span>
            </p>
          ) : (
            eventos.map((e) => {
              const puesto = Boolean(e.destacado)
              const gancho = ganchos[e.id] ?? ''
              const trabajando = estados[e.id] === 'guardando'
              const abierto = anuncioAbierto === e.id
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

                  {/* El 402 ya no es el final: se paga aquí mismo. En su propia
                      línea: al lado de «Escribir un anuncio» los dos se leían
                      pegados, como una sola cosa. */}
                  {porPagar[e.id] && !puesto && (
                    <div className="va__promo-pagar">
                      <Button
                        variant="accent"
                        size="sm"
                        icon="credit-card"
                        loading={trabajando}
                        onClick={() => onPagar?.(e)}
                      >
                        Pagar con Webpay
                      </Button>
                    </div>
                  )}

                  {/*
                    El anuncio de la tarjeta de bienvenida. Se puede escribir con
                    la promoción apagada —apagar y volver a encender no borra lo
                    escrito—, pero va plegado: es opcional y no es a lo que se
                    viene.
                  */}
                  {abierto ? (
                    <div className="va__promo-anuncio">
                      <label className="ev-punto__campo">
                        <span>Texto del anuncio</span>
                        <textarea
                          rows={2}
                          maxLength={LARGO_DEL_GANCHO}
                          value={gancho}
                          onChange={(ev) => escribir(e.id, ev.target.value)}
                        />
                      </label>
                      <p className="va__promo-ayuda">
                        {gancho.length}/{LARGO_DEL_GANCHO} · Opcional. Si lo dejas vacío,
                        usamos la descripción del evento.
                      </p>
                      <Button
                        variant="outline"
                        size="sm"
                        icon="save"
                        loading={trabajando}
                        disabled={gancho === (e.anuncio_gancho ?? '')}
                        onClick={() => onGuardarAnuncio?.(e, gancho)}
                      >
                        {estados[e.id] === 'listo' ? 'Guardado' : 'Guardar el anuncio'}
                      </Button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="va__promo-enlace"
                      onClick={() => setAnuncioAbierto(e.id)}
                    >
                      <i className="bi bi-pencil" aria-hidden="true" />
                      {e.anuncio_gancho ? 'Editar el anuncio' : 'Escribir un anuncio'}
                    </button>
                  )}
                </div>
              )
            })
          )}
        </section>

        {/* ------------------------------------------------ lo que es gratis */}
        <ComoFunciona titulo="Ideas gratis para que te vaya mejor" icono="lightbulb">
          <ul className="ev-puntos">
            {CRECER_GRATIS.map((g) => (
              <li key={g.clave}>
                <i className={`bi bi-${g.icono}`} aria-hidden="true" />
                <span><strong>{g.titulo}.</strong> {g.ayuda}</span>
              </li>
            ))}
          </ul>
        </ComoFunciona>
      </div>
    </>
  )
}

export default Promocionar
