import type { Recruitment } from './model'
export interface TeamRecord {
  id: string
  user: string
  name: string
  at: number
  version: number
  kind: 'task' | 'notice' | 'memory' | 'expense' | 'payment' | 'place' | 'transfer' | 'log'
  text: string
  target: string
  targetName: string
  done: boolean
  photo: string
  place: string
  amount: number
  shares: { user: string; name: string; amount: number }[]
}
export type PeerReview = {
  id: string
  author: string
  recipient: string
  score: number
  text: string
  appealed: boolean
  decision: string
  hidden: boolean
}
export type Board = { records: TeamRecord[]; reviews: PeerReview[] }
export function balances(records: TeamRecord[]) {
  const map = new Map<string, { name: string; sum: number }>()
  function add(user: string, name: string, cents: number) {
    map.set(user, { name, sum: (map.get(user)?.sum || 0) + cents })
  }
  for (const r of records) {
    if (r.kind === 'expense') {
      add(r.user, r.name, r.amount)
      for (const x of r.shares) add(x.user, x.name, -x.amount)
    } else if (r.kind === 'payment' && r.done) {
      add(r.user, r.name, r.amount)
      add(r.target, r.targetName, -r.amount)
    }
  }
  return [...map].map(([user, row]) => ({ user, ...row }))
}
export function fit(
  m: Recruitment,
  when: string,
  today: string,
  budget: number,
  pace: string,
  interests: string[],
) {
  const reasons: string[] = []
  if (
    m.start < today ||
    m.closed ||
    m.paused ||
    (when && (when < m.start || when > m.end)) ||
    (m.memberCount ?? m.group.members.length) >= m.limit
  )
    return { score: -1, reasons }
  let score = 0
  if (when) reasons.push('日期重合')
  if (budget > 0) {
    const share = Math.max(0, 1 - Math.abs(budget * 100 - m.budget) / (budget * 100))
    score += Math.round(share * 35)
    if (share >= 0.8) reasons.push('预算相近')
  }
  if (interests.includes(m.interest)) {
    score += 40
    reasons.push('都喜欢' + m.interest)
  }
  if (pace === m.pace) {
    score += 25
    reasons.push('节奏一致')
  }
  return { score, reasons }
}
