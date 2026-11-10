import { useEffect, useMemo, useRef, useState } from 'react'

import Badge from '../ui/Badge'
import Button from '../ui/Button'
import { aCamposDeFormulario, diaLargo } from './formato'
import { buscarDireccion, ESPERA, MINIMO } from './geocodificar'
import { TarjetaEvento } from './TarjetaEvento'

/**
 * Crear un evento. Cuatro pasos, uno a la vez.
 *
 * ------------------------------------------------------------------------
 * El nombre del lugar y su coordenada salen SIEMPRE de la misma fuente
 * ------------------------------------------------------------------------
 * Es la corrección de fondo de esta pantalla. La versión anterior pedía escribir
 * el nombre a mano y elegir el punto moviendo el mapa bajo una retícula, y eso
 * tiene un fallo grave: **«Cómo llegar» entrega la coordenada a Google Maps y a
 * Waze, así que un nombre escrito a mano que no corresponde al punto manda a la
 * gente al sitio equivocado.** Y nada lo detecta, porque los dos datos son válidos
 * por separado.
 *
 * Así que aquí **no se puede escribir un lugar suelto**. Solo hay dos maneras de
 * elegir, y las dos son consistentes por construcción: un lugar que ya está en
 * Eventus —que además tiene coordenada y mete el evento en su calendario— o un
 * resultado de la búsqueda de direcciones.
 *
 * ------------------------------------------------------------------------
 * Cuatro pasos y no un formulario largo
 * ------------------------------------------------------------------------
 * La misma disciplina de «una sola cosa a la vez» que usa el panel. Con el
 * documento de acreditación y las imágenes, de golpe serían nueve campos en una
 * tarjeta de 336 px: una columna que se desplaza sin fin, o sea la página con
 * scroll que este proyecto rechazó.
 *
 * El cuarto paso es **la vista previa**, y no es un adorno: es el doble control
 * antes de publicar. Y se pinta con `TarjetaEvento`, el mismo componente de la
 * lista, así que **no es una maqueta de cómo se verá: es cómo se verá.**
 */

const PASOS = [
  { clave: 'buscar', titulo: 'Dónde' },
  { clave: 'confirmar', titulo: 'Confirma' },
  { clave: 'detalles', titulo: 'Detalles' },
  { clave: 'previa', titulo: 'Revisa' },
]

/* Una sugerencia, venga del catálogo o del mapa. */
const Sugerencia = ({ opcion, onElegir }) => (
  <button type="button" className="ev-crear__sugerencia" onClick={() => onElegir(opcion)}>
    <i
      className={`bi bi-${opcion.fuente === 'catalogo' ? 'calendar-check' : 'geo-alt'}`}
      aria-hidden="true"
    />
    <span className="ev-crear__sugerencia-cuerpo">
      <span className="ev-crear__sugerencia-nombre">{opcion.nombre}</span>
      {opcion.direccion && <span className="ev-crear__sugerencia-dir">{opcion.direccion}</span>}
    </span>
    {/* Cuántos eventos hay ya ahí. Es el argumento para elegir el lugar que ya
        existe en vez de una dirección parecida: el evento entra en su calendario. */}
    {opcion.fuente === 'catalogo' && (
      <span className="ev-crear__sugerencia-cuenta">
        {opcion.cuantos} {opcion.cuantos === 1 ? 'evento' : 'eventos'}
      </span>
    )}
  </button>
)

/**
 * Los tipos de permiso, con el nombre que se lee en la pantalla.
 *
 * Las claves son las del backend (`models/event_document.py`). `otro` existe
 * porque la realidad chilena no cabe en tres casillas —hay corporaciones
 * culturales, comodatos, autorizaciones de Bienes Nacionales— y sin esa salida la
 * gente elegiría el que menos se parece y quien revisa lo leería mal.
 */
const NOMBRE_DEL_TIPO = {
  municipal: 'Certificado de la municipalidad',
  arriendo: 'Contrato de arriendo del recinto',
  junta_de_vecinos: 'Permiso de la junta de vecinos',
  otro: 'Otro documento',
}

/** Un formulario en blanco. Fuera del componente para poder comparar contra él. */
const VACIO = {
  nombre: '',
  descripcion: '',
  categoria: '',
  // Fecha y horas por separado: ver el comentario del bloque «Cuándo».
  dia: '',
  desde: '',
  hasta: '',
  otroDia: false,
  diaFin: '',
  /*
   * Cómo se cobra: `''`, `gratuito`, `fijo` o `rango`. **Empieza sin elegir a
   * propósito**, y por eso es obligatorio: si el valor por defecto fuera
   * «gratuito», publicar sin mirar este bloque dejaría un evento de pago
   * anunciado como gratis, que es el peor error posible de esta pantalla. Que sea
   * gratis tiene que ser algo que alguien afirme.
   */
  cobro: '',
  valor: '',
  valorHasta: '',
  aforo: '',
}

/**
 * De los tres campos del precio de un evento a los tres del formulario.
 *
 * Va aparte de `camposDe` porque tiene una decisión dentro: **de qué forma se
 * cobró**. Los datos guardados son tres —`is_free`, `price_min`, `price_max`— y
 * las formas son tres, pero no se corresponden una a una: un valor fijo se guarda
 * con el mínimo y el máximo iguales, y hay que reconocerlo para no abrir el editor
 * de un evento de $12.000 mostrando un rango «de $12.000 a $12.000».
 */
const cobroDe = (evento) => {
  if (evento.is_free) return { cobro: 'gratuito', valor: '', valorHasta: '' }
  const desde = evento.price_min ?? null
  const hasta = evento.price_max ?? null
  // Sin nada declarado se entra igual que al crear: sin elegir, y obligatorio.
  if (desde == null) return { cobro: '', valor: '', valorHasta: '' }
  if (hasta == null || hasta <= desde) {
    return { cobro: 'fijo', valor: String(desde), valorHasta: '' }
  }
  return { cobro: 'rango', valor: String(desde), valorHasta: String(hasta) }
}

/**
 * De un evento a los campos del formulario. Es **la inversa de `armado`**, y las
 * dos tienen que seguir siendo inversas: si una añade un campo y la otra no,
 * editar un evento lo vacía en silencio por ese lado.
 *
 * Las fechas pasan por `aCamposDeFormulario` y no por `slice`, porque las del
 * catálogo son UTC y los campos son locales. Está explicado allí.
 */
const camposDe = (evento) => {
  const inicio = aCamposDeFormulario(evento.starts_at ?? evento.date)
  const fin = aCamposDeFormulario(evento.ends_at)
  return {
    nombre: evento.name ?? '',
    descripcion: evento.description ?? '',
    categoria: evento.category_id != null ? String(evento.category_id) : '',
    dia: inicio.dia,
    desde: inicio.hora,
    hasta: fin.hora,
    // «Termina otro día» no es un campo guardado: se deduce de que las dos fechas
    // no coincidan. Si se guardara, un evento movido de día podría quedar con la
    // casilla puesta y las dos fechas iguales.
    otroDia: Boolean(fin.dia) && fin.dia !== inicio.dia,
    diaFin: fin.dia,
    ...cobroDe(evento),
    aforo: evento.max_attendees == null ? '' : String(evento.max_attendees),
  }
}

const CrearEvento = ({
  // Los lugares que ya existen, con su coordenada y cuántos eventos tienen.
  lugares = [],
  categorias = [],
  // Quién publica. Solo lo necesita la vista previa, para pintarse igual que en la
  // lista de verdad.
  organizador,
  /*
   * Con qué se entra cuando se llega desde la recomendación de spots:
   * `{ lugar, sello }` si el candidato ya tenía nombre y coordenada, o
   * `{ texto, sello }` si era un «entorno de…» y hay que buscarlo.
   */
  entrada = null,
  /*
   * El evento que se está editando, o `null` para crear uno nuevo.
   *
   * **Es el mismo formulario a propósito.** La app heredada tenía
   * `CreateEventModal` y `EditEventModal` por separado, y es así como dos
   * formularios del mismo dato acaban validando distinto: se arregla un mínimo en
   * uno, nadie se acuerda del otro, y el evento editado admite lo que el creado
   * rechaza. Aquí hay una sola composición (`armado`) y una sola descomposición
   * (`camposDe`).
   *
   * Editar entra directo en «Detalles»: el lugar ya está elegido y hacer buscarlo
   * otra vez sería pedir que se repita una decisión ya tomada. Cambiarlo sigue
   * siendo posible volviendo al paso 1, porque un evento sí se muda de sitio.
   */
  evento = null,
  // Cuánta gente lo guardó. Solo sirve para decir a cuántos avisará un cambio.
  cuantosGuardados = 0,
  onIrAlLugar,
  onLimpiarPin,
  onPublicar,
  onGuardar,
  onCerrar,
  /*
   * Lo que dijo el servidor cuando dijo no, y si hay algo en vuelo.
   *
   * No estaban en el prototipo porque allí no había servidor que pudiera negarse.
   * Aquí hacen falta las dos: el 402 del cupo de eventos activos **lleva el precio
   * dentro**, así que es justo lo que esta persona necesita leer; y sin
   * `guardando` el botón «Enviar a revisión» se puede pulsar dos veces y publicar
   * el evento dos veces.
   */
  aviso = null,
  guardando = false,
  /*
   * El cupo del plan, y cómo comprar un evento más si está lleno.
   *
   * `{ lleno, limite, activos, credito, precio_evento, precio_plan }`, de
   * `GET /api/pagos/cupo`. Se dice **al entrar** y no al pulsar «Enviar a
   * revisión»: enterarse del límite después de rellenar el formulario entero es
   * enterarse tarde, y pagar en medio haría perder lo escrito, porque Webpay es
   * otra página. Así se paga antes y el crédito se gasta al enviar.
   */
  cupo = null,
  onPagarEventoAdicional,
  onVerPlanes,
  pagandoCupo = false,
  /*
   * Las imágenes ya subidas, su cupo y lo que pasa al subir.
   *
   * Vienen de fuera y no se leen aquí porque el cupo depende del plan de la cuenta
   * y de si el evento está promocionado, y eso lo sabe el backend: calcularlo en
   * el cliente sería tener dos copias de la regla de negocio, y se contradirían el
   * día que el precio cambie. `GET /api/events/{id}/imagenes` devuelve el límite
   * junto con la lista, justo para eso.
   */
  imagenes = [],
  limiteDeImagenes = 1,
  subiendoImagen = false,
  avisoDeImagen = null,
  onSubirImagenes,
  onQuitarImagen,
  /*
   * El permiso del lugar. Ver la nota de su bloque: responde una pregunta distinta
   * de la que responde el RUT de la cuenta, y sin él el evento no se puede
   * entregar a revisión.
   */
  documentos = [],
  subiendoDocumento = false,
  avisoDeDocumento = null,
  onSubirDocumento,
  onQuitarDocumento,
}) => {
  const editando = Boolean(evento)
  // Se está corrigiendo algo que el equipo devolvió. Cambia el botón final: al
  // guardar vuelve a la cola, en vez de dejarlo rechazado esperando otro viaje.
  const rechazado = editando && evento.estado === 'rechazado'
  // Sin permiso no hay revisión posible: es la regla de `enviar_a_revision`.
  const hayPermiso = documentos.length > 0

  const [paso, setPaso] = useState(editando ? 'detalles' : 'buscar')
  const [tipoDeDocumento, setTipoDeDocumento] = useState('municipal')
  const [texto, setTexto] = useState(editando ? (evento.location ?? '') : '')
  const [delMapa, setDelMapa] = useState([])
  const [buscando, setBuscando] = useState(false)
  const [fallo, setFallo] = useState(null)
  const [elegida, setElegida] = useState(
    editando
      ? {
          nombre: evento.location ?? '',
          latitude: evento.latitude ?? null,
          longitude: evento.longitude ?? null,
          // Del catálogo porque ya está publicado ahí: es el lugar que la gente
          // ve en la ficha, no una dirección recién buscada.
          fuente: 'catalogo',
        }
      : null,
  )

  const [datos, setDatos] = useState(() => (editando ? camposDe(evento) : VACIO))

  const abortoRef = useRef(null)

  /*
   * La búsqueda, con pausa y cancelando la anterior.
   *
   * Con pausa porque la política de Nominatim pide no usarlo como autocompletado
   * por pulsación de tecla; cancelando porque si no, dos búsquedas seguidas pueden
   * volver desordenadas y la vieja sobrescribe a la nueva. Ese fallo solo aparece
   * con la red lenta, o sea el día de la presentación.
   */
  useEffect(() => {
    const limpio = texto.trim()
    if (limpio.length < MINIMO) {
      setDelMapa([])
      setFallo(null)
      setBuscando(false)
      return undefined
    }

    const reloj = setTimeout(async () => {
      abortoRef.current?.abort()
      const aborto = new AbortController()
      abortoRef.current = aborto
      setBuscando(true)
      setFallo(null)
      try {
        setDelMapa(await buscarDireccion(limpio, { senal: aborto.signal }))
      } catch (e) {
        if (e.name === 'AbortError') return
        // Se dice. Una lista vacía por un fallo de red se lee como «no existe esa
        // dirección», y entonces alguien empieza a probar variantes de algo que
        // sí existe.
        setFallo('No se pudo buscar la dirección. Comprueba la conexión.')
        setDelMapa([])
      } finally {
        setBuscando(false)
      }
    }, ESPERA)

    return () => clearTimeout(reloj)
  }, [texto])

  useEffect(() => () => abortoRef.current?.abort(), [])

  /*
   * Aquí había una limpieza de `URL.revokeObjectURL` al desmontar, para las
   * imágenes y el documento que se elegían como archivo. Se va con ellos: sin
   * `createObjectURL` no hay nada que revocar, y una limpieza que no limpia nada
   * hace pensar que sigue habiendo archivos de por medio.
   */

  /*
   * Llegar desde la recomendación de spots. Con un lugar ya elegido se salta a
   * confirmar: la recomendación **ya dio nombre y coordenada juntos**, así que
   * pedir que se busque otra vez sería hacer repetir una decisión ya tomada.
   *
   * Depende solo del `sello`: el objeto se recrea en cada render de la vista, así
   * que con el objeto entero en las dependencias esto correría en bucle.
   */
  useEffect(() => {
    if (!entrada?.sello) return
    if (entrada.lugar) {
      setElegida(entrada.lugar)
      setTexto(entrada.lugar.nombre)
      setPaso('confirmar')
      onIrAlLugar?.(entrada.lugar)
    } else if (entrada.texto) {
      setTexto(entrada.texto)
      setPaso('buscar')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entrada?.sello])

  const escrito = texto.trim().toLowerCase()
  /* Los del catálogo van primero: elegir uno de ellos es lo que mete el evento en
     el calendario de ese lugar, y eso vale más que una dirección nueva. */
  const delCatalogo =
    escrito.length >= 2
      ? lugares.filter((l) => l.nombre.toLowerCase().includes(escrito)).slice(0, 4)
      : []

  const elegir = (opcion) => {
    setElegida(opcion)
    setDelMapa([])
  }

  const irAlLugar = () => {
    onIrAlLugar?.(elegida)
    setPaso('confirmar')
  }

  const volverABuscar = () => {
    onLimpiarPin?.()
    setElegida(null)
    setPaso('buscar')
  }

  /*
   * El evento tal como quedaría. Se arma aquí y no en la vista previa porque es lo
   * que se manda al publicar: **una sola composición para las dos cosas**, así que
   * lo que se revisa es exactamente lo que se envía.
   */
  const armado = useMemo(() => {
    const cat = categorias.find((c) => String(c.id) === String(datos.categoria)) ?? null
    const inicio = datos.dia && datos.desde ? `${datos.dia}T${datos.desde}` : null
    const diaDeFin = datos.otroDia ? datos.diaFin : datos.dia
    const fin = diaDeFin && datos.hasta ? `${diaDeFin}T${datos.hasta}` : null
    /*
     * El precio, en los tres campos que lee `entrada()`. `Number('') === 0`, así
     * que se pasa por `numero` y no directo: un campo vacío tiene que quedar en
     * `null` —«no declarado»— y no en cero, que es «gratis» dicho por accidente.
     */
    const numero = (v) => (v === '' || Number.isNaN(Number(v)) ? null : Number(v))
    const desde = numero(datos.valor)
    const hasta = numero(datos.valorHasta)
    return {
      // Editando conserva su id: es el mismo evento, no uno nuevo parecido.
      id: evento?.id ?? 'previa',
      name: datos.nombre.trim(),
      description: datos.descripcion.trim(),
      starts_at: inicio,
      ends_at: fin,
      date: inicio,
      location: elegida?.nombre ?? '',
      latitude: elegida?.latitude ?? null,
      longitude: elegida?.longitude ?? null,
      category_id: cat?.id ?? null,
      category: cat,
      organizer: organizador ?? evento?.organizer ?? null,
      // Vacío es «sin límite», no cero. Es la regla de `formato.js` y aquí se
      // respeta al construir, no al pintar.
      max_attendees: datos.aforo === '' ? null : Number(datos.aforo),
      // La gratuidad se afirma; no es la ausencia de un precio. Está explicado en
      // `entrada()`, que es quien lee estos tres campos.
      is_free: datos.cobro === 'gratuito',
      price_min: datos.cobro === 'fijo' || datos.cobro === 'rango' ? desde : null,
      // Con valor fijo el máximo es el mismo mínimo: así hay un solo par de campos
      // que leer y «$12.000» y «de $8.000 a $25.000» no son dos formas distintas
      // de guardar lo mismo.
      price_max: datos.cobro === 'fijo' ? desde : datos.cobro === 'rango' ? hasta : null,
      /*
       * `images` es una lista porque la tarjeta usa un carrusel, y nuestro modelo
       * tiene **una** columna. Se manda la lista con una para que la vista previa
       * sea la tarjeta de verdad, y `image_url` aparte para el backend: son los
       * dos nombres del mismo dato, y el adaptador del mapa hace la misma
       * traducción al revés.
       */
      /*
       * Las imágenes para la vista previa. Salen de las ya subidas, así que la
       * tarjeta del paso 4 enseña las de verdad y no una aproximación.
       *
       * `image_url` **no se manda**: la portada la mantiene el backend al subir y
       * al borrar imágenes, y mandarla desde aquí la pisaría con lo que el
       * formulario creyera recordar. Es el mismo criterio que con el orden.
       */
      images: imagenes.map((i) => i.url),
    }
  }, [datos, elegida, categorias, organizador, evento])

  /*
   * Qué se ha cambiado de lo que la gente ya vio. Solo en edición, y solo lo que
   * de verdad afecta a quien guardó el evento: cuándo es y dónde.
   *
   * Se comparan **los campos del formulario**, no las fechas armadas, y por un
   * motivo concreto: el evento del catálogo trae la fecha en UTC y `armado` la
   * escribe como texto local, así que comparar `starts_at` con `starts_at` daría
   * «cambió la fecha» siempre, en cada guardado, sin que nadie haya tocado nada.
   * `camposDe` deja los dos lados en la misma representación.
   */
  const original = useMemo(() => (evento ? camposDe(evento) : null), [evento])
  const cambiosQueAvisan = useMemo(() => {
    if (!original) return []
    const lista = []
    if (datos.dia !== original.dia) lista.push('el día')
    if (datos.desde !== original.desde) lista.push('la hora de inicio')
    if (datos.hasta !== original.hasta || datos.diaFin !== original.diaFin) {
      lista.push('cuándo termina')
    }
    if ((elegida?.nombre ?? '') !== (evento.location ?? '')) lista.push('el lugar')
    return lista
  }, [original, datos, elegida, evento])

  const avisara = editando && cambiosQueAvisan.length > 0 && cuantosGuardados > 0

  /*
   * Qué falta, como lista y no como booleano. Un botón apagado sin decir por qué
   * es el peor estado de un formulario: se ve que no se puede seguir y no se ve
   * qué hacer.
   */
  const faltan = []
  if (armado.name.length < 5) faltan.push('el nombre (5 caracteres)')
  if (armado.description.length < 20) faltan.push('la descripción (20)')
  if (!datos.dia) faltan.push('el día')
  if (!datos.desde) faltan.push('la hora de inicio')
  if (datos.otroDia && !datos.diaFin) faltan.push('el día de término')
  /*
   * El valor de la entrada. Es obligatorio **y sigue siéndolo al editar**, a
   * diferencia del documento: el documento ya se entregó y se aprobó una vez, pero
   * el precio es un dato del evento que la gente lee para decidir si va, y un
   * evento editado no puede quedarse sin él.
   */
  if (!datos.cobro) {
    faltan.push('el valor de la entrada')
  } else if (datos.cobro === 'fijo' && !(armado.price_min > 0)) {
    faltan.push('cuánto cuesta la entrada')
  } else if (datos.cobro === 'rango') {
    if (!(armado.price_min > 0) || !(armado.price_max > 0)) {
      // En singular, como el resto: la lista se escribe detrás de un «Falta» que
      // no se conjuga, así que un elemento en plural deja «Falta los dos valores».
      faltan.push('el rango de valores de la entrada')
    } else if (armado.price_max <= armado.price_min) {
      // No es un capricho de validación: con el máximo por debajo del mínimo, la
      // tarjeta diría «Desde $25.000» en un evento cuya entrada más barata cuesta
      // ocho mil, y eso espanta a quien sí podía ir.
      faltan.push('un valor máximo mayor que el mínimo')
    }
  }
  /*
   * El documento de acreditación no está en esta lista porque no se pide aquí: la
   * acreditación es de la cuenta y se aprobó una vez. Ver la nota del bloque que
   * se retiró, más abajo.
   */
  const listo = faltan.length === 0

  return (
    <>
      <div className="va__ficha-cabecera">
        <div>
          <h2 className="va__ficha-titulo">{editando ? 'Editar evento' : 'Crear evento'}</h2>
          <p className="va__ficha-lugar">
            {PASOS.map((p, i) => (
              <span
                key={p.clave}
                className={`ev-crear__paso${paso === p.clave ? ' ev-crear__paso--puesto' : ''}`}
              >
                {i + 1}. {p.titulo}
              </span>
            ))}
          </p>
        </div>
        <button
          type="button"
          className="va__ficha-cerrar"
          onClick={() => {
            onLimpiarPin?.()
            onCerrar?.()
          }}
          aria-label="Cancelar"
        >
          <i className="bi bi-x-lg" aria-hidden="true" />
        </button>
      </div>

      <div className="va__ficha-cuerpo ev-crear__cuerpo">
        {/* -------------------------------------------- el cupo, al entrar */}
        {!evento && paso === 'buscar' && cupo?.credito && (
          <p className="ev-resenas__aviso ev-resenas__aviso--curso">
            <i className="bi bi-patch-check" aria-hidden="true" />
            <span>
              Tienes un <strong>evento adicional pagado</strong>: este se publica además
              del gratuito y sale destacado.
            </span>
          </p>
        )}
        {!evento && paso === 'buscar' && cupo?.lleno && !cupo.credito && (
          <div className="ev-crear__cupo" role="alert">
            <p className="ev-resenas__aviso">
              <i className="bi bi-info-circle" aria-hidden="true" />
              <span>
                Tu plan gratuito permite {cupo.limite} evento activo a la vez y ya
                tienes {cupo.activos}. Para publicar otro antes de que termine, paga
                este evento aparte o pasa al plan Productora.
              </span>
            </p>
            <Button
              variant="accent"
              icon="credit-card"
              block
              loading={pagandoCupo}
              onClick={onPagarEventoAdicional}
            >
              Pagar ${cupo.precio_evento?.toLocaleString('es-CL')} por un evento adicional
            </Button>
            {onVerPlanes && (
              <Button variant="outline" icon="tags" block onClick={onVerPlanes}>
                Ver el plan Productora
              </Button>
            )}
          </div>
        )}

        {/* ------------------------------------------------------- 1. buscar */}
        {paso === 'buscar' && (
          <>
            <label className="ev-punto__campo">
              <span>Busca el lugar</span>
              <input
                type="text"
                value={texto}
                onChange={(e) => {
                  setTexto(e.target.value)
                  setElegida(null)
                }}
                placeholder="Parque O’Higgins, Avenida Matta 900…"
                autoComplete="off"
                autoCorrect="off"
              />
            </label>

            <p className="ev-crear__ayuda">
              {/* Se dice por qué no se puede escribir a mano. Sin la explicación,
                  un campo que no acepta texto libre se lee como un campo roto. */}
              El nombre y el punto salen de lo que elijas aquí, no de lo que
              escribas: así el enlace de «Cómo llegar» lleva exactamente al lugar
              del evento.
            </p>

            {elegida ? (
              <div className="ev-crear__elegida">
                <span className="ev-crear__elegida-nombre">
                  <i className="bi bi-check-circle-fill" aria-hidden="true" />
                  {elegida.nombre}
                </span>
                {elegida.direccion && (
                  <span className="ev-crear__elegida-dir">{elegida.direccion}</span>
                )}
                {elegida.fuente === 'catalogo' && (
                  <Badge variant="brand" icon="calendar-check">
                    Ya hay {elegida.cuantos} {elegida.cuantos === 1 ? 'evento' : 'eventos'} aquí
                  </Badge>
                )}
                <button type="button" className="ev-eval__enlace" onClick={() => setElegida(null)}>
                  Elegir otro
                </button>
              </div>
            ) : (
              <>
                {delCatalogo.length > 0 && (
                  <div className="ev-crear__grupo">
                    <p className="ev-perfil__bloque-titulo">Lugares que ya están en Eventus</p>
                    {delCatalogo.map((l) => (
                      <Sugerencia key={l.nombre} opcion={l} onElegir={elegir} />
                    ))}
                  </div>
                )}

                {buscando && (
                  <p className="ev-crear__ayuda">
                    <i className="bi bi-hourglass" aria-hidden="true" />
                    Buscando…
                  </p>
                )}

                {fallo && (
                  <p className="ev-crear__fallo">
                    <i className="bi bi-exclamation-triangle" aria-hidden="true" />
                    {fallo}
                  </p>
                )}

                {delMapa.length > 0 && (
                  <div className="ev-crear__grupo">
                    <p className="ev-perfil__bloque-titulo">
                      Direcciones
                      <span className="ev-perfil__temas-fuente">OpenStreetMap</span>
                    </p>
                    {delMapa.map((o) => (
                      <Sugerencia key={o.id} opcion={o} onElegir={elegir} />
                    ))}
                  </div>
                )}

                {!buscando &&
                  !fallo &&
                  texto.trim().length >= MINIMO &&
                  delMapa.length === 0 &&
                  delCatalogo.length === 0 && (
                    <p className="ev-crear__ayuda">
                      No se encontró nada con eso. Prueba con el nombre del recinto
                      o con la calle y la comuna.
                    </p>
                  )}
              </>
            )}

          </>
        )}

        {/* ---------------------------------------------------- 2. confirmar */}
        {paso === 'confirmar' && elegida && (
          <>
            <p className="ev-crear__ayuda">
              Mira el mapa: el pin marca dónde quedaría tu evento.
            </p>

            <div className="ev-crear__elegida">
              <span className="ev-crear__elegida-nombre">
                <i className="bi bi-geo-alt-fill" aria-hidden="true" />
                {elegida.nombre}
              </span>
              {elegida.direccion && (
                <span className="ev-crear__elegida-dir">{elegida.direccion}</span>
              )}
            </div>
          </>
        )}

        {/* ----------------------------------------------------- 3. detalles */}
        {paso === 'detalles' && elegida && (
          <>
            {/*
              El motivo del rechazo, arriba del todo y en rojo.

              «Mis eventos» ya lo enseña bajo la fila, pero al **entrar** al
              evento desaparecía: quedabas en el formulario que tienes que
              corregir sin lo que hay que corregir. Lo cazó Daniel recorriendo la
              app el 11 de septiembre de 2026.

              Va aquí, al principio de «Detalles», porque es el paso al que se
              entra al editar y es donde están los campos que se van a tocar. Y
              va entero: recortarlo obliga a volver a la lista a leerlo.
            */}
            {editando && evento?.estado === 'rechazado' && evento?.motivo_rechazo && (
              <p className="ev-crear__rechazo" role="alert">
                <i className="bi bi-x-octagon-fill" aria-hidden="true" />
                <span>
                  {/* El mismo rótulo que el distintivo de «Mis eventos», y por el
                      mismo motivo: aquí se llega tanto desde un rechazo de una
                      persona como desde una edición que sacó al evento de lo que
                      su permiso cubría. Ver la nota de `ESTADOS` allí. */}
                  <strong>Sin permiso vigente. Esto es lo que hay que corregir.</strong>
                  <span className="ev-crear__rechazo-motivo">{evento.motivo_rechazo}</span>
                  {/* Lo que hace guardar, y no lo que uno supondría. `update_event`
                      solo devuelve a la cola un evento **publicado** al que se le
                      cambia fecha o lugar; un rechazado se queda rechazado hasta
                      que se pulsa «Enviar a revisión». Decir aquí «al guardar
                      vuelve a la cola» sería mentir sobre el propio arreglo. */}
                  {/* El plazo, cuando lo hay. Lo calcula el servidor a partir de
                      cuándo se resolvió (`Event.plazo_para_corregir`), así que
                      aquí no se repite la cuenta de los 15 días. */}
                  {evento.plazo_para_corregir && (
                    <span className="ev-crear__rechazo-motivo">
                      {evento.plazo_vencido
                        ? 'Se acabó el plazo para corregirlo.'
                        : `Tienes hasta el ${diaLargo(evento.plazo_para_corregir)}.`}
                    </span>
                  )}
                  Al guardar vuelve a la cola de revisión.
                </span>
              </p>
            )}
            <button type="button" className="ev-crear__aceptada" onClick={volverABuscar}>
              <i className="bi bi-geo-alt-fill" aria-hidden="true" />
              <span>
                <strong>{elegida.nombre}</strong>
                <span className="ev-crear__elegida-dir">Cambiar</span>
              </span>
            </button>

            <label className="ev-punto__campo">
              <span>Nombre del evento</span>
              <input
                type="text"
                value={datos.nombre}
                maxLength={200}
                onChange={(e) => setDatos((d) => ({ ...d, nombre: e.target.value }))}
                placeholder="Feria de las pulgas"
              />
            </label>

            <label className="ev-punto__campo">
              <span>Descripción</span>
              <textarea
                rows={3}
                value={datos.descripcion}
                onChange={(e) => setDatos((d) => ({ ...d, descripcion: e.target.value }))}
                placeholder="Qué es, qué se hace y qué hay que saber para venir."
              />
            </label>
            <p className="ev-crear__ayuda">
              {datos.descripcion.trim().length} caracteres · desde 20
            </p>

            <label className="ev-punto__campo">
              <span>Categoría</span>
              <select
                value={datos.categoria}
                onChange={(e) => setDatos((d) => ({ ...d, categoria: e.target.value }))}
              >
                <option value="">Sin categoría</option>
                {categorias.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>

            {/*
              ------------------------------------------------------ cuándo

              **Un día y dos horas, no dos `datetime-local`.**

              Los dos controles de fecha y hora no caben: cada uno pide 207 px de
              ancho mínimo y la caja tiene unos 300, así que el segundo se salía y
              lo recortaba el borde de la tarjeta. Y no es cosa de apretarlos —un
              `1fr` de rejilla **no se encoge por debajo del min-content**, y
              forzarlo dejaría dos controles ilegibles.

              La forma correcta es la que ya usa la aplicación para leer un evento:
              «vie 1 de agosto, 19:30 a 22:00». Un día, una hora de inicio y una de
              término. Tres controles estrechos entran de sobra, y el caso raro
              —que termine otro día— se pide solo cuando alguien lo marca, en vez
              de cobrárselo a todo el mundo en forma de dos campos gigantes.
            */}
            <fieldset className="ev-crear__cuando">
              <legend>Cuándo</legend>

              <label className="ev-punto__campo">
                <span>Día</span>
                <input
                  type="date"
                  value={datos.dia}
                  onChange={(e) => setDatos((d) => ({ ...d, dia: e.target.value }))}
                />
              </label>

              <div className="ev-crear__horas">
                <label className="ev-punto__campo">
                  <span>Desde</span>
                  <input
                    type="time"
                    value={datos.desde}
                    onChange={(e) => setDatos((d) => ({ ...d, desde: e.target.value }))}
                  />
                </label>
                <label className="ev-punto__campo">
                  <span>Hasta</span>
                  <input
                    type="time"
                    value={datos.hasta}
                    onChange={(e) => setDatos((d) => ({ ...d, hasta: e.target.value }))}
                  />
                </label>
              </div>

              <label className="ev-crear__casilla">
                <input
                  type="checkbox"
                  checked={datos.otroDia}
                  onChange={(e) =>
                    setDatos((d) => ({ ...d, otroDia: e.target.checked, diaFin: '' }))
                  }
                />
                <span>Termina otro día</span>
              </label>

              {datos.otroDia && (
                <label className="ev-punto__campo">
                  <span>Día de término</span>
                  <input
                    type="date"
                    value={datos.diaFin}
                    min={datos.dia || undefined}
                    onChange={(e) => setDatos((d) => ({ ...d, diaFin: e.target.value }))}
                  />
                </label>
              )}

              <p className="ev-crear__ayuda">
                Si dejas «hasta» vacío, se cuenta que dura hasta el final del día.
              </p>
            </fieldset>

            {/*
              --------------------------------------------- valor de la entrada

              **Obligatorio, y sin opción marcada de entrada.** Las tres formas
              son excluyentes, así que son radios y no una casilla más un campo:
              con una casilla «es gratis» y un campo al lado, dejar el campo vacío
              sin marcar la casilla es un estado que no significa nada y que hay
              que ir a interpretar en otro sitio. Aquí el estado sin decidir es
              visiblemente «no has elegido» y lo dice la lista de lo que falta.

              Los campos aparecen **debajo de la opción a la que pertenecen**, no
              en un bloque aparte: un par de casillas de precio flotando bajo tres
              radios no dice a cuál de las tres obedecen.
            */}
            <fieldset className="ev-crear__cuando ev-crear__cuando--obligatorio">
              <legend>
                Valor de la entrada
                <Badge variant="warning" icon="asterisk">
                  Obligatorio
                </Badge>
              </legend>

              <div className="ev-crear__opciones" role="radiogroup" aria-label="Valor de la entrada">
                {[
                  ['gratuito', 'Evento gratuito', 'No se cobra por entrar'],
                  ['fijo', 'Valor fijo', 'Una sola entrada, un solo precio'],
                  ['rango', 'Rango de valores', 'Varios tipos de entrada'],
                ].map(([clave, titulo, pie]) => (
                  <label
                    key={clave}
                    className={`ev-crear__opcion${
                      datos.cobro === clave ? ' ev-crear__opcion--puesta' : ''
                    }`}
                  >
                    <input
                      type="radio"
                      name="cobro"
                      value={clave}
                      checked={datos.cobro === clave}
                      onChange={() =>
                        // Se limpian los valores al cambiar de forma: si no, elegir
                        // «gratuito» después de escribir $12.000 dejaría el número
                        // guardado y volvería solo al pulsar «Valor fijo», que es
                        // exactamente el tipo de dato fantasma que nadie revisa.
                        setDatos((d) => ({ ...d, cobro: clave, valor: '', valorHasta: '' }))
                      }
                    />
                    <span className="ev-crear__opcion-cuerpo">
                      <span className="ev-crear__opcion-titulo">{titulo}</span>
                      <span className="ev-crear__opcion-pie">{pie}</span>
                    </span>
                  </label>
                ))}
              </div>

              {datos.cobro === 'fijo' && (
                <label className="ev-punto__campo">
                  <span>Valor</span>
                  <input
                    type="number"
                    min="1"
                    step="500"
                    value={datos.valor}
                    onChange={(e) => setDatos((d) => ({ ...d, valor: e.target.value }))}
                    placeholder="12000"
                  />
                </label>
              )}

              {datos.cobro === 'rango' && (
                // La misma rejilla que las horas, y por lo mismo: `minmax(0, 1fr)`
                // en vez de `1fr`, o los dos campos piden su min-content y el
                // segundo se sale por el borde de la tarjeta.
                <div className="ev-crear__horas">
                  {/*
                    «Valor mínimo» y «Valor máximo», y **no «Desde» y «Hasta»**:
                    esos dos nombres ya están cogidos doce líneas más arriba por
                    las horas del evento. Dos campos que se llaman igual en el
                    mismo formulario se confunden al leer y son indistinguibles
                    para un lector de pantalla, que anuncia «Desde, campo de
                    texto» las dos veces.
                  */}
                  <label className="ev-punto__campo">
                    <span>Valor mínimo</span>
                    <input
                      type="number"
                      min="1"
                      step="500"
                      value={datos.valor}
                      onChange={(e) => setDatos((d) => ({ ...d, valor: e.target.value }))}
                      placeholder="8000"
                    />
                  </label>
                  <label className="ev-punto__campo">
                    <span>Valor máximo</span>
                    <input
                      type="number"
                      min="1"
                      step="500"
                      value={datos.valorHasta}
                      onChange={(e) => setDatos((d) => ({ ...d, valorHasta: e.target.value }))}
                      placeholder="25000"
                    />
                  </label>
                </div>
              )}

              <p className="ev-crear__ayuda">
                <i className="bi bi-info-circle" aria-hidden="true" />
                En pesos chilenos. Eventus no vende entradas: este valor es el que verá
                la gente para decidir si va.
              </p>
            </fieldset>

            <label className="ev-punto__campo">
              <span>Aforo</span>
              <input
                type="number"
                min="1"
                value={datos.aforo}
                onChange={(e) => setDatos((d) => ({ ...d, aforo: e.target.value }))}
                placeholder="Sin límite"
              />
            </label>
            <p className="ev-crear__ayuda">
              Vacío significa <strong>sin límite de público</strong>, no cero.
            </p>

            {/* ------------------------------------------------ imágenes */}
            <fieldset className="ev-crear__cuando">
              <legend>
                Imágenes
                {limiteDeImagenes > 1 ? (
                  <Badge variant="brand" icon="megaphone">
                    {limiteDeImagenes} por promocionar
                  </Badge>
                ) : null}
              </legend>

              {/*
                Se eligen aquí, también al crear. Y hasta el 11 de septiembre de
                2026 no se podía.
                ------------------------------------------------------------------
                El motivo técnico es real: una imagen se sube contra
                `POST /api/events/{id}/imagenes`, así que hasta que el evento
                exista no hay `id`. La conclusión que se sacó de ahí —«al crear se
                dice, al editar se sube»— era la equivocada, y la pagó el flujo:
                creabas, salías, volvías a entrar a adjuntar, e ibas a «Mis
                eventos» a pulsar «Enviar a revisión». Tres viajes para publicar
                una cosa. Daniel lo llamó engorroso recorriendo la app y tenía
                razón.

                Ahora los archivos **esperan en memoria** y viajan al pulsar
                «Enviar a revisión», que hace las tres llamadas seguidas. El
                argumento que había en contra —que el fallo de la segunda dejaría
                un evento publicado sin sus imágenes— no se sostiene con la cola
                de revisión de por medio. Y si algo se cae a mitad, el evento a
                medio crear se deshace y el formulario se queda con lo escrito y
                el motivo: no queda ningún borrador esperando en «Mis eventos».

                Quien abandona el formulario no crea nada. Ese era el otro coste, y
                así no existe.
              */}
              <>
                  {imagenes.length > 0 && (
                    <div className="ev-crear__miniaturas">
                      {imagenes.map((im, indice) => (
                        <div className="ev-crear__miniatura" key={im.id}>
                          <img src={im.url} alt="" draggable={false} />
                          {/* La primera es la portada, y se dice: si no, el orden
                              en el que alguien eligió los archivos decide su
                              portada sin que lo sepa. */}
                          {indice === 0 && <span className="ev-crear__portada">Portada</span>}
                          <button
                            type="button"
                            className="ev-crear__quitar"
                            onClick={() => onQuitarImagen?.(im)}
                            aria-label="Quitar esta imagen"
                          >
                            <i className="bi bi-x" aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {imagenes.length < limiteDeImagenes ? (
                    <label className="ev-crear__soltar">
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/avif"
                        multiple
                        onChange={(e) => {
                          onSubirImagenes?.(e.target.files)
                          // Se limpia para que elegir el mismo archivo dos veces
                          // vuelva a disparar el `change`.
                          e.target.value = ''
                        }}
                      />
                      <i className="bi bi-images" aria-hidden="true" />
                      <span>
                        {subiendoImagen ? 'Subiendo…' : 'Añadir imágenes'}
                        <span className="ev-crear__elegida-dir">
                          {imagenes.length} de {limiteDeImagenes}
                          {limiteDeImagenes > 1 ? ' · con dos o más se pasan en carrusel' : ''}
                        </span>
                      </span>
                    </label>
                  ) : (
                    /*
                      Lleno. Se dice **qué se gana** y no solo que no cabe más: un
                      límite sin salida es un muro, y con la salida escrita es una
                      decisión. Y solo cuando el límite es 1, porque en 5 ya no hay
                      nada que vender.
                    */
                    <p className="ev-crear__ayuda">
                      <i className="bi bi-info-circle" aria-hidden="true" />
                      {limiteDeImagenes === 1
                        ? 'Una imagen con el plan gratuito. Promocionar este evento sube el límite a cinco.'
                        : `Llegaste a ${limiteDeImagenes}, que es el máximo.`}
                    </p>
                  )}

                  {avisoDeImagen && (
                    <p className="ev-resenas__aviso" role="alert">
                      <i className="bi bi-exclamation-triangle" aria-hidden="true" />
                      <span>{avisoDeImagen}</span>
                    </p>
                  )}

                  <p className="ev-crear__ayuda">
                    JPG, PNG, WebP o AVIF, hasta 4 MB cada una. La primera es la que
                    se ve en la lista y en el mapa.
                  </p>
                </>
            </fieldset>

            {/* ------------------------------------------- el permiso del lugar */}
            {/*
              El permiso vuelve, y con la razón corregida.
              ------------------------------------------------------------------
              Lo quité al portar el formulario diciendo que «la acreditación es de
              la cuenta y ya se aprobó». Estaba equivocado, y Daniel lo señaló:
              **son dos validaciones distintas que responden preguntas distintas.**

              El RUT y los antecedentes de la cuenta responden «¿esta persona o
              empresa existe legalmente?». Esto responde «¿puede hacer **este**
              evento en **ese** lugar?», y esa no la contesta un RUT: la contesta
              el contrato de arriendo del recinto, el certificado de la
              municipalidad, o el permiso de la junta de vecinos si el evento es
              gratuito.

              Sin ella, un organizador acreditado puede anunciar un evento donde se
              le antoje — y el daño no es abstracto: alguien va, no hay nada, y el
              riesgo lo corrió quien confió en la plataforma.
            */}
            <fieldset
              className={`ev-crear__cuando${editando ? '' : ' ev-crear__cuando--obligatorio'}`}
            >
              <legend>
                Permiso del lugar
                {documentos.length > 0 ? (
                  <Badge variant="success" icon="check-lg">
                    {documentos.length}
                    {documentos.length === 1 ? ' adjunto' : ' adjuntos'}
                  </Badge>
                ) : (
                  <Badge variant="warning" icon="asterisk">
                    Obligatorio
                  </Badge>
                )}
              </legend>

              <p className="ev-crear__ayuda">
                El contrato de arriendo del recinto, el certificado de la
                municipalidad, o el permiso de la junta de vecinos si el evento es
                gratuito. Es lo que se revisa antes de publicar, y es lo que evita
                que se anuncien eventos que no van a ocurrir.
              </p>

              {/* Igual que las imágenes: se elige aquí y viaja al enviar. */}
              <>
                  {documentos.map((doc) => (
                    <div className="ev-crear__documento" key={doc.id}>
                      <i className="bi bi-file-earmark-check-fill" aria-hidden="true" />
                      <span className="ev-crear__sugerencia-cuerpo">
                        <span className="ev-crear__sugerencia-nombre">
                          {doc.nombre_original}
                        </span>
                        <span className="ev-crear__elegida-dir">
                          {NOMBRE_DEL_TIPO[doc.tipo] ?? doc.tipo}
                        </span>
                      </span>
                      <button
                        type="button"
                        className="ev-crear__quitar"
                        onClick={() => onQuitarDocumento?.(doc)}
                        aria-label={`Quitar ${doc.nombre_original}`}
                      >
                        <i className="bi bi-x" aria-hidden="true" />
                      </button>
                    </div>
                  ))}

                  {/* El tipo se declara y no se deduce del archivo: un PDF no dice
                      si es un contrato o un certificado municipal, y quien revisa
                      la cola necesita saberlo antes de abrirlo. */}
                  <label className="ev-punto__campo">
                    <span>Qué documento es</span>
                    <select
                      value={tipoDeDocumento}
                      onChange={(e) => setTipoDeDocumento(e.target.value)}
                    >
                      {Object.entries(NOMBRE_DEL_TIPO).map(([clave, nombre]) => (
                        <option key={clave} value={clave}>
                          {nombre}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="ev-crear__soltar ev-crear__soltar--pide">
                    <input
                      type="file"
                      accept="application/pdf,image/jpeg,image/png,image/webp,image/avif"
                      onChange={(e) => {
                        onSubirDocumento?.(e.target.files?.[0], tipoDeDocumento)
                        e.target.value = ''
                      }}
                    />
                    <i className="bi bi-file-earmark-arrow-up" aria-hidden="true" />
                    <span>
                      {subiendoDocumento ? 'Subiendo…' : 'Subir el documento'}
                      <span className="ev-crear__elegida-dir">
                        PDF o imagen, hasta 4 MB
                      </span>
                    </span>
                  </label>

                  {avisoDeDocumento && (
                    <p className="ev-resenas__aviso" role="alert">
                      <i className="bi bi-exclamation-triangle" aria-hidden="true" />
                      <span>{avisoDeDocumento}</span>
                    </p>
                  )}
                </>
            </fieldset>

          </>
        )}

        {/* ------------------------------------------------------- 4. previa */}
        {paso === 'previa' && (
          <>
            <p className="ev-crear__ayuda">
              <i className="bi bi-eye" aria-hidden="true" />
              Así se verá en la lista y en el mapa. Es la tarjeta de verdad, no un
              boceto.
            </p>

            {/*
              La misma `TarjetaEvento` de la lista. Reusarla y no dibujar una
              aproximación es el punto entero de este paso: una vista previa que se
              parece a la tarjeta pero no lo es esconde justo los problemas que
              venía a enseñar —un nombre que se corta, una imagen mal recortada, un
              aforo que se lee raro—.
            */}
            <div className="ev-crear__previa">
              <TarjetaEvento evento={armado} registrado />
            </div>

            <div className="ev-crear__repaso">
              <p className="ev-perfil__bloque-titulo">
                {editando ? 'Lo que se guarda' : 'Lo que se envía'}
              </p>
              <ul>
                <li>
                  <span>Lugar</span>
                  <strong>{elegida?.nombre}</strong>
                </li>
                <li>
                  <span>Imágenes</span>
                  <strong>
                    {imagenes.length === 0
                      ? 'ninguna todavía'
                      : `${imagenes.length} de ${limiteDeImagenes}`}
                  </strong>
                </li>
                <li>
                  <span>Permiso del lugar</span>
                  <strong>
                    {documentos.length === 0
                      ? 'falta adjuntarlo'
                      : `${documentos.length} adjunto${documentos.length === 1 ? '' : 's'}`}
                  </strong>
                </li>
              </ul>
            </div>

            {/*
              Lo que va a pasar, **dicho antes de pulsar y no después**. Es lo que
              evita la pregunta «¿por qué no se ve mi evento?» al día siguiente.

              No hay borradores, y es decisión de Daniel (9 de noviembre de 2026):
              crear un evento **es** entregarlo a revisión. Lo que hay antes de
              enviar es esta vista previa, que es la tarjeta de verdad. El texto
              anterior prometía guardarlo como borrador y adjuntar el permiso
              después, pero sin permiso el botón no se deja pulsar: prometía un
              camino que la pantalla no ofrecía.
            */}
            <p className="ev-crear__plazo">
              <i className="bi bi-clock-history" aria-hidden="true" />
              {editando ? (
                <span>
                  <strong>Los cambios se guardan al momento.</strong> Pero cambiar la{' '}
                  <strong>fecha</strong> o el <strong>lugar</strong> devuelve el
                  evento a revisión: el permiso que aprobamos era para ese lugar y
                  esa fecha, así que deja de cubrirlo. Corregir el texto, el precio
                  o el aforo no lo mueve del mapa.
                </span>
              ) : (
                <span>
                  <strong>Al enviarlo pasa a revisión.</strong> El equipo de Eventus
                  revisa el permiso del lugar y te responde entre 2 y 5 días hábiles.
                  Mientras tanto lo verás en «Mis eventos» como «En revisión», y no
                  sale en el mapa hasta que se apruebe.
                </span>
              )}
            </p>
          </>
        )}
      </div>

      {/*
        ------------------------------------------------------------------ el pie

        La acción principal vive **fuera del cuerpo desplazable**, así que siempre
        está a la vista. Antes iba dentro y se subía con el resto del contenido: al
        añadir imágenes el formulario crece y el botón que cierra el paso se iba
        fuera de pantalla, que es justo cuando hace falta.

        Y lo que falta va **junto al botón apagado** y no al final del formulario:
        un botón que no se puede pulsar y cuya razón está trescientos píxeles más
        arriba es un botón mudo.
      */}
      <div className="ev-crear__pie">
        {paso === 'buscar' && (
          <Button variant="accent" icon="arrow-right" block disabled={!elegida} onClick={irAlLugar}>
            Ir a la ubicación
          </Button>
        )}

        {paso === 'confirmar' && (
          <div className="ev-crear__acciones">
            <Button variant="ghost" icon="arrow-left" onClick={volverABuscar}>
              Buscar otro
            </Button>
            <Button variant="accent" icon="check-lg" onClick={() => setPaso('detalles')}>
              Aceptar ubicación
            </Button>
          </div>
        )}

        {paso === 'detalles' && (
          <>
            {!listo && (
              <p className="ev-crear__ayuda">
                Falta {faltan.length === 1 ? faltan[0] : `${faltan.slice(0, -1).join(', ')} y ${faltan.at(-1)}`}.
              </p>
            )}
            <Button
              variant="accent"
              icon="eye"
              block
              disabled={!listo}
              onClick={() => setPaso('previa')}
            >
              {editando ? 'Revisar los cambios' : 'Revisar antes de enviar'}
            </Button>
          </>
        )}

        {paso === 'previa' && (
          <>
            {/*
              El aviso va **antes** de guardar y no después, que es lo único que lo
              hace un aviso: cambiar el día de algo que doce personas apuntaron en su
              calendario es una decisión, y quien la toma tiene derecho a saber que
              va a sonar un teléfono ajeno. Se dice a cuántos y por qué.
            */}
            {avisara && (
              <p className="ev-crear__ayuda ev-crear__ayuda--avisa">
                <i className="bi bi-megaphone" aria-hidden="true" />
                <span>
                  Has cambiado{' '}
                  {cambiosQueAvisan.length === 1
                    ? cambiosQueAvisan[0]
                    : `${cambiosQueAvisan.slice(0, -1).join(', ')} y ${cambiosQueAvisan.at(-1)}`}
                  . Al guardar avisamos a las{' '}
                  <strong>
                    {cuantosGuardados}{' '}
                    {cuantosGuardados === 1 ? 'persona' : 'personas'}
                  </strong>{' '}
                  que lo guardaron.
                </span>
              </p>
            )}

            {/*
              El rechazo del servidor, escrito aquí y no en consola. El 402 del
              cupo de eventos activos lleva el precio dentro: es justo lo que esta
              persona necesita leer, y es el momento en que lo necesita.
            */}
            {aviso && (
              <p className="ev-resenas__aviso" role="alert">
                <i className="bi bi-exclamation-triangle" aria-hidden="true" />
                <span>{aviso}</span>
              </p>
            )}

            {/*
              El botón está apagado sin permiso, y se dice por qué **aquí** y no
              con un 400 al pulsar. `enviar_a_revision` lo exige en el servidor y
              esa es la regla de verdad; esto solo evita el viaje de ida y vuelta
              para enterarse. Que la razón sea la misma frase en los dos sitios no
              es casualidad: si algún día cambia, cambia en el servidor y aquí se
              nota que sobra.
            */}
            {!editando && !hayPermiso && (
              <p className="ev-crear__ayuda">
                <i className="bi bi-paperclip" aria-hidden="true" />
                Falta el permiso del recinto, en «Detalles». Es lo que se revisa, así
                que sin él no se puede enviar.
              </p>
            )}

            <div className="ev-crear__acciones">
              <Button variant="ghost" icon="arrow-left" onClick={() => setPaso('detalles')}>
                Volver a editar
              </Button>
              {editando ? (
                <Button
                  variant="accent"
                  icon={rechazado ? 'send' : 'check-lg'}
                  loading={guardando}
                  disabled={guardando}
                  onClick={() =>
                    onGuardar?.({
                      evento: armado,
                      cambios: cambiosQueAvisan,
                      avisara,
                      // Un rechazado corregido vuelve solo a la cola. Antes había
                      // que ir a «Mis eventos» a reenviarlo, y era el mismo viaje
                      // de más que sufría la creación.
                      reenviar: rechazado,
                    })
                  }
                >
                  {rechazado ? 'Guardar y enviar a revisión' : 'Guardar cambios'}
                </Button>
              ) : (
                <Button
                  variant="accent"
                  icon="send"
                  loading={guardando}
                  disabled={guardando || !hayPermiso}
                  onClick={() => onPublicar?.({ evento: armado })}
                >
                  Enviar a revisión
                </Button>
              )}
            </div>
          </>
        )}
      </div>
    </>
  )
}

export default CrearEvento
