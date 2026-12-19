import type { Place, TripItem } from './model'
import { minute } from './clock'
import { booked, ride, hotel } from './travel'

export const modes = ['步行', '骑行', '驾车', '打车', '地铁', '公交', '其他'] as const
export type Mode = (typeof modes)[number]
export type Transfer = {
  mode: Mode
  from: string
  start: string
  finish: string
  minutes?: number
  buffer?: number
  alternative?: number
}
export type Road = {
  mode: Mode
  minutes: number
  meters: number
  points: [number, number][]
  /** Continuous sections from a provider with gaps between transfer legs. */
  sections?: [number, number][][]
  offset: number
  /** Yuan. A missing quote is distinct from a free trip. */
  fare?: number
  fareNote?: string
  source?: string
  details?: string[]
  /** Wait is already included in minutes. */
  wait?: number
  /** The supplied path is GCJ-02 rather than WGS84. */
  gcj?: boolean
}

export type TaxiTariff = {
  label: string
  start: number
  includedKm: number
  perKm: number
  afterKm?: number
  extraPerKm?: number
  source?: string
}
// Hangzhou's posted ordinary daytime meter, excluding Lin'an. Variable supplements
// and slow-traffic charges cannot be inferred from a road length and duration.
export const hangzhouTaxi: TaxiTariff = {
  label: '杭州市区日间巡游出租车（不含临安）',
  start: 13,
  includedKm: 3,
  perKm: 2.5,
  afterKm: 10,
  extraPerKm: 1.25,
  source: 'https://zfgb.hangzhou.gov.cn/11/105220253/t121220253054/519507.shtml',
}

const nonnegative = (value?: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0
const yuan = (value: number) => Math.round(value * 100) / 100

function validateCar(road: Road) {
  if (road.mode !== '驾车' || !nonnegative(road.meters) || !nonnegative(road.minutes))
    throw Error('需要有效的驾车路径和用时')
}

export function drivingRoad(road: Road, costs: { yuanPerKm?: number; tolls?: number }): Road {
  validateCar(road)
  const { yuanPerKm, tolls } = costs
  if (!nonnegative(yuanPerKm) || (tolls != null && !nonnegative(tolls)))
    return { ...road, fare: undefined, fareNote: '请核对每公里能耗费用和通行费' }
  const fare = yuan((road.meters / 1000) * yuanPerKm + (tolls ?? 0))
  return {
    ...road,
    fare,
    fareNote:
      '按每公里 ¥' +
      yuanPerKm +
      (tolls == null ? '，未计通行费' : '，含通行费 ¥' + tolls) +
      '，未计停车费',
  }
}

function taxiMeter(km: number, t: TaxiTariff) {
  if (![t.start, t.includedKm, t.perKm].every(nonnegative) || !km) return
  let total = t.start + Math.max(0, km - t.includedKm) * t.perKm
  if (t.afterKm != null || t.extraPerKm != null) {
    if (!nonnegative(t.afterKm) || !nonnegative(t.extraPerKm) || t.afterKm < t.includedKm) return
    total += Math.max(0, km - t.afterKm) * t.extraPerKm
  }
  return Math.round(total)
}

export function taxiRoad(
  road: Road,
  { wait, quotedFare, tariff }: { wait: number; quotedFare?: number; tariff?: TaxiTariff },
): Road {
  validateCar(road)
  if (!nonnegative(wait)) throw Error('请填写预计等车分钟')
  const quoted = nonnegative(quotedFare) && quotedFare > 0
  const fare = quoted ? yuan(quotedFare) : tariff && taxiMeter(road.meters / 1000, tariff)
  return {
    ...road,
    mode: '打车',
    minutes: Math.ceil(wait + road.minutes),
    wait,
    fare,
    details: ['预计等车 ' + wait + ' 分钟', '行车 ' + road.minutes + ' 分钟', ...(road.details || [])],
    fareNote: quoted
      ? '地图服务预估车费，实际费用以订单为准'
      : tariff && fare != null
        ? tariff.label + '里程估算，未计低速、夜间、节假日、通行及附加费'
        : '暂无适用费率或平台报价',
  }
}

type MetroTimes = { walk?: number; wait?: number; ride?: number; transfer?: number }
export function metroMinutes({ walk, wait, ride, transfer }: MetroTimes): number | undefined {
  if (
    !nonnegative(walk) ||
    !nonnegative(wait) ||
    !nonnegative(ride) ||
    ride === 0 ||
    !nonnegative(transfer)
  )
    return
  return Math.ceil(walk + wait + ride + transfer)
}
export function metroRoad(
  input: MetroTimes & {
    meters: number
    points: Road['points']
    sections?: Road['sections']
    offset?: number
    source: string
    fare?: number
    fareNote?: string
    details?: string[]
    gcj?: boolean
    minutes?: number
  },
): Road {
  const { meters, points, offset = 0, source, fare, gcj, walk, wait, ride, transfer } = input
  const minutes = input.minutes ?? metroMinutes(input)
  if (
    !nonnegative(minutes) ||
    minutes === 0 ||
    !nonnegative(meters) ||
    !nonnegative(offset) ||
    !source.trim()
  )
    throw Error('缺少地铁线路或完整用时')
  const details =
    input.minutes != null
      ? input.details
      : [
          '步行 ' + walk + ' 分钟',
          '候车 ' + wait + ' 分钟',
          '乘车 ' + ride + ' 分钟',
          '换乘 ' + transfer + ' 分钟',
          ...(input.details || []),
        ]
  return {
    mode: '地铁',
    minutes: Math.ceil(minutes),
    meters,
    points,
    sections: input.sections,
    offset,
    source,
    gcj,
    details,
    wait: nonnegative(wait) ? wait : undefined,
    fare: nonnegative(fare) ? yuan(fare) : undefined,
    fareNote: input.fareNote || (nonnegative(fare) ? '每人票价参考' : '暂无票价数据'),
  }
}
export type Stage = {
  item: TripItem
  arrival?: number
  departure?: number
  slack?: number
  stay?: number
  fixed: boolean
  unknown: boolean
  leg?: Transfer
  road?: Road
  minutes?: number
  missed?: boolean
}
export function segment(a: TripItem, b: TripItem): Transfer {
  const old = b.transfer
  if (old && old.from === a.id && old.start === (a.place || '') && old.finish === (b.place || ''))
    return { ...old }
  return { from: a.id, start: a.place || '', finish: b.place || '', mode: '步行' }
}
// Preserve absolute instants through zone changes. An unknown leg cannot prove punctuality.
export function schedule(
  stops: TripItem[],
  roads: Record<string, Road[]>,
  legs: Record<string, Transfer> = {},
): Stage[] {
  const result: Stage[] = []
  for (const [i, item] of stops.entries()) {
    const prev = result[i - 1]
    const leg = prev ? validLeg(prev.item, item, legs) : undefined
    const choices = leg ? roads[routeKey(leg)] : undefined
    const selected = choices?.[leg?.alternative ?? 0] ?? choices?.[0]
    const road = leg?.minutes == null && selected?.mode === leg?.mode ? selected : undefined
    result.push(stage(item, prev, leg, road))
  }
  return result
}
function validLeg(a: TripItem, b: TripItem, legs: Legs) {
  const draft = legs[b.id]
  return draft &&
    draft.from === a.id &&
    draft.start === (a.place || '') &&
    draft.finish === (b.place || '')
    ? draft
    : segment(a, b)
}
function stage(item: TripItem, prev?: Stage, leg?: Transfer, road?: Road): Stage {
  const fixed = booked(item) || item.locked || item.status === '已订'
  const minutes = leg?.minutes ?? road?.minutes
  const arrival = !prev
    ? item.start
    : prev.departure != null && minutes != null
      ? prev.departure + (minutes + (leg?.buffer || 0)) * minute
      : undefined
  const deadline = item.meetAt ?? item.start
  const slack =
    arrival != null && deadline != null && prev ? Math.floor((deadline - arrival) / minute) : undefined
  const stay =
    item.start != null && item.end != null
      ? Math.ceil((item.end - item.start) / minute)
      : item.stayMinutes
  const start = arrival == null ? item.start : Math.max(arrival, item.start ?? arrival)
  const missed = ride(item) && slack != null && slack < 0
  const departure = missed
    ? undefined
    : ride(item) || hotel(item)
      ? item.end
      : start != null && stay != null
        ? start + stay * minute
        : undefined

  return {
    item,
    leg,
    minutes,
    road,
    arrival,
    departure,
    stay,
    slack,
    fixed,
    missed,
    unknown: !!prev && arrival == null,
  }
}
export const routeKey = (leg: Transfer) => [leg.start, leg.finish, leg.mode].join('/')

type Roads = Record<string, Road[]>
type Legs = Record<string, Transfer>
type Risk = { missed: number; late: number; unknown: number }
function risk(plan: Stage[]): Risk {
  return plan.reduce(
    (acc, s) => {
      if (s.missed) acc.missed++
      if (s.unknown) acc.unknown++
      if (s.fixed && s.slack != null && s.slack < 0) acc.late -= s.slack
      return acc
    },
    { missed: 0, late: 0, unknown: 0 },
  )
}
const byRisk = (a: Risk, b: Risk) => a.missed - b.missed || a.late - b.late || a.unknown - b.unknown
const cost = (r: Road) => r.fare ?? (r.mode === '步行' ? 0 : undefined)
function alternatives(leg: Transfer, roads: Roads) {
  return modes.flatMap((mode) =>
    (roads[routeKey({ ...leg, mode })] || []).flatMap((r, alternative) =>
      r.mode === mode && nonnegative(r.minutes) && nonnegative(r.meters)
        ? [{ mode, alternative, r }]
        : [],
    ),
  )
}

/** Recompute every downstream appointment for each variant of the selected leg. */
export function compareRoutes(stops: TripItem[], roads: Roads, legs: Legs, index: number) {
  const stop = stops[index],
    prev = stops[index - 1]
  if (!prev || !stop) return []
  const leg = validLeg(prev, stop, legs)
  const options = alternatives(leg, roads).map((candidate) => {
    const { mode, alternative } = candidate
    const plan = schedule(stops, roads, {
      ...legs,
      [stop.id]: { ...leg, mode, alternative, minutes: undefined },
    })
    return { ...candidate, ...risk(plan.slice(index)), arrival: plan[index].arrival, recommended: false }
  })
  options.sort(
    (a, b) =>
      byRisk(a, b) ||
      a.r.minutes - b.r.minutes ||
      (cost(a.r) ?? Infinity) - (cost(b.r) ?? Infinity) ||
      a.r.meters - b.r.meters,
  )
  const best = options[0]
  if (best && !best.unknown && !best.missed && !best.late) best.recommended = true
  return options
}
type Label = Risk & {
  stage: Stage
  prev?: Label
  minutes: number
  subtotal: number
  unpriced: number
}

/**
 * Fixed stop order, one label per useful departure time. Keep a slower cheaper
 * path until we know if it would miss a later booking. At a shared departure
 * every continuation is identical, so only the best prefix can win.
 */
export function optimizeDay(
  stops: TripItem[],
  roads: Roads,
  legs: Legs = {},
  preference: '最快' | '省钱' = '最快',
) {
  if (stops.length < 2) return
  const cheaper = (a: Label, b: Label) => a.unpriced - b.unpriced || a.subtotal - b.subtotal
  const compare = (a: Label, b: Label) =>
    byRisk(a, b) || (preference === '省钱' ? cheaper(a, b) : 0) || a.minutes - b.minutes || cheaper(a, b)
  let frontier: Label[] = [
    { stage: stage(stops[0]), minutes: 0, subtotal: 0, unpriced: 0, missed: 0, late: 0, unknown: 0 },
  ]
  for (let i = 1; i < stops.length; i++) {
    const item = stops[i],
      leg = validLeg(stops[i - 1], item, legs)
    const variants: { leg: Transfer; road?: Road }[] =
      leg.minutes != null
        ? [{ leg }]
        : alternatives(leg, roads).map(({ mode, alternative, r }) => ({
            leg: { ...leg, mode, alternative },
            road: r,
          }))
    if (!variants.length) return
    const best = new Map<number | undefined, Label>()
    for (const prev of frontier)
      for (const option of variants) {
        const next = stage(item, prev.stage, option.leg, option.road)
        const amount = option.road && cost(option.road)
        const path: Label = {
          prev,
          stage: next,
          minutes: prev.minutes + next.minutes! + (option.leg.buffer ?? 0),
          subtotal: prev.subtotal + Math.round((amount ?? 0) * 100),
          unpriced: prev.unpriced + Number(amount == null),
          missed: prev.missed + Number(!!next.missed),
          late: prev.late + (next.fixed ? Math.max(0, -(next.slack ?? 0)) : 0),
          unknown: prev.unknown + Number(next.unknown),
        }
        const current = best.get(next.departure)
        if (!current || compare(path, current) < 0) best.set(next.departure, path)
      }
    frontier = Array.from(best.values())
  }
  const winner = frontier.reduce((a, b) => (compare(a, b) <= 0 ? a : b))
  const plan: Stage[] = []
  const selected: Legs = {}
  for (let node: Label | undefined = winner; node; node = node.prev) {
    plan.push(node.stage)
    if (node.stage.leg) selected[node.stage.item.id] = { ...node.stage.leg }
  }
  return {
    legs: selected,
    plan: plan.reverse(),
    minutes: winner.minutes,
    fare: winner.unpriced ? undefined : winner.subtotal / 100,
    late: winner.late,
    missed: winner.missed,
    unknown: winner.unknown,
  }
}

export function coords(place?: Place) {
  const g = place?.guide
  return !g || g.sample || g.lat == null || g.lng == null ? undefined : ([g.lng, g.lat] as const)
}
const profiles: Partial<Record<Mode, string>> = { 步行: 'foot', 骑行: 'bike', 驾车: 'car' }
let queue = Promise.resolve(),
  next = 0
const cache = new Map<string, { at: number; roads: Road[] }>()
type Result = {
  code: string
  waypoints: { distance: number }[]
  routes: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[]
}
export async function findRoad(
  a: Place | undefined,
  b: Place | undefined,
  mode: Mode,
  signal: AbortSignal,
) {
  const from = coords(a),
    to = coords(b),
    profile = profiles[mode]
  if (!from || !to || !profile) throw Error('缺少可用坐标或交通方式，请手填用时')
  const url =
    'https://routing.openstreetmap.de/routed-' +
    profile +
    '/route/v1/driving/' +
    from.join(',') +
    ';' +
    to.join(',') +
    '?overview=simplified&geometries=geojson&alternatives=true'
  const cached = cache.get(url)
  if (cached && Date.now() - cached.at < 900000) return cached.roads
  const job = queue.then(async () => {
    await new Promise((resolve) => setTimeout(resolve, Math.max(0, next - Date.now())))
    signal.throwIfAborted()
    next = Date.now() + 1200
    const r = await fetch(url, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(14000)]),
      referrerPolicy: 'origin',
    })
    if (!r.ok) throw Error('未能连接路网，可重试或手填')
    const data: Result = await r.json()
    if (data.code !== 'Ok' || !data.routes?.length) throw Error('没有可用道路，请手填用时')
    const offset = Math.round(Math.max(...data.waypoints.map((p) => p.distance)))
    if (offset > 500) throw Error('道路距参考点过远，请手填用时')
    const roads = data.routes
      .slice(0, 3)
      .filter((r) => r.geometry.coordinates.length > 1 && r.duration >= 0 && r.distance >= 0)
      .map((r) => ({
        mode,
        points: r.geometry.coordinates,
        minutes: Math.ceil(r.duration / 60),
        meters: Math.round(r.distance),
        offset,
      }))
    if (!roads.length) throw Error('未找到可用路径')
    if (cache.size >= 120) cache.delete(cache.keys().next().value!)
    cache.set(url, { at: Date.now(), roads })
    return roads
  })
  queue = job.then(
    () => {},
    () => {},
  )
  return job
}
export async function forecast(p: Place, at: number) {
  const point = coords(p)
  if (!point) throw Error('缺少参考坐标')
  if (at < Date.now() - 3600000 || at > Date.now() + 15 * 86400000) throw Error('超出未来 15 天查询范围')
  const response = await fetch(
    'https://api.open-meteo.com/v1/forecast?latitude=' +
      point[1] +
      '&longitude=' +
      point[0] +
      '&forecast_days=16&hourly=temperature_2m,precipitation_probability&timeformat=unixtime',
    { signal: AbortSignal.timeout(12000), referrerPolicy: 'no-referrer' },
  )
  if (!response.ok) throw Error('天气服务暂不可用')
  const { hourly: h } = await response.json()
  const i = h.time.indexOf(Math.floor(at / 3600000) * 3600)
  if (i < 0 || h.temperature_2m[i] == null || h.precipitation_probability[i] == null)
    throw Error('暂无该时段预报')
  return h.temperature_2m[i] + ' °C · 降水概率 ' + h.precipitation_probability[i] + '%'
}
