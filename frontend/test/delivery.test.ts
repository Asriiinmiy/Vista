import { describe, it, expect } from 'vitest'
import { seed } from '../src/seed'
import { project } from '../src/geography'
import { calendar, itinerary } from '../src/exports'
import { item, makeTrip } from '../src/travel'
import { fit, balances, type TeamRecord } from '../src/team'
const day = '2027-04-10'
describe('旅行交付边界', () => {
  it('按分计算，只确认收款后的结算', () => {
    const expense = {
      kind: 'expense',
      user: 'a',
      name: 'A',
      amount: 101,
      shares: [
        { user: 'a', name: 'A', amount: 51 },
        { user: 'b', name: 'B', amount: 50 },
      ],
    } as TeamRecord
    const payment = {
      kind: 'payment',
      user: 'b',
      target: 'a',
      name: 'B',
      targetName: 'A',
      amount: 50,
      done: false,
    } as TeamRecord
    expect(balances([expense, payment]).map((x) => x.sum)).toEqual([50, -50])
    expect(balances([expense, { ...payment, done: true }]).map((x) => x.sum)).toEqual([0, 0])
  })
  it('日期和名额优先于满分偏好', () => {
    const m = {
      ...seed().mates[0],
      start: day,
      end: day,
      limit: 3,
      memberCount: 1,
      closed: false,
      paused: false,
      budget: 50000,
      interest: '摄影',
      pace: '随性',
    }
    const score = (n: number, date: string) =>
      fit({ ...m, memberCount: n }, date, day, 500, '随性', ['摄影']).score
    expect(score(1, day)).toBe(100)
    expect(score(3, day)).toBe(-1)
    expect(score(1, '2027-04-12')).toBe(-1)
  })
  it('地图中心和极区坐标不会溢出', () => {
    expect(project(0, 0)).toEqual({ x: 0.5, y: 0.5 })
    expect(project(90, 180).y).toBeGreaterThan(0)
    expect(project(-90, -180).y).toBeLessThan(1)
  })
  it('日历折行、转义，并剔除私人字段', () => {
    const trip = makeTrip('u', '旅程', day, 1, 'sea')
    const stop = item(day, '景点', '海滨'.repeat(40) + '\r\nSUMMARY:injected', {
      code: 'SECRET',
      note: 'PRIVATE',
    })
    const rows = calendar(trip, [stop], 'u', false)
    expect(rows).not.toContain('\r\nSUMMARY:injected')
    expect(rows).toContain('DTEND;VALUE=DATE:20270411')
    expect(rows.split('\r\n').every((x) => new TextEncoder().encode(x).length <= 75)).toBe(true)
    expect(rows + itinerary(trip, [stop])).not.toMatch(/SECRET|PRIVATE/)
  })
  it('日历提醒显式开启且只输出本人规则', () => {
    const trip = makeTrip('u', '旅程', day, 1, 'sea')
    const stop = item(day, '景点', '海滨', {
      start: Date.parse(day + 'T01:00Z'),
      reminders: ['u', 'other'].map((user, i) => ({
        user,
        event: '开始',
        minutes: 10 + i,
        version: 1,
        since: 0,
      })),
    })
    expect(calendar(trip, [stop], 'u', false)).not.toContain('BEGIN:VALARM')
    const text = calendar(trip, [stop], 'u', true)
    expect(text.match(/BEGIN:VALARM/g)).toHaveLength(1)
    expect(text).toContain('TRIGGER;VALUE=DATE-TIME:20270410T005000Z')
  })
})
