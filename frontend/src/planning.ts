import type { Trip, TripItem, Place } from './model'
import { item, makeTrip, conflicts, booked } from './travel'
import { date, fmt, instant } from './clock'
export const example = '深圳出发，两人，人均 4000，云南六天五晚，喜欢雪山与摄影，尽量别早起'
export const adjust = '想换一个室内景点，保留已订交通和住宿'
const number = (v?: string) =>
  v ? Number(v) || '零一二三四五六七八九十'.indexOf(v.replace('两', '二')) : 0
export function parse(text: string, places: Place[]) {
  const n = number(text.match(/([一二两三四五六七八九十]|\d+)\s*天/)?.[1])
  return {
    days: Math.min(30, Math.max(1, n || 1)),
    budget: Number(text.match(/(?:人均|总计|总预算|预算)\s*(\d+)/)?.[1] || 0),
    unit: text.includes('人均') ? '人均' : '总计',
    people: number(text.match(/([一二两三四五六七八九十]|\d+)\s*人/)?.[1]) || 1,
    must: places.find((p) => text.includes(p.name))?.id || (text.includes('雪山') ? 'snow' : ''),
    preference: ['摄影', '徒步', '看展', '美食', '别早起', '观星']
      .filter((v) => text.includes(v))
      .join('、'),
  }
}
export function generate(
  text: string,
  config: ReturnType<typeof parse>,
  owner: string,
  start: string,
  places: Place[],
) {
  const yunnan = text.includes('云南') || config.must === 'snow'
  const route = yunnan
    ? ['town', 'hill', 'city', 'snow', 'town', 'hill']
    : text.includes('深圳')
      ? ['art', 'sea']
      : text.includes('雾岚湖')
        ? ['lake', 'temple']
        : []
  if (config.must && !route.slice(0, config.days).includes(config.must)) route.unshift(config.must)
  const t = makeTrip(
    owner,
    (yunnan ? '云南' : route.length ? places.find((p) => p.id === route[0])?.city : '自由行') +
      ' · ' +
      config.days +
      ' 日计划',
    start,
    config.days,
    route[0] || 'woods',
  )
  if (route.length)
    t.items = t.days.map((d, i) => {
      const place = route[i % route.length]
      return item(d.date, '景点', places.find((p) => p.id === place)!.name, {
        place,
        start: instant(d.date, config.preference.includes('别早起') ? '10:30' : '08:30'),
      })
    })
  return t
}
export function planningContext(t: Trip) {
  return t.items.map(({ id, date, kind, locked, start, end, status, place, zone, toZone }) => ({
    id,
    date,
    kind,
    locked,
    start,
    end,
    status,
    place,
    zone,
    toZone,
  }))
}
export function scheduled(t: Trip, day: string, place?: string) {
  return !!place && t.items.some((i) => i.date === day && i.place === place && i.status !== '已取消')
}
type Stop = ReturnType<typeof planningContext>[number] & { name: string }
function unavailable(i: Stop, now?: number) {
  if (i.status === '已取消') return i.name + '的安排已取消。'
  if (i.locked) return i.name + '已锁定，请先在行程中解锁。'
  if (!now) return ''
  if (i.end && i.end <= now) return i.name + '的安排已于 ' + fmt(i.end, 'HH:mm', i.toZone) + ' 结束。'
  if (!i.end && i.start && i.start <= now)
    return i.name + '的开始时间 ' + fmt(i.start, 'HH:mm', i.zone) + ' 已过。'
  if (!i.end && !i.start && i.date < date(now, i.zone)) return i.name + '的行程日期已过。'
  return ''
}
export function propose(
  t: Trip,
  d: string,
  places: Place[],
  focus = '',
  requested?: string,
  now?: number,
) {
  const today = planningContext(t)
    .filter((i) => i.date === d && i.kind === '景点')
    .map((i) => ({ ...i, name: places.find((p) => p.id === i.place)?.name || '该景点' }))
  const candidates = today.filter((i) => !unavailable(i, now))
  const matches = (i: Stop) => !focus || i.place === focus
  const old = candidates.find(matches)
  if (!old) {
    const original = today.find(matches)
    const reason = original
      ? unavailable(original, now)
      : focus
        ? '当天没有安排' + (places.find((p) => p.id === focus)?.name || '这个景点') + '。'
        : '当天没有可调整的景点，请换一天或添加安排。'
    return { reason, next: candidates.find((i) => i.place) }
  }
  const region = places.find((p) => p.id === old.place)?.city
  const indoor = places.filter((p) => p.theme === '看展' && p.id !== old.place)
  const preferred =
    requested && requested !== old.place
      ? places.find((p) => p.id === requested)
      : indoor.find((p) => p.city === region) || indoor.find((p) => p.id === 'temple') || indoor[0]
  const dest =
    preferred && !scheduled(t, d, preferred.id)
      ? preferred
      : indoor.find((p) => !requested && p.city === region && !scheduled(t, d, p.id))
  if (!dest) {
    const reason = preferred
      ? '当天已安排' + preferred.name + '，请指定其他地点或保留原安排。'
      : '暂时没有合适的室内备选，请指定其他地点。'
    return { reason }
  }
  const replacement = item(d, '景点', dest.name, {
    place: dest.id,
    zone: old.zone,
    toZone: old.toZone,
    start: old.start,
    end: old.end,
  })
  return { old: t.items.find((i) => i.id === old.id)!, replacement }
}
export function conflict(t: Trip, old: TripItem | undefined, next: TripItem) {
  return conflicts(
    next,
    t.items.filter((i) => i.id !== old?.id),
  )
}
export function commitChange(t: Trip, old: TripItem | undefined, next: TripItem, version: number) {
  if (t.version !== version || conflict(t, old, next) || scheduled(t, next.date, next.place))
    return false
  if (old) {
    const i = t.items.findIndex(
      (x) => x.id === old.id && x.date === next.date && !x.locked && !booked(x),
    )
    if (i < 0) return false
    t.items.splice(i, 1, next)
  } else t.items.push(next)
  t.version++
  return true
}
