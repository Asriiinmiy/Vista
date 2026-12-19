import type { TripItem as Item, Reminder, Trip, Notification } from './model'
import { zone, date, fmt, uid, plus, minute, validZone } from './clock'
export const transport = ['火车', '飞机', '大巴', '轮船', '自驾', '接送']
export const kinds = ['景点', '餐饮', '活动', ...transport, '住宿', '门票预约', '自定义']
export const ride = (i: Pick<Item, 'kind'>) => transport.includes(i.kind)
export const hotel = (i: Pick<Item, 'kind'>) => i.kind === '住宿'
export const booked = (i: Pick<Item, 'kind'>) => ride(i) || hotel(i) || i.kind === '门票预约'
export const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x))
export function item(d: string, kind = '景点', name = '', props: Partial<Item> = {}): Item {
  const x: Item = {
    id: uid(),
    kind,
    name,
    date: d,
    zone,
    toZone: zone,
    price: 0,
    currency: 'CNY',
    costType: '预计',
    status: '计划中',
    note: '',
    locked: false,
    shareTime: false,
    sharePlace: false,
    reminders: [],
  }
  x.locked = booked(x)
  return { ...x, ...props }
}
export function makeTrip(owner: string, name: string, d: string, count: number, photo = 'lake'): Trip {
  return {
    id: uid(),
    owner,
    name,
    days: Array.from({ length: count }, (_, i) => ({ id: uid(), date: plus(d, i) })),
    photo,
    version: 1,
    items: [],
  }
}
export function departure(i: Item, r?: Reminder) {
  if (!r || i.start == null) return
  if (r.manual != null) return r.manual
  if (typeof r.road === 'number' && typeof r.buffer === 'number')
    return i.start - (r.road + r.buffer) * minute
}
export function target(i: Item, r: Reminder) {
  if (r.event === '出门') return departure(i, r)
  if (r.event === '退房') return i.end
  if (r.event === '集合') return i.meetAt
  return i.start
}
export function triggers(i: Item, r: Reminder) {
  const t = target(i, r)
  if (t == null || i.status === '已取消') return []
  return [
    ...new Set([r.custom ?? t - r.minutes * minute, ...(r.again && r.event === '出门' ? [t] : [])]),
  ]
}
export function events(trips: Trip[], user: string) {
  return trips
    .flatMap((trip) =>
      trip.items
        .filter((i) => trip.owner === user || i.shareTime)
        .flatMap((raw) => {
          const i = trip.owner === user ? raw : shared(raw)
          return raw.reminders
            .filter((r) => r.user === user)
            .flatMap((r) =>
              triggers(i, r)
                .filter((at) => Number.isFinite(at) && at > r.since)
                .map((at) => {
                  const time = departure(i, r)
                  const desc =
                    r.event === '出门' && time != null
                      ? fmt(time, 'HH:mm', i.zone) +
                        ' 该出门了，' +
                        fmt(i.start!, 'HH:mm', i.zone) +
                        ' 从' +
                        (i.from || i.name) +
                        '发车' +
                        (r.manual != null
                          ? '（手动）'
                          : ' · 路程 ' + r.road + ' 分钟 + 预留 ' + r.buffer + ' 分钟')
                      : i.name + ' · ' + fmt(target(i, r)!, 'M/d HH:mm', i.zone) + ' ' + r.event
                  return {
                    id: [user, i.id, r.event, at, r.version].join('/'),
                    at,
                    user,
                    text: desc,
                    url: '/trips/' + trip.id + '?item=' + i.id,
                    read: false,
                    ends: i.end ?? i.start ?? at,
                  }
                }),
            )
        }),
    )
    .sort((a, b) => a.at - b.at)
}
export function due(trips: Trip[], user: string, now: number, history: Notification[]) {
  return events(trips, user).filter((n) => n.at <= now && !history.some((h) => h.id === n.id))
}
export function validate(i: Item) {
  if (!validZone(i.zone) || !validZone(i.toZone)) return '请输入有效的 IANA 时区'
  if (!i.date || !i.name.trim()) return '请填写日期和名称'
  if (i.price < 0 || !Number.isFinite(i.price)) return '费用不能为负'
  if (booked(i) && (i.start == null || i.end == null)) return '请补全开始和结束时间'
  if ((i.start != null && !Number.isFinite(i.start)) || (i.end != null && !Number.isFinite(i.end)))
    return '当地时间无效'
  if (i.meetAt != null && (!Number.isFinite(i.meetAt) || (i.start != null && i.meetAt > i.start)))
    return '集合时间不能晚于入场时间'
  if (i.end != null && (i.start == null || i.end <= i.start))
    return hotel(i) ? '退房必须晚于入住' : '结束或抵达必须晚于开始'
  if (ride(i) && (!i.from?.trim() || !i.to?.trim())) return '请填写出发地和目的地'
  if (hotel(i) && i.end != null && date(i.end, i.toZone) <= i.date) return '退房必须晚于入住，至少一晚'
  for (const r of i.reminders) {
    if ([r.minutes, r.road, r.buffer].some((x) => x != null && (!Number.isFinite(x) || x < 0)))
      return '时长不能为负数'
    const t = target(i, r)
    if (!Number.isFinite(t) || t == null) return '请补全事件时刻，或改为相对出发提醒'
    if ((r.manual ?? 0) > (i.start ?? 0) || (r.custom ?? 0) > t) return '提醒或出门时间过晚'
  }
  return ''
}
export const ordered = (list: Item[]) =>
  list.slice().sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity))
export const conflicts = (i: Item, items: Item[]) =>
  !hotel(i) &&
  i.start != null &&
  i.status !== '已取消' &&
  items.some(
    (b) =>
      i.id !== b.id &&
      !hotel(b) &&
      b.status !== '已取消' &&
      b.start != null &&
      i.start! < (b.end ?? b.start + minute) &&
      b.start < (i.end ?? i.start! + minute),
  )
export const totals = (items: Item[]) => {
  const sums: Record<string, number> = {}
  for (const i of items)
    if (i.status !== '已取消' && i.price) sums[i.currency] = (sums[i.currency] || 0) + i.price
  return (
    Object.entries(sums)
      .map(([c, n]) => (c === 'CNY' ? '¥' : c + ' ') + n / 100)
      .join(' + ') || '¥0'
  )
}
export function shared(i: Item): Item {
  return item(i.date, i.kind, i.sharePlace && i.place && !hotel(i) ? i.name : i.kind, {
    id: i.id,
    sharePlace: i.sharePlace,
    shareTime: i.shareTime,
    ...(i.shareTime ? { start: i.start, end: i.end, zone: i.zone, toZone: i.toZone } : {}),
    ...(i.sharePlace ? { place: i.place, from: i.from, to: i.to } : {}),
    locked: i.locked,
    status: i.status,
  })
}
export function publicCopy(t: Trip, user: string) {
  const copy = makeTrip(user, t.name + ' · 公开副本', t.days[0].date, t.days.length, t.photo)
  copy.items = t.items
    .filter((i) => i.shareTime || i.sharePlace)
    .map((i) => ({ ...shared(i), id: uid() }))
  return copy
}
export function shifted(i: Item, newDate: string) {
  const offset = Date.parse(newDate) - Date.parse(i.date)
  const x = clone(i)
  x.date = newDate
  if (x.start) x.start += offset
  if (x.end) x.end += offset
  if (x.meetAt) x.meetAt += offset
  return x
}
export function dayItems(t: Trip, d: string) {
  return ordered(
    t.items.filter((i) => i.date === d || (hotel(i) && i.end && date(i.end, i.toZone) === d)),
  )
}
