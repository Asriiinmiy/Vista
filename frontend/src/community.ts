import type { Observation, Recruitment, Application } from './model'
import { minute, uid } from './clock'
export function recent(items: Observation[], place: string, now: number, hours = 3, spot = '') {
  return items
    .filter(
      (o) =>
        (!o.backfill || hours === 24) &&
        o.place === place &&
        (!spot || o.spot === spot) &&
        o.observedAt <= now &&
        o.observedAt >= now - Math.min(24, hours) * 60 * minute,
    )
    .sort((a, b) => b.observedAt - a.observedAt || b.createdAt - a.createdAt)
}
export function summary(sorted: Observation[]) {
  const map = new Map<string, { spot: string; dimension: string; entries: Observation[] }>()
  for (const o of sorted)
    for (const [key, value] of Object.entries(o.fields)) {
      if (!value || value === '未知') continue
      const id = o.spot + ':' + key
      if (!map.has(id)) map.set(id, { spot: o.spot, dimension: key, entries: [] })
      const row = map.get(id)!
      if (!row.entries.some((p) => p.user === o.user)) row.entries.push(o)
    }
  return Array.from(map.values()).map((r) => ({
    ...r,
    values: [...new Set(r.entries.map((e) => e.fields[r.dimension]))],
  }))
}
export function toggle(list: string[], id: string) {
  const i = list.indexOf(id)
  if (i < 0) list.push(id)
  else list.splice(i, 1)
}
export function blocked(m: Recruitment, user: string, today: string) {
  if (m.owner === user) return '发起人无需申请'
  if (m.group.members.some((a) => a.user === user)) return '已加入小组'
  if (m.closed) return '招募已结束'
  if (m.paused) return '暂时停止报名'
  if (today > m.start) return '报名已截止'
  if ((m.memberCount ?? m.group.members.length) >= m.limit) return '名额已满'
  return ''
}
export function apply(m: Recruitment, user: string, today: string) {
  const error = blocked(m, user, today)
  if (error) return error
  if (m.apps.some((a) => a.user === user && a.state === '待审核')) return '申请已提交，请等待审核'
  const app: Application = { id: uid(), user, state: '待审核' }
  m.apps.unshift(app)
  return ''
}
export function review(m: Recruitment, app: Application, actor: string, accept: boolean, today: string) {
  if (actor !== m.owner || !m.apps.includes(app) || app.state !== '待审核') return '无权限或申请已处理'
  if (accept) {
    const err = blocked(m, app.user, today)
    if (err) return err
    m.group.members.push({ user: app.user, edit: false })
  }
  app.state = accept ? '已通过' : '已拒绝'
  return ''
}
