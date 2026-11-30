export { Item } from './Item'
export { Item as default } from './Item'
export type { ItemProps } from './Item'

export const config = {
  defaultScale: 1,
  alignToSurface: false,
  // 看板ごとに別のゾーンを作れるので、何台でも置ける
  singlePlace: false,
}
