import type { Place } from './model'
const cities: Record<string, string> = {
  杭州: 'hangzhou hz',
  北京: 'beijing bj',
  上海: 'shanghai sh',
  丽江: 'lijiang',
  深圳: 'shenzhen sz',
  广州: 'guangzhou gz',
  桂林: 'guilin',
  苏州: 'suzhou',
  南京: 'nanjing',
  成都: 'chengdu',
  西安: 'xian',
  昆明: 'kunming',
  厦门: 'xiamen',
  武汉: 'wuhan',
  重庆: 'chongqing',
  长沙: 'changsha',
  大理: 'dali',
  青岛: 'qingdao',
  三亚: 'sanya',
  哈尔滨: 'haerbin harbin',
  敦煌: 'dunhuang',
  云南: 'yunnan',
}
const region: Record<string, string> = { 云南: '云南', 深圳: '广东', 云岭: '示例地区' }
export const area = (p: Place) => p.guide?.region || region[p.city] || p.city
export const fields = (p: Place) => [
  p.name,
  p.city,
  p.city + '市',
  area(p),
  p.theme,
  p.guide?.alias || '',
  cities[p.city] || '',
  ...p.spots.map((x) => x.name),
]
const normalize = (s: string) => s.normalize('NFKC').toLowerCase().trim()
export function relevance(query: string, parts: string[], tags: string[] = []) {
  const words = normalize(query)
    .replace(/#/g, ' #')
    .split(/[\s,、]+/)
    .filter(Boolean)
  const all = parts.map(normalize),
    topics = tags.map(normalize)
  let score = 1
  for (const word of words) {
    const hash = word.startsWith('#'),
      key = hash ? word.slice(1) : word
    const source = hash ? topics : all
    if (!key || !source.some((v) => v.includes(key))) return 0
    score +=
      source[0] === key ? 12 : source.includes(key) ? 8 : source.some((v) => v.startsWith(key)) ? 4 : 1
  }
  return score
}
export function matching<T>(rows: T[], score: (row: T) => number) {
  return rows
    .map((row) => ({ row, score: score(row) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((r) => r.row)
}
