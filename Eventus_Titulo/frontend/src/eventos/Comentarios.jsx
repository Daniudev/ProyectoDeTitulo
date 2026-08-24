import Button from '../ui/Button'

/**
 * Los comentarios de un evento.
 *
 * Vive aquí y no dentro de la ficha porque aparecen en dos sitios —la ficha
 * flotante de la app y el modal de la galería— y ya se dieron por perdidos una
 * vez al mover la ficha de un sitio a otro. Con un componente propio, quien
 * mueva la ficha se lleva los comentarios con ella.
 *
 * Solo se muestran con la sesión iniciada, que es la decisión del 29-07-2026:
 * preguntarle algo al organizador es de las cosas que se ganan con cuenta. Sin
 * ella, en vez de esconder que existen —lo que haría pensar que este evento no
 * tiene conversación—, se dice que están y qué hace falta para verlas. Ocultar
 * una función sin explicarla no convence a nadie de registrarse.
 *
 * Con la sesión iniciada el campo de escribir está siempre, haya comentarios o
 * no. Antes vivía dentro de la rama «hay comentarios», así que un evento sin
 * conversación invitaba a ser el primero en preguntar y no daba con qué.
 *
 * **El autor lleva a su perfil.** Es la puerta principal a la gente: sin ella
 * solo se podría llegar a quien ya sigues, que no sirve para conocer a nadie.
 * Lleva el nombre y no un botón al lado —«ahorra espacio y evita la cantidad
 * de botones»—, así que aquí `autor` ya no es texto: es la persona.
 */
/*
 * ------------------------------------------------------------------------
 * Cambios del port (24 ago 2026), y son tres
 * ------------------------------------------------------------------------
 * 1. **El formulario ahora envía.** En el prototipo hacía `preventDefault()` y
 *    nada más, porque era una maqueta sin backend. Aquí recibe `onEnviar` y
 *    `enviando`, y el campo es controlado.
 *
 * 2. **El nombre del autor solo es un botón si hay dónde ir.** El prototipo
 *    siempre lo pinta como botón hacia el perfil, y el perfil de una persona
 *    (`PerfilAsistente`) todavía no está portado — depende de un backend de
 *    seguidores que no existe. Un botón que no hace nada es peor que un texto:
 *    promete una pantalla que no está.
 *
 * 3. **`respuestaDelOrganizador` se queda sin usar.** No hay sistema de
 *    respuestas en el backend, así que el dato nunca llega y el aviso no se
 *    pinta. Se conserva el código: el día que exista, funciona solo.
 */
const Comentarios = ({
  comentarios = [],
  registrado = false,
  onEntrar,
  onAbrirAutor,
  onEnviar,
  enviando = false,
  texto = '',
  onTexto,
}) => (
  <section className="ev-comentarios" aria-label="Comentarios">
    <header className="ev-comentarios__cabecera">
      <h3 className="ev-comentarios__titulo">
        <i className="bi bi-chat-left-text" aria-hidden="true" />
        Comentarios
        {registrado && comentarios.length > 0 && (
          <span className="ev-comentarios__cuenta">{comentarios.length}</span>
        )}
      </h3>
    </header>

    {!registrado ? (
      <div className="ev-comentarios__cerrado">
        <p>
          Las preguntas al organizador y las respuestas de otros asistentes están disponibles al
          entrar con tu cuenta.
        </p>
        {onEntrar && (
          <Button variant="outline" size="sm" icon="box-arrow-in-right" onClick={onEntrar}>
            Iniciar sesión
          </Button>
        )}
      </div>
    ) : (
      <>
        {/* Sin comentarios no va un estado vacío: iría justo encima del campo
            diciendo lo mismo dos veces. La invitación la hace el propio campo
            desde su marcador de posición, que además es donde se actúa. */}
        {comentarios.length > 0 && (
          <ul className="ev-comentarios__lista">
            {comentarios.map((c) => (
              <li className="ev-comentario" key={c.id}>
                <span className="ev-comentario__avatar" aria-hidden="true">
                  {c.autor.iniciales}
                </span>
                <div className="ev-comentario__cuerpo">
                  <p className="ev-comentario__meta">
                    {onAbrirAutor ? (
                      <button
                        type="button"
                        className="ev-comentario__autor"
                        onClick={() => onAbrirAutor(c.autor)}
                      >
                        {c.autor.nombre}
                      </button>
                    ) : (
                      <span className="ev-comentario__autor">{c.autor.nombre}</span>
                    )}
                    <span>{c.hace}</span>
                  </p>
                  <p className="ev-comentario__texto">{c.texto}</p>
                  {/* Que el organizador haya contestado es lo que le dice a
                      alguien que preguntar aquí sirve de algo. */}
                  {c.respuestaDelOrganizador && (
                    <p className="ev-comentario__respondido">
                      <i className="bi bi-check-circle-fill" aria-hidden="true" />
                      El organizador respondió
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}

        <form
          className="ev-comentarios__nuevo"
          onSubmit={(e) => {
            e.preventDefault()
            if (texto.trim()) onEnviar?.(texto.trim())
          }}
        >
          <label className="visually-hidden" htmlFor="ev-comentario-nuevo">
            Escribe un comentario
          </label>
          <input
            id="ev-comentario-nuevo"
            type="text"
            value={texto}
            onChange={(e) => onTexto?.(e.target.value)}
            disabled={enviando}
            placeholder={
              comentarios.length === 0
                ? 'Sé el primero en preguntar…'
                : 'Pregunta algo al organizador…'
            }
          />
          <Button
            type="submit"
            variant="primary"
            size="sm"
            icon="send"
            loading={enviando}
            disabled={!texto.trim()}
            aria-label="Enviar comentario"
          />
        </form>
      </>
    )}
  </section>
)

export default Comentarios
