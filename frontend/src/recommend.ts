import type { Post, User } from './model'
import { tagsOf } from './stories'
// No location inference or private travel data.
export function rank(post: Post, me: User, now: number, mode: string, likes: number) {
  const affinity = tagsOf(post).filter((t) => me.interests?.includes(t)).length
  if (!post.createdAt) return Number(affinity > 0)
  if (mode === '最新' || mode === '同城') return post.createdAt
  const hours = Math.max(0, (now - post.createdAt) / 3600000)
  const heat = Math.log1p(post.likes + likes + post.comments.length * 2) / (1 + hours / 72)
  if (mode === '热门') return heat
  return (
    2 * affinity +
    Number(me.follows.includes(post.author)) +
    Number(me.favorites.includes(post.id)) * 0.5 +
    1 / (1 + hours / 36) +
    Math.min(heat, 2) * 0.4
  )
}
