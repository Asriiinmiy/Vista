import { computed } from 'vue'
import { useStore } from './store'
import type { Post } from './model'

export function useRelated(id: () => string) {
  const s = useStore()
  const heat = (n: Post) => n.likes + s.likes(n.id) + n.comments.length * 2
  const related = computed(() =>
    s.db.posts.filter(
      (n) =>
        n.audience !== 'personal' &&
        !s.me.blocked?.includes(n.author) &&
        (n.place === id() || n.route.includes(id()) || n.stages?.some((day) => day.includes(id()))),
    ),
  )
  const groups = computed(() =>
    ['笔记', '行程', '手帐']
      .map((kind) => ({
        kind,
        items: related.value
          .filter((n) => (n.kind || '笔记') === kind)
          .sort((a, b) => heat(b) - heat(a) || (b.createdAt || 0) - (a.createdAt || 0)),
      }))
      .filter((g) => g.items.length),
  )
  return { related, groups, heat }
}
