/**
 * Envoltura del mapa portado: carga diferida y frontera de error.
 *
 * Existe por dos problemas que aparecieron al montar el port, y los dos son de
 * la clase «el interruptor no aislaba lo que decía aislar».
 *
 * ------------------------------------------------------------------------
 * 1. El interruptor no aislaba el port
 * ------------------------------------------------------------------------
 * `App.jsx` importaba `MapaEventos` sin condición, así que su módulo y sus 741
 * líneas de `mapa.css` se cargaban **siempre**, con el interruptor apagado
 * incluido. Un fallo del port podía tumbar la app entera aunque nadie hubiera
 * pedido el mapa nuevo, que es exactamente lo que un interruptor de comparación
 * tiene que impedir.
 *
 * Con `lazy()`, nada del port —ni JavaScript ni CSS— entra en la página hasta
 * que se pulsa el interruptor. Con él apagado, la app es byte a byte la que
 * funcionaba antes.
 *
 * ------------------------------------------------------------------------
 * 2. Una excepción en React deja la página en blanco, sin decir nada
 * ------------------------------------------------------------------------
 * Un error al montar un componente desmonta todo el árbol y deja el `<div id=
 * "root">` vacío. El motivo solo se ve en la consola del navegador, y eso
 * convierte cualquier diagnóstico en «ábrelo y cópiame lo que dice».
 *
 * La frontera de error de abajo **pinta el error en la pantalla**: mensaje, y la
 * pila si se despliega. Es lo que permite diagnosticar el port mirando la app en
 * vez de la consola, y por eso se queda incluso después de retirar el mapa
 * viejo.
 */
import { Component, Suspense, lazy } from 'react'

// El CSS del sistema de diseño viaja **dentro** de este import diferido, no en
// `App.jsx`: si estuviera arriba, volvería a cargarse siempre y el aislamiento
// del punto 1 sería falso.
const MapaEventos = lazy(() => import('./cargaPortado'))

class FronteraDeError extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null, info: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    this.setState({ error, info })
    // También a la consola, para quien sí la tenga abierta.
    console.error('[mapa portado] falló al montar:', error, info)
  }

  render() {
    const { error, info } = this.state
    if (!error) return this.props.children

    return (
      <div
        style={{
          position: 'fixed', inset: 0, zIndex: 4000, overflow: 'auto',
          padding: '24px', background: '#fff', color: '#111',
          font: '13px/1.5 ui-monospace, monospace',
        }}
      >
        <h2 style={{ font: '600 16px/1.3 system-ui, sans-serif', margin: '0 0 4px' }}>
          El mapa portado falló al montar
        </h2>
        <p style={{ font: '13px/1.5 system-ui, sans-serif', color: '#555', margin: '0 0 16px' }}>
          La app sigue funcionando: vuelve a pulsar el interruptor de abajo a la
          izquierda para usar el mapa actual.
        </p>
        <pre style={{ whiteSpace: 'pre-wrap', background: '#f6f6f6', padding: 12, borderRadius: 6 }}>
          {String(error?.message ?? error)}
        </pre>
        {error?.stack && (
          <details style={{ marginTop: 12 }}>
            <summary style={{ cursor: 'pointer' }}>Pila</summary>
            <pre style={{ whiteSpace: 'pre-wrap', fontSize: 11, color: '#444' }}>{error.stack}</pre>
          </details>
        )}
        {info?.componentStack && (
          <details style={{ marginTop: 8 }}>
            <summary style={{ cursor: 'pointer' }}>Árbol de componentes</summary>
            <pre style={{ whiteSpace: 'pre-wrap', fontSize: 11, color: '#444' }}>
              {info.componentStack}
            </pre>
          </details>
        )}
      </div>
    )
  }
}

export default function MapaPortado(props) {
  return (
    <FronteraDeError>
      <Suspense fallback={<div style={{ padding: 24 }}>Cargando el mapa portado…</div>}>
        <MapaEventos {...props} />
      </Suspense>
    </FronteraDeError>
  )
}
