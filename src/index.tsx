export { Item } from './Item'
export { Item as default } from './Item'
export type { ItemProps } from './Item'

export const config = {
  defaultScale: 1,
  alignToSurface: false,
  // 1 部屋に何台も置けないようにする（v1 と同じく 1 台だけ）
  singlePlace: true,
}
