type Ink = 'light' | 'dark'
interface Patch {
  luminance: number
  texture: number
  color: number[]
}
export function sampler(): {
  capture(image: HTMLImageElement, width: number, height: number): boolean
  sample(box: { x: number; y: number; w: number; h: number }): Patch | null
  clear(): void
}
export function pickInk(luminance: number, previous?: Ink): Ink
export function tintFloor(luminance: number, texture: number, ink: Ink, tint: number): number
export function adapt(patch: Patch, ink: Ink): { density: number; saturate: number }
