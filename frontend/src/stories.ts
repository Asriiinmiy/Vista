import type { Post, State, Trip } from './model'
import { ordered } from './travel'

export const themes = [
  '攻略',
  '安利',
  '避雷',
  '摄影',
  '徒步',
  '人文',
  '美食',
  '海边',
  '日记',
  '探店',
  '住宿',
  '避坑',
]
export function parseTags(text: string) {
  return [
    ...new Set(
      text
        .normalize('NFC')
        .split(/[＃#，,、\s]+/u)
        .filter(Boolean),
    ),
  ]
}
export const tagsOf = (n: Post) => [...new Set([...(n.tags || []), n.theme].filter(Boolean))]
export const tagError = (tags: string[]) =>
  tags.length > 5
    ? '最多添加 5 个标签'
    : tags.some((t) => [...t].length > 12)
      ? '每个标签最多 12 个字'
      : ''

// Only public place IDs are transferable. Day numbers are relative to the first selected day.
export function publicStages(t: Trip, places: State['places']) {
  return t.days
    .map((day, index) => ({
      day: index + 1,
      stops: ordered(
        t.items.filter(
          (i) =>
            i.date === day.date &&
            i.sharePlace &&
            i.kind === '景点' &&
            i.status !== '已取消' &&
            places.some((p) => p.id === i.place),
        ),
      ).map((i) => i.place!),
    }))
    .filter((d) => d.stops.length)
}

const samples: Post[] = [
  {
    id: 'route-coast',
    kind: '行程',
    author: 'c',
    place: 'sea',
    title: '深圳两日，沿着海岸去看展',
    theme: '海边',
    tags: ['周末出逃', '深圳看展'],
    body: '第一天在海湾美术馆等光线穿过展厅，第二天留给大鹏半岛。沿海岸慢慢走，日落前到沙滩就好。',
    route: ['art', 'sea'],
    stages: [['art'], ['sea']],
    images: ['shore', 'hall', 'dusk'],
    likes: 215,
    comments: [],
  },
  {
    id: 'journal-town',
    kind: '手帐',
    author: 'd',
    place: 'town',
    title: '在丽江，把午后折进书里',
    theme: '人文',
    tags: ['古城漫步', '旅行碎片'],
    body: '一场阵雨，把所有人留在了屋檐底下。',
    excerpts: [
      '雨声小了一点，石板路上多了一座倒过来的古城。',
      '书页里还夹着那天的车票。翻到这一页，我就想起了巷口的风铃。',
    ],
    route: ['town'],
    images: ['lane', 'door', 'town'],
    likes: 163,
    comments: [],
  },
  {
    id: 'route-highland',
    kind: '行程',
    author: 'b',
    place: 'snow',
    title: '从丽江到梅里，三天追光路线',
    theme: '攻略',
    tags: ['云南自驾', '日照金山'],
    body: '先在古城住一晚，第二天去松赞林寺。最后一晚住到观景台附近，把清晨留给雪山。',
    route: ['town', 'city', 'snow'],
    stages: [['town'], ['city'], ['snow']],
    images: ['white', 'city', 'snow'],
    likes: 307,
    comments: [],
  },
  {
    id: 'journal-lake',
    kind: '手帐',
    author: 'c',
    place: 'lake',
    title: '湖面安静得像一张底片',
    theme: '摄影',
    tags: ['湖边散步', '旅行碎片'],
    body: '今天没有赶路。',
    excerpts: [
      '我们在岸边坐了很久。雾慢慢散了，水面上先出现桨的影子，再出现船。',
      '回去的路上，朋友说，我刚刚好像忘了看手机。',
    ],
    route: ['lake'],
    images: ['canoe', 'mirror'],
    likes: 96,
    comments: [],
  },
  {
    id: 'note-travel-light',
    kind: '笔记',
    author: 'd',
    place: 'town',
    title: '住进古城前，先问清行李怎么送',
    theme: '避雷',
    tags: ['丽江住宿', '避雷'],
    body: '从路口到住处，地图上只有几百米。拖着箱子走石板路，才发现这段路有多长。\n\n订房前先问店家最近的下车点，能不能接行李。睡眠浅的话，也记得问房间朝不朝主街。',
    route: ['town'],
    images: ['lantern', 'town'],
    likes: 79,
    comments: [],
  },
]
const noteTags: Record<string, string[]> = {
  n0: ['日照金山', '机位安利'],
  n1: ['古城漫步', '安利'],
  n2: ['周末出逃', '落日'],
  n3: ['徒步', '云南'],
  n4: ['湖边散步', '攻略'],
  n5: ['丽江美食', '安利'],
  n6: ['深圳看展'],
  n7: ['高原旅行'],
  n8: ['梯田摄影'],
  n9: ['周末出逃'],
  n10: ['湖边散步'],
}
// Existing prototype accounts keep their own posts, bookmarks, photos and comments.
export function addCommunitySamples(state: State) {
  if (state.communityEdition === 2) return state
  for (const n of state.posts)
    if (!n.tags && Array.isArray(noteTags[n.id])) n.tags = noteTags[n.id].slice()
  for (const [i, sample] of samples.entries()) {
    const at = state.posts.findIndex((n) => n.id === ['n0', 'route-coast', 'n3', 'n4', 'n2'][i])
    if (
      at < 0 ||
      !state.users.some((u) => u.id === sample.author) ||
      state.posts.some((n) => n.id === sample.id)
    )
      continue
    state.posts.splice(at + 1, 0, structuredClone(sample))
  }
  state.communityEdition = 2
  return state
}
