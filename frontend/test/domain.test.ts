import { describe, it, expect } from 'vitest'
import { seed } from '../src/seed'
import { date, instant, minute, plus, fmt } from '../src/clock'
import { apply, review, recent, summary } from '../src/community'
import {
  clone,
  departure,
  due,
  events,
  publicCopy,
  validate,
  item,
  dayItems,
  totals,
  conflicts,
  shared,
} from '../src/travel'
import { commitChange, example, generate, parse, planningContext, propose } from '../src/planning'
const d = '2026-12-13',
  now = instant(d, '09:40'),
  early = instant(d, '08:59')
const data = () => seed(early, true)
describe('observations', () => {
  it('orders by observation, not upload', () => {
    const all = seed(now).observations
    expect(recent(all, 'lake', now, 1)).toHaveLength(2)
    expect(recent(all, 'lake', now).map((o) => fmt(o.observedAt))).toEqual(['09:28', '09:11', '08:16'])
    expect(recent(all, 'lake', now, 3, 'lake0')).toHaveLength(2)
    expect(recent(all, 'lake', now + 1500 * minute, 24)).toHaveLength(0)
  })
  it('includes endpoints, breaks ties, caps to 24 hours', () => {
    const o = seed(now).observations[0]
    const a = [0, 1, 180, 181, -1, 1440, 1441, 0].map((v, i) => ({
      ...o,
      observedAt: now - v * minute,
      createdAt: now + i,
    }))
    expect(recent(a, 'lake', now)).toEqual([a[7], a[0], a[1], a[2]])
    expect(recent(a, 'lake', now, 48)).toHaveLength(6)
  })
  it('retains latest valid value per visitor per spot and dimension, exposes disagreement', () => {
    const a = seed(now).observations[0]
    const rows = summary([
      { ...a, fields: { 能见度: '未知' } },
      { ...a, fields: { 能见度: '清晰' } },
      a,
      { ...a, user: 'z', fields: { 能见度: '很低' } },
      { ...a, spot: 'south' },
    ])
    expect(rows).toHaveLength(2)
    expect(rows[0].values).toEqual(['清晰', '很低'])
    expect(rows[0].entries).toHaveLength(2)
  })
})
describe('group capacity', () => {
  it('rejects stale and duplicate accepts, self, deadline and overflow', () => {
    const m = data().mates[0]
    expect(apply(m, 'a', d)).toBeTruthy()
    expect(apply(m, 'b', plus(m.start, 1))).toBeTruthy()
    expect(apply(m, 'b', d)).toBe('')
    expect(apply(m, 'b', d)).toBeTruthy()
    apply(m, 'c', d)
    expect(review(m, m.apps[1], 'c', true, d)).toBeTruthy()
    expect(review(m, m.apps[1], 'a', true, d)).toBe('')
    expect(review(m, m.apps[1], 'a', true, d)).toBeTruthy()
    expect(review(m, m.apps[0], 'a', true, d)).toBe('名额已满')
    expect(m.group.members).toHaveLength(2)
  })
})
describe('planner', () => {
  it('parses days, people, budget unit and required places', () => {
    const p = data().places,
      c = parse(example, p)
    expect(c).toMatchObject({ days: 6, people: 2, budget: 4000, unit: '人均', must: 'snow' })
    expect(generate(example, c, 'a', d, p).items.some((i) => i.place === 'snow')).toBe(true)
  })
  it('protects booking details, explains ended slots and offers the next stop', () => {
    const db = data(),
      t = db.trips[0]
    const ticket = planningContext(t)[1]
    for (const key of ['seat', 'code', 'note', 'address', 'reminders'])
      expect(ticket).not.toHaveProperty(key)
    const result = propose(t, d, db.places, 'lake', undefined, early)
    expect(result.reason).toContain('08:15')
    expect(result.next?.place).toBe('town')
    expect(result.replacement).toBeUndefined()
  })
  it('excludes scheduled places unless cancelled', () => {
    const db = data(),
      t = db.trips[1],
      day = t.days[0].date
    expect(propose(t, day, db.places, 'sea').replacement).toBeUndefined()
    t.items[0].status = '已取消'
    expect(propose(t, day, db.places, 'sea').replacement?.place).toBe('art')
  })
  it('previews without writing and checks version, date and locks', () => {
    const db = data(),
      t = db.trips[0],
      before = clone(t)
    const { old, replacement } = propose(t, d, db.places)
    if (!replacement) throw Error('Missing proposal')
    expect(t).toEqual(before)
    expect(commitChange(t, old, replacement, 2)).toBe(false)
    expect(commitChange(t, old, replacement, 1)).toBe(true)
    expect(t.items.slice(1)).toEqual(before.items.slice(1))
    expect(t.items[0].place).toBe('temple')
  })
})
describe('reservations', () => {
  it('fires once per user/version and suppresses cancelled, deleted, historical events', () => {
    const db = data(),
      a = db.trips,
      t = a[0],
      i = t.items[1],
      r = i.reminders[0]
    expect(fmt(departure(i, r)!)).toBe('09:15')
    expect(due(a, 'a', early, [])).toHaveLength(0)
    const notifications = due(a, 'a', early + minute, [])
    expect(notifications).toHaveLength(1)
    expect(due(a, 'a', now, notifications)).toHaveLength(0)
    expect(due(a, 'b', now, [])).toHaveLength(0)
    i.start! += 30 * minute
    r.version++
    expect(fmt(departure(i, r)!)).toBe('09:45')
    expect(due(a, 'a', early + minute, [])).toHaveLength(0)
    expect(fmt(events(a, 'a')[0].at)).toBe('09:30')
    r.since = now
    expect(events(a, 'a')).toHaveLength(0)
    r.since = early
    i.status = '已取消'
    expect(events(a, 'a')).toHaveLength(0)
    i.status = '已订'
    t.items.splice(1, 1)
    expect(events(a, 'a')).toHaveLength(0)
  })
  it('requires complete travel inputs and validates time zone', () => {
    const i = data().trips[0].items[1],
      r = i.reminders[0]
    delete r.road
    expect(departure(i, r)).toBeUndefined()
    expect(validate(i)).toBeTruthy()
    r.event = '出发'
    expect(validate(i)).toBe('')
    r.buffer = -1
    expect(validate(i)).toBeTruthy()
    r.buffer = 0
    i.zone = 'Invalid'
    expect(validate(i)).toBeTruthy()
  })
  it('compares instants across zones and midnight, supports previous day', () => {
    const t = data().trips[0]
    const i = item(d, '飞机', '夜航', {
      from: '甲',
      to: '乙',
      start: instant(d, '23:30'),
      end: instant(plus(d, 1), '00:10', 'Asia/Tokyo'),
      toZone: 'Asia/Tokyo',
    })
    expect(validate(i)).toBeTruthy()
    i.end = instant(plus(d, 1), '02:00', 'Asia/Tokyo')
    expect(validate(i)).toBe('')
    i.reminders = [{ user: 'a', event: '出发', minutes: 1440, version: 1, since: 0 }]
    t.items = [i]
    expect(date(events([t], 'a')[0].at)).toBe(plus(d, -1))
  })
  it('links check-in and checkout, counts once, ignores accommodation for overlap', () => {
    const t = data().trips[0],
      i = t.items[2]
    expect(dayItems(t, plus(d, 2))).toContain(i)
    expect(dayItems(t, plus(d, 1))).not.toContain(i)
    expect(totals(t.items)).toBe('¥756')
    expect(conflicts(t.items[3], t.items)).toBe(false)
    i.end = i.start
    expect(validate(i)).toContain('退房')
  })
  it('uses allowlist for group views and public copies', () => {
    const t = data().trips[0]
    t.items[1].note = 'secret'
    const c = publicCopy(t, 'b')
    expect(
      c.items.every(
        (i) => !i.reminders.length && !i.note && !i.seat && !i.address && !i.code && !i.price,
      ),
    ).toBe(true)
    t.items[1].shareTime = false
    expect(shared(t.items[1]).start).toBeUndefined()
  })
})
