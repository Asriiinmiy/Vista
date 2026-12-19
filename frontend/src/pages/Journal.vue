<script setup lang="ts">
import { ask } from '../confirm'
import { computed, nextTick, ref, watch, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  Share2,
  LockKeyhole,
  NotebookPen,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Search,
  PenLine,
  Trash2,
  ImagePlus,
  Undo2,
  BookOpen,
} from 'lucide-vue-next'
import { useStore } from '../store'
import { useJournal, photos, caption, type Entry, type Block, type Memo } from '../journal'
import { fmt, instant, date } from '../clock'
import TripTabs from '../components/TripTabs.vue'
import PhotoGallery from '../components/PhotoGallery.vue'
import BookExport from '../components/BookExport.vue'
import JournalPhoto from '../components/JournalPhoto.vue'
import Sheet from '../components/Sheet.vue'
const s = useStore(),
  j = useJournal(),
  route = useRoute(),
  router = useRouter()
const id = String(route.params.id),
  loose = id === 'loose'
const trip = computed(() => s.trips.find((t) => t.id === id))
const entries = computed(() => j.list(id))
const target = computed(() => entries.value.find((e) => e.id === route.query.entry))
const today = date(s.now, j.zoneFor(loose ? null : id, s.today))
const days = computed(() =>
  [
    ...new Set([
      ...(trip.value?.days.map((d) => d.date) || []),
      ...entries.value.map((e) => e.day),
      ...(loose ? [today] : []),
    ]),
  ].sort(),
)
const day = computed(
  () =>
    target.value?.day ||
    days.value.find((d) => d === route.query.day) ||
    (days.value.includes(today) ? today : entries.value[0]?.day || days.value[0] || today),
)
const index = computed(() => days.value.indexOf(day.value)),
  daily = computed(() => entries.value.filter((e) => e.day === day.value))
const album = computed(() => daily.value.flatMap(photos))
const representative = computed(() => album.value[0])
const separate = computed(() => {
  const first = daily.value[0]
  return first && photos(first).length === 1 && blocks(first)[0]?.id === representative.value?.id
})
const q = ref(''),
  search = ref(false),
  zoom = ref(-1),
  expanded = ref<string[]>([])
const found = computed(() =>
  entries.value.filter((e) =>
    [e.day, e.day.slice(5).replace('-', '.'), e.place].join(' ').includes(q.value.trim()),
  ),
)
const scroll = new Map<string, number>()
const rail = ref<HTMLElement>()
function remember() {
  scroll.set(day.value, window.scrollY)
}
function select(d: string) {
  remember()
  search.value = false
  router.replace({ query: { day: d } })
}
function jump(e: Entry) {
  remember()
  search.value = false
  if (route.query.entry === e.id) locate()
  else router.replace(j.url(e))
}
function locate() {
  const node = target.value && document.getElementById('entry-' + target.value.id)
  if (node) {
    node.scrollIntoView({ block: 'nearest' })
    if (node.getBoundingClientRect().height > innerHeight - 160) node.scrollIntoView({ block: 'start' })
  } else if (scroll.has(day.value)) window.scrollTo(0, scroll.get(day.value)!)
  else if (window.scrollY > 150) document.querySelector('.dateRail')?.scrollIntoView({ block: 'start' })
  const active = rail.value?.querySelector<HTMLElement>('[aria-current=date]')
  if (active && rail.value)
    rail.value.scrollLeft = active.offsetLeft - rail.value.clientWidth / 2 + active.clientWidth / 2
}
watch(
  () => [route.fullPath, target.value?.id],
  async () => {
    await nextTick()
    requestAnimationFrame(locate)
  },
  { immediate: true },
)
function start() {
  j.begin({ tripId: trip.value?.id || null, day: day.value })
}
async function erase(e: Entry) {
  if (await ask('删除这笔记录？15 秒内可以撤销。', '删除记录')) {
    s.toast = ''
    await j.remove(e.id)
  }
}
async function undo() {
  const link = await j.undo()
  if (link) router.replace(link)
}
const cover = ref(false),
  title = ref(''),
  front = ref(''),
  file = ref<HTMLInputElement>(),
  busy = ref(false),
  issue = ref('')
let temp = ''
function open() {
  title.value = j.title(id)
  front.value = j.covers[id]?.photo || ''
  issue.value = ''
  cover.value = true
}
function cancel() {
  if (busy.value) return
  if (temp) j.release(temp)
  temp = ''
  cover.value = false
}
onBeforeUnmount(cancel)
async function upload(ev: Event) {
  const input = ev.target as HTMLInputElement,
    f = input.files?.[0]
  if (!f) return
  busy.value = true
  issue.value = ''
  try {
    const src = await j.upload(f)
    if (temp) j.release(temp)
    front.value = temp = src
  } catch (err) {
    issue.value = (err as Error).message
  } finally {
    busy.value = false
    input.value = ''
  }
}
async function update() {
  if (
    !issue.value &&
    !busy.value &&
    (await j.cover(id, { title: title.value.trim(), photo: front.value }))
  ) {
    if (front.value === temp) temp = ''
    cancel()
  }
}
function attached(e: Entry, b: Block) {
  return e.blocks.filter((m): m is Memo => m.kind === 'memo' && m.photoId === b.id)
}
function blocks(e: Entry) {
  return e.blocks.filter(
    (b) => b.kind === 'photo' || (b.text.trim() && !(b.kind === 'memo' && b.photoId)),
  )
}
function hidden(e: Entry, b: Block) {
  return b.kind === 'photo' && photos(e).indexOf(b) >= 5 && !expanded.value.includes(e.id)
}
const touch = ref(0),
  touchY = ref(0)
function track(ev: TouchEvent) {
  touch.value = ev.touches[0].clientX
  touchY.value = ev.touches[0].clientY
}
function swipe(ev: TouchEvent) {
  const delta = ev.changedTouches[0].clientX - touch.value
  const d = days.value[index.value + (delta < 0 ? 1 : -1)]
  if (
    d &&
    Math.abs(delta) > 75 &&
    Math.abs(delta) > Math.abs(ev.changedTouches[0].clientY - touchY.value) * 1.6
  )
    select(d)
}
</script>
<template>
  <Back to="/journals" />
  <template v-if="trip || loose">
    <div class="row between tripHeading">
      <RouterLink class="text" to="/journals"><BookOpen />我的手帐</RouterLink>
      <TripTabs v-if="trip" :trip="id" :day="day" book />
      <VButton v-if="daily.length" class="primary" @click="start"><NotebookPen />记一笔</VButton>
    </div>
    <div class="journalTitle row between">
      <div>
        <h1>{{ j.title(id) }}</h1>
        <small><LockKeyhole /> 仅自己可见　·　{{ entries.length }} 笔</small>
      </div>
      <div class="row flow">
        <BookExport v-if="entries.length" :day="day" :title="j.title(id)" :entries="entries" />
        <VButton
          v-if="entries.length"
          class="icon"
          aria-label="分享手帐"
          title="分享手帐"
          @click="s.open('分享手帐', id)"
          ><Share2
        /></VButton>
        <VButton class="icon" aria-label="改封面" title="改封面" @click="open"><PenLine /></VButton
        ><VButton class="icon" aria-label="按日期或地点查找" @click="search = true"><Search /></VButton>
      </div>
    </div>
    <p v-if="j.error" class="warning">{{ j.error }}</p>
    <div class="dateRail row">
      <VButton class="icon" aria-label="上一天" :disabled="index === 0" @click="select(days[index - 1])">
        <ChevronLeft />
      </VButton>
      <div ref="rail">
        <VButton
          v-for="d in days"
          :key="d"
          :aria-current="day === d ? 'date' : undefined"
          @click="select(d)"
        >
          {{ fmt(instant(d), 'MM.dd') }} <i v-if="entries.some((e) => e.day === d)" />
        </VButton>
      </div>
      <VButton
        class="icon"
        aria-label="下一天"
        :disabled="index === days.length - 1"
        @click="select(days[index + 1])"
      >
        <ChevronRight />
      </VButton>
    </div>
    <div class="spread" @touchstart.passive="track" @touchend.passive="swipe">
      <section class="folio">
        <div class="folioDate">
          <b>{{ fmt(instant(day), 'MM.dd') }}</b>
          <div>
            {{ fmt(instant(day), 'yyyy　cccc') }}
            <p>
              {{
                [...new Set(daily.map((e) => e.place).filter(Boolean))].slice(0, 3).join(' · ') ||
                j.title(id)
              }}
            </p>
          </div>
        </div>
        <VButton
          v-if="representative"
          class="print heroPrint"
          :class="[representative.tape, { desktop: !separate }]"
          @click="zoom = 0"
        >
          <JournalPhoto :name="representative.src" /><span v-if="representative.caption">{{
            representative.caption
          }}</span>
        </VButton>
        <div v-else class="blankLeaf"><BookOpen />{{ daily.length ? '旅途短笺' : '留白的一天' }}</div>
        <div class="pageNo">VISTA　 /　 TRAVEL JOURNAL　　{{ String(index + 1).padStart(2, '0') }}</div>
      </section>
      <section class="memories">
        <article
          v-for="e in daily"
          :key="e.id"
          :id="'entry-' + e.id"
          :class="{ located: target?.id === e.id }"
        >
          <div class="entryTitle row">
            <time>{{ e.time }}</time><span v-if="e.place"><MapPin /> {{ e.place }}</span>
            <details>
              <summary aria-label="记录选项">更多</summary>
              <VButton class="icon" aria-label="编辑记录" @click="j.begin({}, e)"><PenLine /></VButton>
              <VButton class="icon" aria-label="删除记录" @click="erase(e)"><Trash2 /></VButton>
            </details>
          </div>
          <div class="blocks">
            <template v-for="b in blocks(e)" :key="b.id">
              <template v-if="b.kind === 'photo'">
                <div
                  v-if="!hidden(e, b) && (!separate || b.id !== representative?.id)"
                  :class="{ mainPhoto: photos(e)[0] === b && photos(e).length !== 2 }"
                >
                  <VButton
                    class="print"
                    :class="b.tape"
                    @click="zoom = album.findIndex((p) => p.id === b.id)"
                  >
                    <JournalPhoto :name="b.src" /><span v-if="b.caption">{{ b.caption }}</span>
                  </VButton>
                  <VButton
                    v-for="m in attached(e, b)"
                    :key="m.id"
                    :class="['memo', m.shape, m.color]"
                    @click="j.begin({}, e, m.id)"
                  >
                    {{ m.text }}
                  </VButton>
                </div>
                <template v-else-if="separate && b.id === representative?.id">
                  <VButton
                    v-if="blocks(e).length === 1"
                    class="text"
                    @click="zoom = album.findIndex((p) => p.id === b.id)"
                  >
                    <ImagePlus />查看当天照片
                  </VButton>
                  <VButton
                    v-for="m in attached(e, b)"
                    :key="m.id"
                    :class="['memo', m.shape, m.color]"
                    @click="j.begin({}, e, m.id)"
                  >
                    {{ m.text }}
                  </VButton>
                </template></template
              >
              <VButton
                v-else-if="b.kind === 'memo'"
                :class="['memo', b.shape, b.color]"
                @click="j.begin({}, e, b.id)"
              >
                {{ b.text }}
              </VButton>
              <p v-else class="prose">
                {{
                  b.text.length > 400 && !expanded.includes(e.id) ? b.text.slice(0, 400) + '…' : b.text
                }}
              </p>
            </template>
          </div>
          <VButton
            v-if="
              (photos(e).length > 5 || e.blocks.some((b) => b.kind === 'body' && b.text.length > 400)) &&
              !expanded.includes(e.id)
            "
            class="text"
            @click="expanded.push(e.id)"
          >
            展开全部
          </VButton>
          <div v-if="e.stamp" class="stamp">
            <span>{{ e.place.slice(0, 7) || 'Vista' }}</span>{{ e.day.replaceAll('-', '.') }}
          </div>
          <small v-if="e.updatedAt !== e.createdAt" class="edited"
            >{{ fmt(e.updatedAt, 'yyyy.MM.dd HH:mm', e.zone) }} 编辑 · {{ e.zone }}</small
          >
        </article>
        <div v-if="!daily.length" class="empty">
          <p>给这一天，留一句话吧</p>
          <VButton class="primary" @click="start">
            <NotebookPen />{{ entries.length ? '记下这一天' : '记下第一笔' }}
          </VButton>
        </div>
      </section>
    </div>

    <VButton class="toast" v-if="j.trash" @click="undo"><Undo2 />已删除 · 撤销删除</VButton>
    <PhotoGallery
      v-if="zoom >= 0"
      v-model="zoom"
      viewer
      journal
      :images="album.map((p) => p.src)"
      :captions="album.map((p) => p.caption)"
      alt="手帐照片"
      @close="zoom = -1"
    />
    <Sheet v-if="search" title="查找手帐" @close="search = false">
      <VInput unstyled type="search" autofocus v-model="q" placeholder="地点或日期，如 巷口、01.12" />
      <VButton class="line" v-for="e in found" :key="e.id" @click="jump(e)">
        <small>{{ e.day }}　{{ e.time }}</small
        ><span class="grow truncate">{{ e.place || caption(e) }}</span
        ><ChevronRight />
      </VButton>
      <p v-if="!found.length" class="empty">没找到这一笔，试试日期或地点的关键词。</p>
    </Sheet>
    <Sheet v-if="cover" title="编辑封面" @close="cancel">
      <form class="stack" @submit.prevent="update">
        <label>手帐标题<VInput unstyled v-model="title" maxlength="48" /></label>
        <JournalPhoto v-if="front" :name="front" class="banner" />
        <input
          hidden
          ref="file"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          aria-label="封面照片"
          @change="upload"
        />
        <div class="row">
          <VButton class="soft" type="button" :disabled="busy" @click="file?.click()">更换照片</VButton
          ><VButton
            class="text"
            type="button"
            @click="
              () => {
                front = ''
                issue = ''
              }
            "
          >
            使用默认封面
          </VButton>
        </div>
        <small>仅更改私人手帐，行程名保持原样。</small>
        <p v-if="issue || j.error" class="warning">{{ issue || j.error }}</p>
        <VButton :disabled="busy || !!issue" class="primary">{{
          busy ? '写入中…' : '保存封面'
        }}</VButton>
      </form>
    </Sheet>
  </template>
  <p class="empty" v-else>手帐不存在或无权查看　<RouterLink to="/journals">我的手帐</RouterLink></p>
</template>
