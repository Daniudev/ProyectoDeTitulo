/**
 * Capa de interfaz de Eventus.
 *
 * Punto único de importación:
 *   import { Button, Card, Modal } from '../ui'
 *
 * Los estilos se cargan una vez desde aquí, así ningún componente tiene que
 * acordarse de importar el CSS.
 */
import '../styles/tokens.css'
import './ui.css'

export { default as Badge } from './Badge'
export { default as Button } from './Button'
export { default as Carrusel } from './Carrusel'
export { default as ComoFunciona } from './ComoFunciona'
export { default as EmptyState } from './EmptyState'
export { default as Field } from './Field'
export { default as MenuFlotante } from './MenuFlotante'
export { default as Modal } from './Modal'
export { default as Skeleton, SkeletonTexto } from './Skeleton'
export { default as ThemeToggle } from './ThemeToggle'
export { useTheme } from './useTheme'
export { useSalida } from './useSalida'

export {
  default as Card,
  CardBody,
  CardFooter,
  CardMedia,
  CardMeta,
  CardText,
  CardTitle,
} from './Card'
