import { describe, it, expect } from 'vitest'
import { item, shared } from '../src/travel'
import { instant, minute } from '../src/clock'
import { schedule, segment, routeKey, type Road } from '../src/routing'
import { relevance } from '../src/lookup'
const day = '2027-05-01'
const start = instant(day, '13:00')
function pair() {
  const a = item(day, '景点', '断桥', { start, stayMinutes: 45, place: 'hz-bridge' })
  const b = item(day, '门票预约', '平湖秋月', {
    start: start + 60 * minute,
    place: 'hz-moon',
    stayMinutes: 30,
  })
  b.transfer = { ...segment(a, b), mode: '骑行', minutes: 20 }
  return { a, b }
}
describe('行程地图', () => {
  it('45 分钟停留加 20 分钟路程比预约晚 5 分钟，继续向后计算', () => {
    const { a, b } = pair(),
      c = item(day, '景点', '岳王庙', { place: 'hz-temple' })
    c.transfer = { ...segment(b, c), minutes: 10, buffer: 5 }
    const plan = schedule([a, b, c], {})
    expect(plan[1]).toMatchObject({ arrival: start + 65 * minute, slack: -5, fixed: true })
    expect(plan[2].arrival).toBe(start + 110 * minute)
    expect(b.start).toBe(start + 60 * minute)
  })
  it('提早到达时等待，切换方式后路网与用时匹配，手填不冒充道路', () => {
    const { a, b } = pair()
    const leg = { ...b.transfer!, minutes: undefined }
    const route: Road = { mode: '骑行', minutes: 7, meters: 900, points: [], offset: 0 }
    const paths = { [routeKey(leg)]: [route] }
    expect(schedule([a, b], paths)[1].road).toBeUndefined()
    expect(schedule([a, b], paths, { [b.id]: leg })[1]).toMatchObject({
      slack: 8,
      departure: start + 90 * minute,
      road: route,
    })
    expect(schedule([a, b], paths, { [b.id]: { ...leg, mode: '驾车' } })[1].arrival).toBeUndefined()
  })
  it('当停留或换乘未知时不把未知当零，替换站点会使旧路线失效', () => {
    const { a, b } = pair()
    expect(schedule([{ ...a, stayMinutes: undefined }, b], {})[1].unknown).toBe(true)
    expect(schedule([a, { ...b, place: 'lake' }], {})[1].minutes).toBeUndefined()
    expect(schedule([{ ...a, id: 'x' }, b], {})[1].minutes).toBeUndefined()
  })
  it('未赶上集合时刻时不承诺原车次到达时间', () => {
    const { a, b } = pair()
    const r = schedule(
      [a, { ...b, kind: '火车', meetAt: start + 50 * minute, end: start + 90 * minute }],
      {},
    )[1]
    expect(r.slack).toBe(-15)
    expect(r.departure).toBeUndefined()
  })
  it('跨日和异地时区保留绝对时间，公开副本不携带私人交通选择', () => {
    const { a, b } = pair()
    a.start = instant(day, '23:45')
    b.start = instant('2027-05-02', '02:00', 'Asia/Seoul')
    b.zone = 'Asia/Seoul'
    expect(schedule([a, b], {})[1].slack).toBe(10)
    expect(shared(b).transfer).toBeUndefined()
    expect(shared(b).place).toBeUndefined()
  })
})
describe('检索', () => {
  it('支持全角符号、大小写、顺序无关多词、多个同时命中的标签', () => {
    expect(relevance('杭州 ＃徒步＃摄影', ['杭州', '西湖'], ['摄影', '徒步'])).toBeTruthy()
    expect(relevance('徒步 ＃摄影', ['徒步', '摄影'], ['骑行'])).toBe(0)
    expect(relevance('LAKE  杭州', ['杭州', 'west lake'])).toBeTruthy()
    expect(relevance('杭州', ['杭州'])).toBeGreaterThan(relevance('杭州', ['杭州湾']))
  })
})
