import MenuFlotante from '../ui/MenuFlotante'
import { enlaceDeGoogleMaps, enlaceDeWaze, tieneCoordenadas } from './enlaces'
import { LogoGoogleMaps, LogoWaze } from './logos'

/**
 * Llevar a alguien hasta el evento.
 *
 * Se despliega igual que compartir —una hilera de marcas que entran
 * escalonadas— porque es la misma pregunta: «¿con qué app lo abro?». Dos menús
 * con la misma pinta y el mismo gesto son uno solo que aprender.
 *
 * Las marcas están en `logos.jsx` y van en `currentColor`, igual que los glifos
 * de compartir: en la misma hilera, dos logotipos a todo color no conversaban
 * con los de al lado. La silueta es la que distingue una app de otra.
 *
 * **Pide sesión iniciada.** En la lista de la vista de app sale gratis —esa
 * lista no existe sin cuenta—, pero se comprueba igual para que la regla siga
 * valiendo en la ficha, que sí se ve sin entrar. Es también el único sitio que
 * habría que tocar si algún día pasa a ser de suscriptores.
 *
 * Y **pide coordenadas**: sin ellas no se ofrece el botón, en vez de ofrecer
 * uno que no lleve a ninguna parte.
 */

const DESTINOS = [
  { id: 'google', nombre: 'Google Maps', Logo: LogoGoogleMaps, enlace: enlaceDeGoogleMaps },
  { id: 'waze', nombre: 'Waze', Logo: LogoWaze, enlace: enlaceDeWaze },
]

const ComoLlegar = ({ evento, registrado = false, size, texto }) => {
  if (!registrado || !tieneCoordenadas(evento)) return null

  return (
    <MenuFlotante
      icono="signpost-split"
      etiqueta="Cómo llegar"
      texto={texto}
      size={size}
      className={texto ? 'ev-menuf--chip' : undefined}
    >
      {({ cerrar }) => (
        <div className="ev-menuf__fila">
          {/* `<destino.Logo />` en vez de desestructurar el componente: el
              eslint de aquí no lleva el plugin de React, así que no ve que un
              nombre suelto se use dentro del JSX y lo daría por muerto. */}
          {DESTINOS.map((destino, i) => (
            <a
              key={destino.id}
              className="ev-menuf__icono"
              role="menuitem"
              style={{ '--_i': i }}
              href={destino.enlace(evento)}
              target="_blank"
              rel="noreferrer"
              onClick={cerrar}
              aria-label={destino.nombre}
              title={destino.nombre}
            >
              <destino.Logo />
            </a>
          ))}
        </div>
      )}
    </MenuFlotante>
  )
}

export default ComoLlegar
