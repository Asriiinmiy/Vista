export type Mark = {
  place: string
  visited?: number
  wanted: number
  tracked: number
  starts?: number
  ends?: number
  following: number
  rating?: number
  feedback?: string
  photo?: string
}
export function project(lat: number, lng: number) {
  const y = (Math.min(85, Math.max(-85, lat)) * Math.PI) / 180
  return { x: (lng + 180) / 360, y: (1 - Math.asinh(Math.tan(y)) / Math.PI) / 2 }
}
