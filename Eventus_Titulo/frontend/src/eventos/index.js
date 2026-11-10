/**
 * Lo portado de `eventos/` hasta ahora.
 *
 * El barril del prototipo exporta las veinte pantallas de `eventos/`, y aquí
 * solo están las que tienen backend detrás — el criterio de Daniel del 24 de
 * agosto de 2026. Ver `Documentacion/INVENTARIO_PORT_FRONTEND.md` para la tabla
 * completa de qué se porta, qué queda parcial y qué espera backend.
 *
 * El CSS se importa aquí, una sola vez, para que ningún componente tenga que
 * acordarse de hacerlo.
 */
import './eventos.css'

export { default as TarjetaEvento, DetalleEvento, Organizador } from './TarjetaEvento'
export { default as Comentarios } from './Comentarios'
export { default as Resenas } from './Resenas'
export { default as Estrellas } from './Estrellas'
export { puedeResenarse } from './resenar'
export { default as CrearEvento } from './CrearEvento'
export { default as ParaTi } from './ParaTi'
export { default as PanelOrganizador } from './PanelOrganizador'
export { default as CalendarioLugar } from './CalendarioLugar'
export { default as PerfilAsistente } from './PerfilAsistente'
export { default as PerfilOrganizador } from './PerfilOrganizador'
export { default as EvaluacionEvento } from './EvaluacionEvento'
export { aspectosDeResenas } from './aspectos'
export { preguntasRepetidas } from './preguntas'
export { frase as fraseDeBrecha } from './brecha'
export { coincide, paraTi, repartirPromocionados, siNoHayNadaCerca } from './recomendar'
export { distanciaKm } from './geo'
export { default as Guardados } from './Guardados'
export { default as Spots } from './Spots'
export { pedirResenasDeZona, pedirSpots, ESCALAS as ESCALAS_DE_SPOTS, FRANJAS as FRANJAS_DE_SPOTS } from './spots'
export { default as Compartir } from './Compartir'
export { default as ComoLlegar } from './ComoLlegar'
export {
  aforo, cuando, desglose, diaLargo, entrada, haEmpezado, haceCuanto, hora,
  mismoDia, nota as formatoDeNota, rango, yaPaso, aCamposDeFormulario,
} from './formato'
