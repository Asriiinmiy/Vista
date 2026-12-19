export type ID = string
export interface User {
  reputation?: string
  id: ID
  name: string
  avatar: string
  bio?: string
  interests?: string[]
  hiddenTopics?: string[]
  noPersonal?: boolean
  skipped?: string[]
  blocked?: ID[]
  hideJournal?: boolean
  quietReminders?: boolean
  hideBadge?: boolean
  lightGlass?: number
  darkGlass?: number
  lastAccess?: number
  follows: ID[]
  favorites: ID[]
  likes: ID[]
}
export interface Spot {
  lat?: number
  lng?: number
  id: ID
  name: string
}
export type Guide = {
  region?: string
  alias?: string
  months: string
  cost: string
  transit: string
  stay: string
  lat?: number
  lng?: number
  sample?: boolean
}
export interface Place {
  guide?: Guide
  id: ID
  name: string
  city: string
  theme: string
  photo: string
  title: string
  spots: Spot[]
}
export interface Remark {
  id: ID
  user: ID
  text: string
  mention?: string
  reply?: ID
  parent?: ID
  medium?: 'image' | 'video'
  at?: number
  reported?: boolean
  local?: string
}
export interface Observation {
  backfill?: boolean
  comments?: Remark[]
  id: ID
  place: ID
  spot: ID
  user: ID
  observedAt: number
  createdAt: number
  fields: Record<string, string>
  text: string
  images: string[]
  helpful: ID[]
  changed: ID[]
  reports: ID[]
}
export type StoryKind = '笔记' | '行程' | '手帐'
export interface Post {
  seen?: boolean
  position?: number
  reason?: string
  createdAt?: number
  audience?: string
  kind?: StoryKind
  tags?: string[]
  stages?: string[][]
  excerpts?: string[]
  id: ID
  author: ID
  place: ID
  title: string
  body: string
  theme: string
  images: string[]
  likes: number
  captions?: string[]
  route: ID[]
  comments: Remark[]
}
export interface Application {
  answer?: string
  id: ID
  user: ID
  state: '待审核' | '已通过' | '已拒绝' | '已撤回' | '已退出'
}
export interface Membership {
  user: ID
  edit: boolean
}
export interface Group {
  members: Membership[]
  options: ID[]
  votes: Record<ID, ID>
  chat: { user: ID; text: string; at: number }[]
}
export interface Recruitment {
  invited?: boolean
  question?: string
  memberCount?: number
  paused?: boolean
  closed?: boolean
  id: ID
  owner: ID
  name: string
  interest: string
  place: ID
  start: string
  end: string
  from: string
  limit: number
  budget: number
  pace: string
  body: string
  trip: ID
  apps: Application[]
  group: Group
}
export interface Reminder {
  user: ID
  event: '出门' | '出发' | '入住' | '退房' | '入场' | '集合' | '开始'
  minutes: number
  custom?: number
  version: number
  since: number
  again?: boolean
  road?: number
  buffer?: number
  manual?: number
}
export interface Reservation {
  code?: string
  from?: string
  to?: string
  terminal?: string
  gate?: string
  seat?: string
  address?: string
  meeting?: string
  meetAt?: number
  boarding?: string
}
export interface TripItem extends Reservation {
  transfer?: import('./routing').Transfer
  stayMinutes?: number
  id: ID
  kind: string
  name: string
  place?: ID
  date: string
  start?: number
  end?: number
  zone: string
  toZone: string
  price: number
  currency: string
  costType: string
  note: string
  locked: boolean
  status: string
  shareTime: boolean
  sharePlace: boolean
  reminders: Reminder[]
}
export interface TripDay {
  id: ID
  date: string
}
export interface Trip {
  role?: 'edit' | 'view'
  changes?: string[]
  participants?: { id: string; name: string; avatar: string; role: string; state: string }[]
  backlog?: TripItem[]
  archived?: boolean
  subscription?: number
  checkins?: Record<string, number>
  id: ID
  owner: ID
  name: string
  days: TripDay[]
  items: TripItem[]
  version: number
  photo: string
}
export interface Notification {
  ends?: number
  id: ID
  user: ID
  text: string
  url: string
  at: number
  read: boolean
}
export interface PlanDraft {
  trip: Trip
  original?: ID
  day?: string
  source: string
}
export interface State {
  schemaVersion: number
  user: ID
  fixed: number | null
  users: User[]
  places: Place[]
  discussions?: Record<string, Remark[]>
  observations: Observation[]
  posts: Post[]
  communityEdition?: number
  noteDrafts?: Record<
    string,
    Pick<Post, 'title' | 'body' | 'theme' | 'place' | 'images' | 'tags' | 'audience'>
  >
  mates: Recruitment[]
  trips: Trip[]
  messages: Notification[]
}
