// Only the public JS API key belongs in the client. The same-origin service
// proxy supplies the security code and must be explicitly enabled.
const key = import.meta.env.VITE_AMAP_JS_KEY?.trim()
export const amapEnabled = Boolean(key && import.meta.env.VITE_AMAP_PROXY === 'on')

export type Position = [number, number]
interface LngLat {
  getLng(): number
  getLat(): number
}
export interface Overlay {
  on(event: 'click', fn: () => void): void
}
export interface AmapView {
  add(overlays: Overlay[]): void
  remove(overlays: Overlay[]): void
  setFitView(overlays: Overlay[], immediate: boolean, padding: number[], maxZoom: number): void
  setCenter(at: Position, immediate: boolean): void
  getZoom(): number
  zoomIn(): void
  zoomOut(): void
  resize(): void
  on(event: string, fn: () => void): void
  destroy(): void
}
export interface AmapSDK {
  Map: new (el: HTMLElement, options: Record<string, unknown>) => AmapView
  Marker: new (options: Record<string, unknown>) => Overlay
  Polyline: new (options: Record<string, unknown>) => Overlay
  convertFrom(
    points: Position[],
    from: 'gps',
    callback: (status: string, result?: { locations?: LngLat[] }) => void,
  ): void
}
declare global {
  interface Window {
    _AMapSecurityConfig?: { serviceHost: string }
    AMap?: AmapSDK
    vistaAmapReady?: () => void
  }
}

let sdk: Promise<AmapSDK> | undefined
export function loadAmap(): Promise<AmapSDK> {
  if (!amapEnabled) return Promise.reject(Error('高德地图尚未配置'))
  if (sdk) return sdk
  sdk = new Promise<AmapSDK>((resolve, reject) => {
    window._AMapSecurityConfig = { serviceHost: location.origin + '/_AMapService' }
    const script = document.createElement('script')
    function finish(api?: AmapSDK) {
      clearTimeout(timeout)
      delete window.vistaAmapReady
      script.onerror = null
      if (typeof api?.Map === 'function' && typeof api.convertFrom === 'function') resolve(api)
      else {
        script.remove()
        reject(Error('高德地图暂时不可用'))
      }
    }
    const timeout = setTimeout(finish, 12000)
    script.async = true
    script.onerror = () => finish()
    window.vistaAmapReady = () => finish(window.AMap)
    script.src =
      'https://webapi.amap.com/maps?v=2.0&key=' + encodeURIComponent(key) + '&callback=vistaAmapReady'
    document.head.appendChild(script)
  }).catch((e) => {
    sdk = undefined
    throw e
  })
  return sdk
}

function convert(api: AmapSDK, points: Position[]): Promise<Position[]> {
  return new Promise((resolve, reject) => {
    const fail = () => reject(Error('未能转换地图坐标'))
    const timer = setTimeout(fail, 9000)
    api.convertFrom(points, 'gps', (status, result) => {
      clearTimeout(timer)
      const list = result?.locations
      if (status !== 'complete' || list?.length !== points.length) return fail()
      try {
        const coords: Position[] = list.map((p) => [p.getLng(), p.getLat()])
        if (coords.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))) return fail()
        resolve(coords)
      } catch {
        fail()
      }
    })
  })
}

/** AMap.convertFrom accepts up to 40 pairs. Scope coordinate reuse to one view. */
export function createProjector(api: AmapSDK) {
  const cache = new Map<string, Position>()
  return async (points: Position[], signal: AbortSignal) => {
    const pending = [
      ...new Map(points.filter((p) => !cache.has(p.join())).map((p) => [p.join(), p])).values(),
    ]
    for (let i = 0; i < pending.length; i += 40) {
      signal.throwIfAborted()
      const batch = pending.slice(i, i + 40)
      const projected = await convert(api, batch)
      signal.throwIfAborted()
      projected.forEach((p, j) => cache.set(batch[j].join(), p))
    }
    return (point: Position) => cache.get(point.join())!
  }
}
