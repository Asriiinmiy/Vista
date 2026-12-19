import { describe, expect, it } from 'vitest'
import { item } from '../src/travel'
import { instant, minute } from '../src/clock'
import {
  compareRoutes,
  drivingRoad,
  hangzhouTaxi,
  metroMinutes,
  metroRoad,
  optimizeDay,
  routeKey,
  schedule,
  segment,
  taxiRoad,
  type Road,
  type Mode,
} from '../src/routing'
const day = '2027-09-30'
const start = instant(day, '13:00')
const path = (mode: Mode, minutes: number, meters = 2800, fare?: number): Road => ({
  mode,
  minutes,
  meters,
  points: [
    [120.14, 30.26],
    [120.15, 30.25],
  ],
  offset: 16,
  fare,
})
const ride = path('驾车', 10)

describe('道路出行估算', () => {
  it('以实际路程和指定单公里能耗费用计算驾车成本，不虚构通行费', () => {
    const drive = drivingRoad(ride, { yuanPerKm: 0.57, tolls: 4 })
    expect(drive).toMatchObject({ mode: '驾车', minutes: 10, fare: 5.6 })
    expect(drivingRoad(ride, { yuanPerKm: 0.57 }).fareNote).toContain('未计通行费')
    expect(drivingRoad(ride, {}).fare).toBeUndefined()
    expect(ride.fare).toBeUndefined()
  })
  it.each([
    [2800, 13],
    [3000, 13],
    [4000, 16],
    [10000, 31],
    [12000, 38],
  ])('杭州普通日间里程 %i m', (meters, fare) => {
    const taxi = taxiRoad({ ...ride, meters }, { wait: 6, tariff: hangzhouTaxi })
    expect(taxi).toMatchObject({ minutes: 16, mode: '打车', wait: 6, fare })
    expect(taxi.points).toBe(ride.points)
    expect(taxi.fareNote).toContain('不含临安')
  })
  it('地图预估优先，其他城市不套用杭州标准，无报价时不继承驾车成本', () => {
    expect(taxiRoad(ride, { wait: 1, quotedFare: 25.3, tariff: hangzhouTaxi }).fare).toEqual(25.3)
    expect(taxiRoad({ ...ride, fare: 2 }, { wait: 0 }).fare).toBeUndefined()
    expect(taxiRoad(ride, { wait: 2, quotedFare: 0 }).fare).toBeUndefined()
    expect(() => taxiRoad(ride, { wait: -1 })).toThrow()
    expect(() => taxiRoad(path('步行', 5), { wait: 5 })).toThrow()
  })
})
describe('地铁接驳时刻', () => {
  const journey = { meters: 11000, points: ride.points, gcj: true, source: '测试路网' }
  const times = { walk: 8, wait: 3, ride: 16, transfer: 5 }
  it('四项齐全才合计，允许明确无换乘，不能把未知值计作零', () => {
    expect(metroMinutes(times)).toBe(32)
    expect(metroMinutes({ ...times, transfer: 0 })).toBe(27)
    expect(metroMinutes({ ...times, wait: undefined })).toBeUndefined()
    expect(metroMinutes({ ...times, ride: 0 })).toBeUndefined()
    expect(metroMinutes({ ...times, transfer: NaN })).toBeUndefined()
    expect(() => metroRoad(journey)).toThrow()
  })
  it('已给出的全程用时不再叠加换乘等分项', () => {
    expect(metroRoad({ ...journey, ...times, minutes: 35, fare: 4 })).toMatchObject({
      mode: '地铁',
      minutes: 35,
      fare: 4,
      gcj: true,
    })
    const combined = metroRoad({ ...journey, ...times })
    expect(combined.minutes).toBe(32)
    expect(combined.fare).toBeUndefined()
    expect(combined.details).toHaveLength(4)
  })
})
describe('候选路线与全日行程优化', () => {
  const a = item(day, '景点', 'A', { place: 'a', start, stayMinutes: 10 })
  const b = item(day, '景点', 'B', { place: 'b', stayMinutes: 5 })
  const c = item(day, '火车', 'C', {
    place: 'c',
    start: start + 60 * minute,
    meetAt: start + 45 * minute,
    end: start + 120 * minute,
  })
  const stops = [a, b, c]
  const ab = segment(a, b),
    bc = segment(b, c)
  const roads: Record<string, Road[]> = {
    'a/b/步行': [path('步行', 25)],
    'a/b/地铁': [path('地铁', 14, 2600, 4)],
    'a/b/打车': [taxiRoad(ride, { wait: 2, quotedFare: 16 })],
    'b/c/步行': [path('步行', 17)],
    'b/c/驾车': [path('驾车', 10, 2600, 9), path('驾车', 7, 2550, 11)],
  }
  it('候车和预留各计一次，备选路线按下游集合时间判断误车，保留票宿', () => {
    const legs = { [b.id]: { ...ab, buffer: 1 } }
    const options = compareRoutes(stops, roads, legs, 1)
    expect(options[0]).toMatchObject({
      mode: '打车',
      arrival: start + 23 * minute,
      missed: 0,
      late: 0,
      unknown: 0,
      recommended: true,
    })
    expect(options[1]).toMatchObject({ mode: '地铁', missed: 1, late: 2, recommended: false })
    expect(options[2]).toMatchObject({ mode: '步行', missed: 1, late: 13 })
    expect(legs[b.id].mode).toBe('步行')
    expect(c.start).toBe(start + 60 * minute)
  })
  it('没有下游证据时不推荐，手填时保留手填用时，不继承路线估价', () => {
    const incomplete = { 'a/b/打车': roads['a/b/打车'] }
    expect(compareRoutes(stops, incomplete, {}, 1)[0]).toMatchObject({ unknown: 1, recommended: false })
    expect(optimizeDay(stops, incomplete)).toBeUndefined()
    const result = optimizeDay(stops, incomplete, { [c.id]: { ...bc, mode: '地铁', minutes: 12 } })
    expect(result?.minutes).toBe(24)
    expect(result?.fare).toBeUndefined()
    expect(result?.plan[2].road).toBeUndefined()
  })
  it('全日最省方案可选局部较慢线路，避免为最低单段费用错过班次', () => {
    const fastest = optimizeDay(stops, roads)
    const cheapest = optimizeDay(stops, roads, {}, '省钱')
    expect(fastest).toMatchObject({ minutes: 19, fare: 27, missed: 0 })
    expect(fastest?.legs[c.id].alternative).toBe(1)
    expect(cheapest).toMatchObject({ minutes: 24, fare: 13, missed: 0 })
    expect(cheapest?.legs[b.id].mode).toBe('地铁')
    expect(cheapest?.legs[c.id].mode).toBe('驾车')
    expect(schedule(stops, roads, cheapest!.legs)).toEqual(cheapest?.plan)
    expect(stops.map((i) => i.transfer)).toEqual([undefined, undefined, undefined])
  })
  it('停留或手填改动后失效的路段不能套用旧数据', () => {
    const moved = { ...b, place: 'elsewhere' }
    const stale = { [b.id]: { ...ab, minutes: 1 } }
    expect(schedule([a, moved], roads, stale)[1].unknown).toBe(true)
    expect(compareRoutes([a, moved], roads, stale, 1)).toEqual([])
    expect(optimizeDay([a, moved], roads, stale)).toBeUndefined()
    expect(routeKey({ ...ab, mode: '打车' })).toBe('a/b/打车')
  })
})

it('keeps disconnected station geometry separate from road geometry', () => {
  const sections: [number, number][][] = [
    [
      [120, 30],
      [120.01, 30],
    ],
    [
      [120.02, 30],
      [120.03, 30],
    ],
  ]
  const transit = metroRoad({ minutes: 12, source: '高德', meters: 2800, points: [], sections })
  expect(transit.sections).toEqual(sections)
  expect(transit.points).toEqual([])
})
