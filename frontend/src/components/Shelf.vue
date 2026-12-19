<script setup lang="ts">
import { computed } from 'vue'
import { LockKeyhole, NotebookPen, BookOpen, ChevronDown } from 'lucide-vue-next'
import { useStore } from '../store'
import { useJournal, caption } from '../journal'
import JournalPhoto from './JournalPhoto.vue'
defineProps<{ compact?: boolean }>()
const s = useStore(),
  j = useJournal()
const books = computed(() =>
  [...s.trips.map((t) => t.id), 'loose'].sort(
    (a, b) => Number(!!j.list(b).length) - Number(!!j.list(a).length),
  ),
)
function place(id: string) {
  const recorded = j.list(id).find((e) => e.place.trim())?.place
  if (recorded) return recorded
  const t = s.trips.find((t) => t.id === id)
  const planned = t?.items.find((i) => i.place && (i.sharePlace || t.owner === s.me.id))
  return planned?.place ? s.place(planned.place)?.name : ''
}
function range(id: string) {
  const t = s.trips.find((t) => t.id === id),
    days = t?.days.map((d) => d.date) || j.list(id).map((e) => e.day)
  if (!days.length) return '旅程之外'
  return (
    days[0].replaceAll('-', '.') +
    (days.length > 1 ? ' — ' + days.at(-1)!.slice(5).replace('-', '.') : '')
  )
}
</script>
<template>
  <section class="shelf" :class="{ compact }">
    <div class="row between pageTitle">
      <div>
        <component :is="compact ? 'h2' : 'h1'">我的手帐</component
        ><small><LockKeyhole /> 仅自己可见 · {{ j.entries.length }} 笔</small>
      </div>
      <RouterLink v-if="compact" class="text" to="/journals"
        ><BookOpen aria-hidden="true" />全部手帐</RouterLink
      >
      <VButton v-else class="primary" @click="j.begin()"><NotebookPen />记一笔</VButton>
    </div>
    <p class="warning" v-if="j.error">{{ j.error }}</p>
    <details v-if="!compact && j.unfinished.length" class="draftList">
      <summary>未完成的随记 · {{ j.unfinished.length }}<ChevronDown aria-hidden="true" /></summary>
      <VButton
        v-for="e in j.unfinished"
        :key="e.id"
        class="line"
        @click="j.begin({}, undefined, '', e.id)"
      >
        <span class="grow truncate">{{ j.title(e.tripId || 'loose') }} · {{ e.day }} {{ e.place }}</span>
        <NotebookPen />续写
      </VButton>
    </details>
    <div class="books">
      <RouterLink v-for="(id, index) in books" :key="id" class="book" :to="'/journals/' + id">
        <div class="cloth" :class="{ illustrated: j.front(id) }">
          <JournalPhoto v-if="j.front(id)" :name="j.front(id)" alt="" />
          <svg v-else viewBox="0 0 320 165" aria-hidden="true" fill="none" stroke="currentColor">
            <path
              d="M-10 96 42 76 58 78 96 56 108 59 139 35 157 25 172 45 181 43 198 61 208 64 220 72 241 69 296 102 333 99M157 25l-7 22-12 13 7 1-13 14 44-25-8 2-10-22M0 154l53-43 30-7 31-12 32 6 37-14 27-2 15-5 15 4 20-10 16 1 52-16M-2 115l20 2 20-6 16 2m34-7 29 7 25-3 17 3 39-14 8 2 19-8 18 2 27-5 50 9"
            />
            <path
              opacity=".5"
              d="M-5 162 40 131 74 120 116 136 176 120 225 127 320 87M0 74 26 81 50 69 76 66 98 46 110 48 144 31 182 57 199 51 207 55 252 40 310 61 320 58"
            />
          </svg>
          <span>VISTA　 /　{{ String(index + 1).padStart(2, '0') }}</span>
          <h3>
            <strong v-for="(part, k) in j.title(id).split(' · ')" :key="k"
              >{{ k ? ' · ' : '' }}{{ part }}</strong
            >
          </h3>
          <small>{{ range(id) }}</small><small v-if="place(id)" class="bookPlace truncate">{{
            place(id)
          }}</small>
        </div>
        <div class="row bookMeta">
          <component :is="j.list(id).length ? BookOpen : NotebookPen" aria-hidden="true" />
          <span>{{ j.list(id).length ? j.list(id).length + ' 笔记录' : '记下第一笔' }}</span>
        </div>
      </RouterLink>
    </div>
    <div v-if="j.recent.length" class="recent">
      <h3>最近记录</h3>
      <RouterLink
        v-for="entry in j.recent.slice(0, compact ? 1 : 4)"
        :key="entry.id"
        class="line"
        :to="j.url(entry)"
        ><small>{{ entry.day.slice(5).replace('-', '.') }}　{{ entry.time }}</small
        ><span class="truncate grow">{{ caption(entry) }}</span
        ><small class="desktop">{{ entry.place }}</small></RouterLink
      >
    </div>
  </section>
</template>
<style scoped>
.draftList {
  margin-bottom: 16px;
  color: var(--action);
}
.draftList summary {
  cursor: pointer;
  line-height: 44px;
}
.draftList button {
  width: 100%;
  text-align: left;
  font-size: 14px;
}
.book .bookMeta {
  gap: 7px;
}
.bookMeta svg {
  width: 16px;
  height: 16px;
}
.recent a:hover {
  background: var(--mist);
}
.book:hover .bookMeta {
  color: var(--action);
}
</style>
