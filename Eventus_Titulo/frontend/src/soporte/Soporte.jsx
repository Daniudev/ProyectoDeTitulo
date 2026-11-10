import { useState } from 'react'

import Badge from '../ui/Badge'
import Button from '../ui/Button'
import { haceCuanto } from '../eventos/formato'
import { diasEsperando, estadoDe, PRIORIDADES, TIPOS, tipoDe } from './soporte'

/**
 * Soporte, del lado de quien pide ayuda.
 *
 * El menú tenía «Soporte» desde el principio y **no llevaba a ninguna parte**. Esto
 * es esa pantalla, y es una capa más sobre el mapa: pedir ayuda es parte de usar
 * Eventus, no un sitio aparte.
 *
 * ------------------------------------------------------------------------
 * Esta pantalla es solo para quien tiene cuenta
 * ------------------------------------------------------------------------
 * La primera versión funcionaba sin registrarse, con el argumento de que «quien no
 * puede entrar es quien más necesita reportarlo». Daniel lo corrigió y su razón es
 * mejor: **sin identidad, cualquiera puede mandar reportes falsos.** Un reporte
 * anónimo de «fraude» o «contenido inapropiado» se puede usar para acosar a un
 * organizador, y sin cuenta no hay forma de limitar a quien abusa ni de dar
 * seguimiento a lo que reportó.
 *
 * La segunda versión sí pedía cuenta, pero **desde el menú de invitado**: se llegaba
 * aquí para leer «pide cuenta». Eso es una fila que solo sabe decir «no», y este
 * menú evita justo eso en todos sus estados. Así que la decisión vive **arriba**:
 * `VistaApp` no ofrece Soporte a un invitado, ni el botón de reportar en las
 * tarjetas, y al salir de la cuenta cierra esta capa. Por eso aquí no hay ninguna
 * rama «sin cuenta»: sería código que no se puede alcanzar.
 *
 * Queda un hueco que conviene tener presente: quien **no puede entrar** ya no tiene
 * por dónde avisar de eso. Hace falta otra vía para ese caso —un correo de
 * contacto—, y está anotado como pendiente porque decidir cuál es de producto.
 *
 * ------------------------------------------------------------------------
 * Dos cosas, no una
 * ------------------------------------------------------------------------
 * Abrir un ticket y **ver los que ya abriste**. Lo segundo suele olvidarse y es la
 * mitad que importa: sin ella, quien reporta algo no sabe si llegó, y la única forma
 * de comprobarlo es volver a reportarlo. Una bandeja con el mismo problema tres
 * veces no es gente insistente: es una pantalla que no confirmó nada.
 *
 * ------------------------------------------------------------------------
 * La categoría se elige antes de escribir, y con su explicación
 * ------------------------------------------------------------------------
 * Es lo que decide la prioridad con la que entra, así que va primero y cada opción
 * dice de qué se ocupa. Sin la explicación todo acaba en «otra cosa», y una bandeja
 * donde casi todo es «otro» no se puede priorizar — que es justo para lo que existe
 * la categoría.
 */
const Soporte = ({
  tickets = [],
  // El evento desde el que se llegó, si se llegó desde uno. Es lo que hace el
  // reporte localizable: sin él, la bandeja recibe «hay un evento raro» y alguien
  // tiene que adivinar cuál.
  evento = null,
  onEnviar,
  onCerrar,
}) => {
  const [tipo, setTipo] = useState(null)
  const [asunto, setAsunto] = useState('')
  const [descripcion, setDescripcion] = useState('')
  const [enviado, setEnviado] = useState(null)

  const faltan = []
  if (!tipo) faltan.push('la categoría')
  if (asunto.trim().length < 5) faltan.push('el asunto (5 caracteres)')
  if (descripcion.trim().length < 20) faltan.push('la descripción (20)')
  const listo = faltan.length === 0

  const enviar = () => {
    const t = {
      ticket_type: tipo,
      // La prioridad la pone la categoría, no quien escribe. Si la eligiera el
      // usuario, todo sería «alta» — y con todo alto no hay nada alto.
      priority: tipoDe(tipo).prioridad,
      subject: asunto.trim(),
      description: descripcion.trim(),
      resolved: false,
      created_at: new Date().toISOString(),
      // La referencia al evento viaja con el ticket. Es lo que permite que la
      // bandeja del equipo enseñe de qué evento habla y llegue a él.
      evento: evento ?? null,
    }
    onEnviar?.(t)
    setEnviado(t)
    setTipo(null)
    setAsunto('')
    setDescripcion('')
  }

  return (
    <>
      <div className="va__ficha-cabecera">
        <div>
          <h2 className="va__ficha-titulo">Soporte</h2>
          <p className="va__ficha-lugar">Cuéntanos qué pasa y lo miramos</p>
        </div>
        <button
          type="button"
          className="va__ficha-cerrar"
          onClick={onCerrar}
          aria-label="Cerrar soporte"
        >
          <i className="bi bi-x-lg" aria-hidden="true" />
        </button>
      </div>

      <div className="va__ficha-cuerpo ev-soporte">
        {/* El acuse de lo que se acaba de enviar. Se queda a la vista: es la
            confirmación que evita que alguien lo reporte otra vez. */}
        {enviado && (
          <p className="ev-soporte__enviado">
            <i className="bi bi-check-circle-fill" aria-hidden="true" />
            <span>
              <strong>Lo recibimos.</strong> «{enviado.subject}» quedó abierto y lo verás
              abajo con su estado.
            </span>
          </p>
        )}

        {/* Qué se está reportando, cuando se llegó desde un evento. Va arriba y no
            como un dato más: es lo que convierte «hay algo raro» en un reporte que
            alguien puede localizar. */}
        {evento && (
          <div className="ev-crear__elegida">
            <span className="ev-crear__elegida-nombre">
              <i className="bi bi-flag-fill" aria-hidden="true" />
              Reportas: {evento.name}
            </span>
            <span className="ev-crear__elegida-dir">
              {evento.location}
              {/* Sin organizador no se dice nada: «organiza sin organizador» se
                  leía como un error de la pantalla. */}
              {evento.organizer?.name && ` · organiza ${evento.organizer.name}`}
            </span>
          </div>
        )}

        <section className="ev-soporte__bloque">
          <p className="ev-perfil__bloque-titulo">¿De qué se trata?</p>
          <div className="ev-soporte__tipos">
            {TIPOS.map((t) => (
              <button
                type="button"
                key={t.clave}
                className={`ev-soporte__tipo${tipo === t.clave ? ' ev-soporte__tipo--puesto' : ''}`}
                aria-pressed={tipo === t.clave}
                onClick={() => setTipo(t.clave)}
              >
                <i className={`bi bi-${t.icono}`} aria-hidden="true" />
                <span>
                  <strong>{t.titulo}</strong>
                  <span className="ev-soporte__tipo-ayuda">{t.ayuda}</span>
                </span>
              </button>
            ))}
          </div>
        </section>

        {tipo && (
          <>
            <label className="ev-punto__campo">
              <span>Asunto</span>
              <input
                type="text"
                value={asunto}
                maxLength={200}
                onChange={(e) => setAsunto(e.target.value)}
                placeholder="En una línea, qué pasa"
              />
            </label>

            <label className="ev-punto__campo">
              <span>Cuéntanos más</span>
              <textarea
                rows={4}
                value={descripcion}
                onChange={(e) => setDescripcion(e.target.value)}
                placeholder="Qué estabas haciendo, qué esperabas y qué pasó."
              />
            </label>
            {/* Lo que hace útil un reporte técnico, dicho donde se escribe y no en
                una guía que nadie abre. */}
            <p className="ev-crear__ayuda">
              Si es algo que no funciona, cuéntanos{' '}
              <strong>qué hiciste justo antes</strong>: es lo que permite reproducirlo, y
              sin eso casi nada se puede arreglar.
            </p>

            <Button variant="accent" icon="send" block disabled={!listo} onClick={enviar}>
              Enviar
            </Button>
            {!listo && (
              <p className="ev-crear__ayuda">
                Falta{' '}
                {faltan.length === 1
                  ? faltan[0]
                  : `${faltan.slice(0, -1).join(', ')} y ${faltan.at(-1)}`}
                .
              </p>
            )}
          </>
        )}

        {/* ----------------------------------------------------- los míos */}

        <section className="ev-soporte__bloque">
          <p className="ev-perfil__bloque-titulo">
            Lo que has reportado
            {tickets.length > 0 && (
              <span className="ev-perfil__cuenta">{tickets.length}</span>
            )}
          </p>

          {tickets.length === 0 ? (
            <p className="ev-resenas__aviso">
              <i className="bi bi-inbox" aria-hidden="true" />
              Todavía no has reportado nada.
            </p>
          ) : (
            <div className="ev-soporte__lista">
              {tickets.map((t) => {
                const estado = estadoDe(t)
                const dias = diasEsperando(t)
                return (
                  <article className="ev-soporte__ticket" key={t.id}>
                    <p className="ev-soporte__ticket-meta">
                      <Badge variant={estado.variante} icon={estado.icono}>
                        {estado.titulo}
                      </Badge>
                      <Badge variant="neutral" icon={tipoDe(t.ticket_type).icono}>
                        {tipoDe(t.ticket_type).titulo}
                      </Badge>
                      <span>{haceCuanto(t.created_at)}</span>
                    </p>
                    <p className="ev-soporte__ticket-asunto">{t.subject}</p>
                    <p className="ev-soporte__ticket-texto">{t.description}</p>
                    {/*
                      Cuánto lleva esperando, dicho. Es lo que convierte «abierto» en
                      información: «abierto» a secas no distingue lo de esta mañana
                      de lo de hace dos semanas, y esa diferencia es justo lo que
                      quiere saber quien pregunta.
                    */}
                    {!t.resolved && dias >= 1 && (
                      <p className="ev-soporte__ticket-espera">
                        Esperando respuesta desde hace {dias}{' '}
                        {dias === 1 ? 'día' : 'días'}
                      </p>
                    )}
                    {t.resolved && t.respuesta && (
                      <p className="ev-soporte__respuesta">
                        <i className="bi bi-reply-fill" aria-hidden="true" />
                        {t.respuesta}
                      </p>
                    )}
                  </article>
                )
              })}
            </div>
          )}
        </section>

        {/*
          Aquí el prototipo decía «no hay backend, lo que envíes se queda en esta
          pantalla». Ya no hace falta: el ticket se guarda de verdad en
          `support_tickets`, y `POST /api/support/` es la ruta que lo hace.

          Lo que sigue sin existir es la **respuesta** del equipo: no hay columna
          donde escribirla, así que `t.respuesta` llega siempre vacía y el bloque
          de arriba no se pinta nunca. Un ticket se puede marcar resuelto —el
          administrador tiene `/resolve` y `/reabrir`—, pero resuelto sin decir
          cómo es media respuesta. Es la siguiente columna que le falta a la tabla.

          La pantalla ya no lo cuenta: decía «todavía no podemos escribirte la
          respuesta», y a quien usa la app no se le dice lo que todavía no hace
          (Daniel, 9 de noviembre de 2026).
        */}
      </div>
    </>
  )
}

export default Soporte
