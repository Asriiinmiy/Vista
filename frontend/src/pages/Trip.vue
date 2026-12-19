<script setup lang="ts">
import type { Stage } from '../routing'
import JourneyMap from '../components/JourneyMap.vue'
import { Ellipsis, ChevronRight } from 'lucide-vue-next'
import { ask } from '../confirm'
import RangeCalendar from '../components/RangeCalendar.vue'
import PlacePicker from '../components/PlacePicker.vue'
import Collaborators from '../components/Collaborators.vue'
import { item, shifted, dayItems } from '../travel'
import type { Place, Trip } from '../model'
import { onMounted, onBeforeUnmount, computed, ref, nextTick, watch, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  Share2,
  Copy,
  Plus,
  Sparkles,
  TrainFront,
  NotebookPen,
  PencilLine,
  AlarmClock,
} from 'lucide-vue-next'
import { useStore } from '../store'
import { fmt, instant, minute, date, plus, uid } from '../clock'
import { ride, hotel, departure, publicCopy, shared, clone, totals, ordered, triggers } from '../travel'
import type { TripItem } from '../model'
import TripTimeline from '../components/TripTimeline.vue'
import BookingEditor from '../components/BookingEditor.vue'
import Sheet from '../components/Sheet.vue'
import PlaceSummary from '../components/PlaceSummary.vue'
import { useJournal } from '../journal'
import TripTools from '../components/TripTools.vue'
import TripTabs from '../components/TripTabs.vue'
const j = useJournal()
const s = useStore(),
  router = useRouter(),
  route = useRoute()
function remember(i?: TripItem) {
  closeDetail()
  j.begin({ tripId: trip.value.id, day: day.value, item: i, place: i?.name })
}
const raw = computed(() => s.trips.find((t) => t.id === route.params.id)!)
const own = computed(() => raw.value?.owner === s.me.id)
const trip = computed(() =>
  own.value
    ? raw.value
    : {
        ...raw.value,
        items: raw.value.items
          .filter((i) => i.shareTime || i.sharePlace)
          .map((i) => ({ ...shared(i), reminders: i.reminders.filter((r) => r.user === s.me.id) })),
      },
)
const stages = ref<Stage[]>([])
function fromMap(id: string) {
  section.value = 'day'
  selected.value = id
  nextTick(() => document.getElementById('item-' + id)?.scrollIntoView({ block: 'nearest' }))
}
const canEdit = computed(() => own.value || raw.value?.role === 'edit')
const day = ref(''),
  selected = ref(''),
  editor = ref(false),
  creating = ref(false),
  narrow = ref(false)
const chosen = computed(() => trip.value.items.find((i) => i.id === selected.value))
const train = computed(
  () => ordered(trip.value.items.filter((i) => ride(i) && i.status !== '已取消' && i.start! > s.now))[0],
)
const leave = computed(
  () =>
    train.value &&
    departure(
      train.value,
      train.value.reminders.find((r) => r.user === s.me.id),
    ),
)
const members = computed(() => [
  ...new Set([
    raw.value.owner,
    ...s.db.mates
      .filter((m) => m.trip === raw.value.id)
      .flatMap((m) => m.group.members.map((a) => a.user)),
  ]),
])

function selectDay(d: string, id = '') {
  day.value = d
  nextTick(() => {
    const list = document.querySelector<HTMLElement>('.days'),
      node = list?.querySelector<HTMLElement>('.on')
    if (list && node && list.scrollWidth > list.clientWidth)
      list.scrollLeft +=
        node.getBoundingClientRect().left -
        list.getBoundingClientRect().left -
        (list.clientWidth - node.offsetWidth) / 2
  })
  const cached = readView(d).selected
  selected.value =
    id ||
    trip.value.items.find((i) => i.date === d && i.id === cached)?.id ||
    ordered(trip.value.items.filter((i) => i.date === d && i.status !== '已取消'))[0]?.id ||
    trip.value.items.find((i) => i.date === d)?.id ||
    ''
  editor.value = false
  narrow.value = false
}
watch(
  () => route.fullPath,
  () => {
    if (!raw.value) return
    const found = trip.value.items.find((i) => i.id === (route.query.item || route.query.selected))
    selectDay(
      found?.date ||
        trip.value.days.find((a) => a.date === route.query.day)?.date ||
        (typeof route.query.day === 'string' &&
        j.list(trip.value.id).some((e) => e.day === route.query.day)
          ? route.query.day
          : trip.value.days[0].date),
      found?.id,
    )
    if (route.query.item && found) narrow.value = true
  },
  { immediate: true },
)
const journey = ref<InstanceType<typeof JourneyMap>>()
async function go(d: string) {
  if (
    d !== day.value &&
    journey.value?.dirty &&
    own.value &&
    !(await ask('切换日期将放弃尚未保存的路线调整。', '放弃调整'))
  )
    return
  rememberView()
  section.value = 'day'
  selectDay(d)
  router.replace({ query: { day: d } })
}
function closeDetail() {
  narrow.value = false
  if (route.query.item) {
    router.replace({
      query: { ...route.query, item: undefined, selected: selected.value, day: day.value },
    })
  }
}
function pick(i: TripItem) {
  selected.value = i.id
  narrow.value = true
}
const editedSnapshot = ref<TripItem>()
const editingVersion = ref(0)
const copyOnSave = ref(false)
const latestItem = computed(() => trip.value.items.find((i) => i.id === editedSnapshot.value?.id))
const changedItem = computed(
  () =>
    !!editedSnapshot.value && JSON.stringify(editedSnapshot.value) !== JSON.stringify(latestItem.value),
)
function keepDraft() {
  if (changedItem.value) {
    if (!canEdit.value || resumed.value) return
    copyOnSave.value = true
    creating.value = true
    editedSnapshot.value = undefined
  }
  editingVersion.value = raw.value.version
  s.writeError = ''
}
function refreshEditor() {
  if (!latestItem.value) return
  editedSnapshot.value = clone(latestItem.value)
  editingVersion.value = raw.value.version
  s.writeError = ''
  editorRevision.value++
}
const editorRevision = ref(0)
function edit(create = false) {
  editingVersion.value = raw.value.version
  copyOnSave.value = false
  editedSnapshot.value = create ? undefined : clone(chosen.value!)
  creating.value = create
  editor.value = true
}
async function save(i: TripItem) {
  if (editingVersion.value !== raw.value.version) {
    s.writeError =
      '行程已有新版本。' + (raw.value.changes?.[0] || '') + '。输入仍保留，关闭后可重新查看。'
    return
  }
  if (copyOnSave.value) {
    if (!canEdit.value) return
    i.id = uid()
    i.reminders = []
  }
  const t = clone(raw.value),
    idx = t.items.findIndex((a) => a.id === i.id)
  if (resumed.value) t.backlog = t.backlog?.filter((b) => b.id !== i.id)
  if (!canEdit.value) {
    if (idx < 0) return
    t.items[idx].reminders = [
      ...t.items[idx].reminders.filter((r) => r.user !== s.me.id),
      ...i.reminders.filter((r) => r.user === s.me.id),
    ]
  } else {
    if (!own.value) {
      i.sharePlace = true
      i.shareTime = true
    }
    if (!i.shareTime) i.reminders = i.reminders.filter((r) => r.user === s.me.id)
    if (idx < 0) t.items.push(i)
    else t.items[idx] = i
    if (hotel(i) && i.end) {
      const last = date(i.end, i.toZone)
      while (t.days.at(-1)!.date < last) t.days.push({ id: uid(), date: plus(t.days.at(-1)!.date, 1) })
    }
  }
  suggestCover(t)
  t.version++
  if (!(await s.commitTrip(t, editingVersion.value, canEdit.value ? '' : i.id))) return
  resumed.value = undefined
  section.value = 'day'
  selectDay(i.date, i.id)
  router.replace({ query: { day: i.date, selected: i.id } })
  s.say('已保存')
}
async function remove() {
  if (resumed.value) return void (s.writeError = '请先重新安排日期再删除')
  if (!canEdit.value || !(await ask('删除这项安排与关联提醒？', '删除安排'))) return
  const t = clone(raw.value)
  t.items = t.items.filter((i) => i.id !== selected.value)
  t.version++
  if (!(await s.commitTrip(t, editingVersion.value))) return
  editor.value = false
  closeDetail()
  go(day.value)
}
async function move(a: TripItem, b: TripItem) {
  if (!canEdit.value || a.locked || b.locked) return
  if (
    !own.value &&
    [a, b].some((i) => i.kind !== '景点' || !i.sharePlace || !i.shareTime || i.status !== '计划中')
  )
    return s.say('仅能调整完整共享、未锁定的景点')
  const next = clone(raw.value)
  a = next.items.find((i) => i.id === a.id)!
  b = next.items.find((i) => i.id === b.id)!
  if (a.start && b.start) {
    const delta = b.start - a.start
    if (
      !(await ask(
        '交换时间？' +
          a.name +
          ' 改为 ' +
          fmt(b.start, 'HH:mm', a.zone) +
          '，' +
          b.name +
          ' 改为 ' +
          fmt(a.start, 'HH:mm', b.zone) +
          '。',
        '交换时间',
      ))
    )
      return
    for (const [i, v] of [
      [a, delta],
      [b, -delta],
    ] as const) {
      i.start! += v
      if (i.end) i.end += v
      i.reminders.forEach((r) => {
        r.since = s.now
        r.version++
      })
    }
  } else {
    const items = next.items,
      x = items.indexOf(a),
      y = items.indexOf(b)
    items[x] = b
    items[y] = a
  }
  next.version++
  await s.commitTrip(next, next.version - 1)
}
function remaining(at: number) {
  const n = Math.ceil((at - s.now) / minute)
  return n >= 1440
    ? '还有 ' + Math.floor(n / 1440) + ' 天 ' + Math.floor((n % 1440) / 60) + ' 小时'
    : n > 90
      ? '还有 ' + Math.floor(n / 60) + ' 小时 ' + (n % 60) + ' 分钟'
      : '还有 ' + n + ' 分钟'
}
async function copy() {
  const t = publicCopy(trip.value, s.me.id)
  if (!(await s.commitTrip(t))) return
  router.push('/trips/' + t.id)
  s.say('已复制公开时间和地点')
}
const compact = ref(matchMedia('(max-width: 800px)').matches)
const media = matchMedia('(max-width: 800px)')
function resize() {
  compact.value = media.matches
}
media.addEventListener('change', resize)
onUnmounted(() => media.removeEventListener('change', resize))
const detailOpen = computed(() => !!chosen.value && narrow.value && !editor.value)
watch(
  () => raw.value?.version,
  () => {
    if (!raw.value) return
    if (!raw.value.days.some((d) => d.date === day.value) && !editor.value)
      selectDay(raw.value.days[0].date)
    if (editor.value && editingVersion.value !== raw.value.version)
      s.writeError = '同行人更新了当前行程，输入仍保留。请核对新版本。'
  },
)
const active = computed(() => (creating.value ? undefined : editedSnapshot.value))
const panel = ref(''),
  ordering = ref(false),
  moving = ref<string[]>([]),
  sending = ref(false)
const initialKind = ref('景点'),
  undo = ref<Trip>(),
  undoneVersion = ref(0)
const scale = [29, 56, 87],
  level = ref(1),
  height = ref(56),
  drag = ref<number>(),
  startHeight = ref(56)
const scroller = ref<HTMLElement>()
function key(d = day.value) {
  return ['vista-view', s.me.id, trip.value.id, d].join(':')
}
function readView(d: string) {
  try {
    return JSON.parse(sessionStorage.getItem(key(d)) || '{}') || {}
  } catch {
    return {}
  }
}
function rememberView() {
  if (raw.value)
    sessionStorage.setItem(
      key(),
      JSON.stringify({
        selected: selected.value,
        level: level.value,
        y: scroller.value?.scrollTop || 0,
      }),
    )
}
function restore() {
  const saved = readView(day.value)
  if (
    !route.query.item &&
    !route.query.selected &&
    trip.value.items.some((i) => i.id === saved.selected && i.date === day.value)
  )
    selected.value = saved.selected
  snap(saved.level ?? (trip.value.items.some((i) => i.date === day.value) ? 1 : 2))
  nextTick(() => {
    if (scroller.value) scroller.value.scrollTop = saved.y || 0
  })
}
onMounted(() => {
  if (raw.value) {
    restore()
    if (route.query.later) snap(1)
  }
})
onBeforeUnmount(rememberView)
watch(day, () => {
  ordering.value = false
  moving.value = []
  restore()
})
function snap(n: number) {
  level.value = n
  height.value = scale[n]
}
function down(e: PointerEvent) {
  if (!e.isPrimary) return
  drag.value = e.clientY
  startHeight.value = height.value
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}
function slide(y: number) {
  if (drag.value == null) return
  height.value = Math.min(
    90,
    Math.max(25, startHeight.value + ((drag.value - y) / window.innerHeight) * 100),
  )
}
function release() {
  if (drag.value == null) return
  drag.value = undefined
  snap(
    Math.abs(height.value - startHeight.value) < 1
      ? (level.value + 1) % 3
      : height.value < 42
        ? 0
        : height.value < 72
          ? 1
          : 2,
  )
}
function pull(e: TouchEvent) {
  if (scroller.value?.scrollTop === 0 && e.touches.length === 1) {
    drag.value = e.touches[0].clientY
    startHeight.value = height.value
  }
}
function pulling(e: TouchEvent) {
  if (drag.value == null) return
  if (e.touches[0].clientY <= drag.value || scroller.value?.scrollTop) {
    drag.value = undefined
    return
  }
  if (e.cancelable) e.preventDefault()
  slide(e.touches[0].clientY)
}
function endPull() {
  if (height.value === startHeight.value) drag.value = undefined
  else release()
}
const section = ref(route.query.later ? 'later' : 'day')
const nextStage = computed(
  () => stages.value[stages.value.findIndex((v) => v.item.id === selected.value) + 1],
)
function openEditor(kind: string) {
  initialKind.value = kind
  panel.value = ''
  edit(true)
}
async function persist(t: Trip) {
  if (sending.value) return false
  sending.value = true
  const old = clone(raw.value)
  try {
    const version = t.version++
    if (!(await s.commitTrip(t, version))) return false
    undo.value = old
    undoneVersion.value = version + 1
    return true
  } finally {
    sending.value = false
  }
}
async function cancelChange() {
  if (!undo.value || raw.value.version !== undoneVersion.value) return s.say('行程已更新，请重新核对')
  const t = clone(undo.value)
  t.version = raw.value.version
  if (await persist(t)) {
    undo.value = undefined
    await go(t.days.some((d) => d.date === day.value) ? day.value : t.days[0].date)
  }
}
function suggestCover(t: Trip) {
  if (!own.value || !/^\d{2}月\d{2}日出发$/.test(t.name)) return
  const id = t.items.find((i) => i.place)?.place
  const first = id && s.place(id)
  if (!first) return
  t.name = first.name + ' · ' + t.days.length + '日游'
  t.photo = first.photo
}
async function addPlace(p: Place) {
  const t = clone(raw.value),
    i = item(day.value, '景点', p.name, { place: p.id, shareTime: !!t.role, sharePlace: !!t.role })
  if (section.value === 'later') (t.backlog ??= []).push(i)
  else t.items.push(i)
  suggestCover(t)
  if (await persist(t)) {
    selected.value = i.id
    panel.value = ''
    snap(1)
    nextTick(() => fromMap(i.id))
  }
}
const range = ref({ a: '', b: '', n: 0 }),
  title = ref(''),
  revision = ref(0)
function dates() {
  revision.value = trip.value.version
  title.value = trip.value.name
  range.value = {
    a: trip.value.days[0].date,
    b: trip.value.days.at(-1)!.date,
    n: trip.value.days.length,
  }
  panel.value = '旅行日期'
}
const displaced = computed(() =>
  trip.value.items.filter(
    (i) =>
      i.date < range.value.a ||
      i.date > range.value.b ||
      (hotel(i) && i.end && date(i.end, i.toZone) > range.value.b),
  ),
)
async function reschedule() {
  if (revision.value !== trip.value.version) return s.say('有新修改，请重新确认日期')
  const t = clone(raw.value)
  t.name = title.value.trim() || t.name
  t.days = Array.from({ length: range.value.n }, (_, n) => {
    const d = plus(range.value.a, n)
    return t.days.find((v) => v.date === d) || { id: uid(), date: d }
  })
  t.backlog = [...(t.backlog || []), ...displaced.value]
  t.items = t.items.filter((i) => !displaced.value.some((v) => i.id === v.id))
  if (await persist(t)) {
    panel.value = ''
    await go(t.days[0].date)
  }
}
async function relocate(dayTo: string) {
  const t = clone(raw.value)
  for (const i of [...t.items, ...(t.backlog || [])].filter((i) => moving.value.includes(i.id))) {
    if (
      (!own.value && (!i.sharePlace || !i.shareTime)) ||
      i.locked ||
      ride(i) ||
      hotel(i) ||
      i.kind === '门票预约'
    ) {
      s.say('票宿和锁定安排请单独编辑')
      return
    }
    t.items = t.items.filter((v) => v.id !== i.id)
    t.backlog = t.backlog?.filter((v) => v.id !== i.id)
    if (dayTo) {
      const next = shifted(i, dayTo)
      if (i.start) next.start = instant(dayTo, fmt(i.start, 'HH:mm', i.zone), i.zone)
      if (i.end && next.start && i.start) next.end = next.start + i.end - i.start
      if (i.start && !Number.isFinite(next.start))
        return void (s.writeError = '目标日期没有这个当地时间，请单独选择')
      for (const r of next.reminders) {
        r.version++
        r.since = s.now
      }
      t.items.push(next)
    } else (t.backlog ??= []).push(i)
  }
  if (await persist(t)) {
    panel.value = ''
    moving.value = []
    ordering.value = false
    if (dayTo) await go(dayTo)
  }
}
async function deleteTrip() {
  if (!own.value) return
  if (
    j.list(trip.value.id).length ||
    j.unfinished.some((e) => e.tripId === trip.value.id) ||
    s.db.mates.some((m) => m.trip === trip.value.id)
  )
    return void (s.writeError = '这趟旅行关联了手帐或招募，请改用归档保留关联。')
  if (
    !(await ask(
      '确认删除「' + trip.value.name + '」及所有安排、邀请和提醒？此操作不可撤销。',
      '删除行程',
    ))
  )
    return
  const id = trip.value.id
  if (s.online) {
    if (!(await s.write('/trips/' + id + '?version=' + trip.value.version, undefined, 'DELETE'))) return
  } else s.db.trips = s.db.trips.filter((t) => t.id !== id)
  await router.replace('/trips')
}
const resumed = ref<TripItem>()
function resume(i: TripItem) {
  if (!i.locked && !hotel(i) && !ride(i) && i.kind !== '门票预约') {
    moving.value = [i.id]
    panel.value = '移动安排'
    return
  }
  resumed.value = clone(i)
  panel.value = ''
  edit(true)
}
</script>
<template>
  <div
    v-if="raw"
    class="planner"
    :class="{ dragging: drag != null, folded: compact && level === 0 }"
    :style="{ '--portion': height + '%' }"
  >
    <div class="land">
      <span
        v-if="
          chosen &&
          (!chosen.place || !s.place(chosen.place)?.guide?.lat || s.place(chosen.place)?.guide?.sample)
        "
        class="noFix"
        >{{ chosen.name }} · 暂无坐标</span
      ><JourneyMap
        ref="journey"
        :key="trip.id + day"
        :trip="trip"
        :day="day"
        :selected="selected"
        @select="fromMap"
        @plan="stages = $event"
      />
    </div>
    <div class="plannerTop row">
      <Back to="/trips" /><VButton class="icon" aria-label="行程菜单" @click="panel = '行程菜单'"
        ><Ellipsis
      /></VButton>
    </div>
    <section class="logbook">
      <VButton
        v-if="compact"
        class="grip"
        aria-label="切换面板高度"
        @pointerdown="down"
        @pointermove="slide($event.clientY)"
        @pointerup="release"
        @pointercancel="
          () => {
            snap(level)
            drag = undefined
          }
        "
        @keydown.enter.prevent="snap((level + 1) % 3)"
        @keydown.space.prevent="snap((level + 1) % 3)"
        @keydown.up.prevent="snap(Math.min(2, level + 1))"
        @keydown.down.prevent="snap(Math.max(0, level - 1))"
        ><span
      /></VButton>
      <div v-if="!compact || level !== 0" class="bookTitle row between">
        <div class="grow">
          <h1>{{ trip.name }}</h1>
          <VButton class="period" :disabled="!own" @click="dates"
            >{{ trip.days[0].date.replaceAll('-', '.') }}
            {{
              trip.days.length === 1
                ? '当天往返'
                : '– ' +
                  trip.days.at(-1)!.date.slice(5).replace('-', '.') +
                  ' · ' +
                  trip.days.length +
                  '天' +
                  (trip.days.length - 1) +
                  '夜'
            }}<ChevronRight v-if="own"
          /></VButton>
        </div>
        <VButton class="people row" aria-label="同行成员" @click="panel = '同行成员'"
          ><Photo
            v-for="u in members.slice(0, 2)"
            :key="u"
            class="avatar"
            :name="s.user(u).avatar" /><Photo
            v-for="u in trip.participants?.filter((v) => v.state === 'accepted').slice(0, 2)"
            :key="u.id"
            class="avatar"
            :name="u.avatar" /><Plus v-if="own"
        /></VButton>
      </div>
      <div class="days" aria-label="行程日期">
        <VButton
          :class="{ on: section === 'all' }"
          @click="
            () => {
              section = 'all'
              snap(1)
            }
          "
          >总览</VButton
        >
        <VButton
          v-for="d in trip.days"
          :key="d.id"
          :aria-pressed="d.date === day && section === 'day'"
          :class="{ on: d.date === day && section === 'day' }"
          @click="go(d.date)"
          >{{ fmt(instant(d.date), 'MM.dd ccc') }}</VButton
        >
        <VButton
          v-if="own"
          :class="{ on: section === 'later' }"
          @click="
            () => {
              section = 'later'
              snap(1)
            }
          "
          >待计划 {{ trip.backlog?.length || '' }}</VButton
        >
      </div>
      <div
        ref="scroller"
        class="bookFlow"
        @touchstart.passive="pull"
        @touchmove="pulling"
        @touchend="endPull"
        @touchcancel="
          () => {
            drag = undefined
            snap(level)
          }
        "
      >
        <div v-if="section === 'all'" class="stack">
          <b v-if="own && trip.items.some((i) => i.price)">费用合计 {{ totals(trip.items) }}</b>
          <VButton
            v-if="train"
            class="next"
            @click="
              () => {
                router.replace({ query: { item: train.id } })
                selectDay(train.date, train.id)
                pick(train)
              }
            "
          >
            <span
              ><TrainFront /> 下一程 · {{ fmt(train.start!, 'M/d', train.zone) }} {{ train.code }}</span
            >
            <strong>{{
              leave
                ? fmt(leave, 'HH:mm', train.zone) + ' 出门'
                : fmt(train.start!, 'HH:mm', train.zone) + ' 出发'
            }}</strong>
            <span
              >{{
                leave && date(leave, train.zone) !== train.date
                  ? fmt(leave, 'M/d', train.zone) + ' 出门 · '
                  : ''
              }}{{
                (leave || train.start!) > s.now ? remaining(leave || train.start!) : '已到出门时间'
              }}
              · {{ fmt(train.start!, 'HH:mm', train.zone) }} {{ train.from }} 发车</span
            >
          </VButton>

          <VButton v-for="d in trip.days" :key="d.id" class="line" @click="go(d.date)"
            ><b>{{ d.date.slice(5) }}</b
            ><span>{{
              ordered(trip.items.filter((i) => i.date === d.date))
                .map((i) => i.name)
                .join(' → ') || '安排第一站'
            }}</span></VButton
          >
        </div>
        <div v-else-if="section === 'later'" class="stack">
          <small>还没决定哪天去？先把想去的地方留在这里。</small>
          <div class="row" v-for="i in trip.backlog" :key="i.id">
            <b class="grow">{{ i.name }}</b><VButton class="text" @click="resume(i)">安排日期</VButton>
          </div>
        </div>
        <template v-else-if="compact && level === 0"
          ><VButton v-if="chosen" class="line" @click="snap(1)"
            ><Photo v-if="chosen.place" class="thumb" :name="s.place(chosen.place)?.photo" /><b>{{
              chosen.name
            }}</b
            ><ChevronRight
          /></VButton>
          <VButton v-if="nextStage?.leg" class="text" @click="journey?.open(nextStage.item.id)"
            >{{ nextStage.leg.mode }} ·
            {{ nextStage.minutes != null ? nextStage.minutes + ' 分钟' : '设置用时' }} →
            {{ nextStage.item.name }}</VButton
          ><VButton v-if="!chosen" class="text" @click="snap(1)">展开当天行程</VButton></template
        >
        <template v-else>
          <div v-if="ordering" class="stack">
            <label v-for="v in stages" :key="v.item.id"
              ><VCheck v-model="moving" :value="v.item.id" :disabled="v.item.locked" />{{
                v.item.name
              }}</label
            ><VButton class="soft" :disabled="!moving.length" @click="panel = '移动安排'"
              >移动选中项</VButton
            >
          </div>
          <TripTimeline
            v-if="trip.items.length && dayItems(trip, day).length"
            :stages="stages"
            :trip="trip"
            :day="day"
            :selected="selected"
            :edit="ordering"
            @focus="selected = $event"
            @route="journey?.open($event)"
            @pick="pick"
            @move="move"
            @day="go"
          />
          <template v-else-if="canEdit"
            ><h2>第一站去哪儿？</h2>
            <PlacePicker :trip="trip" add @pick="addPlace"
          /></template>
          <p v-else>这一天暂无共享安排</p>
        </template>
      </div>
      <div v-if="!compact || level !== 0" class="bookBar row">
        <VButton
          v-if="canEdit && !ordering && section !== 'all'"
          class="outline"
          aria-label="添加安排"
          @click="panel = '添加安排'"
          ><Plus />添加</VButton
        >
        <VButton
          v-if="canEdit && section === 'day' && stages.length"
          class="outline"
          @click="
            () => {
              ordering = !ordering
              moving = []
            }
          "
          ><PencilLine />{{ ordering ? '完成' : '编辑' }}</VButton
        >
        <VButton class="text" v-if="undo && raw.version === undoneVersion" @click="cancelChange"
          >撤销</VButton
        >
        <RouterLink
          v-if="!ordering && canEdit"
          class="primary"
          :to="{ path: '/assistant', query: { trip: trip.id, day } }"
          ><Sparkles />问 AI</RouterLink
        >
      </div>
    </section>
    <Sheet v-if="panel" :title="panel" @close="panel = ''">
      <template v-if="panel === '添加安排'"
        ><small>{{ section === 'later' ? '待计划' : day }} · 想去哪儿？</small>
        <div v-if="own" class="row flow">
          <VButton
            v-for="k in ['餐饮', '活动', '住宿', '火车', '飞机', '门票预约', '自定义']"
            :key="k"
            class="soft"
            @click="openEditor(k)"
            >{{ k }}</VButton
          >
        </div>
        <PlacePicker :trip="trip" add @pick="addPlace"
      /></template>
      <template v-if="panel === '行程菜单'"
        ><TripTabs :trip="trip.id" :day="day" /><VButton
          class="line"
          @click="
            () => {
              panel = ''
              remember()
            }
          "
          ><NotebookPen />记一笔</VButton
        ><VButton class="line" v-if="own" @click="dates">行程名与日期</VButton
        ><VButton class="line" @click="panel = '同行成员'">同行成员</VButton>
        <div class="row">
          <TripTools :trip="trip" /><VButton class="icon" aria-label="复制公开行程" @click="copy"
            ><Copy /></VButton
          ><VButton
            v-if="own"
            class="icon"
            aria-label="分享行程"
            @click="
              () => {
                panel = ''
                s.open('分享行程', trip.id)
              }
            "
            ><Share2
          /></VButton>
        </div>
        <VButton v-if="own" class="danger" @click="deleteTrip">删除行程</VButton></template
      >
      <template v-if="panel === '旅行日期'"
        ><VInput unstyled aria-label="行程名称" v-model="title" maxlength="60" /><RangeCalendar
          :start="range.a"
          :end="range.b"
          @range="(a, b, n) => (range = { a, b, n })"
        />
        <p class="warning" v-if="displaced.length">
          以下安排将移到待计划并暂停提醒，票宿时刻保留。{{ displaced.map((i) => i.name).join('、') }}
        </p>
        <VButton class="primary" :disabled="range.n > 180" @click="reschedule">{{
          displaced.length ? '移至待计划并保存' : '保存日期'
        }}</VButton></template
      >
      <template v-if="panel === '移动安排'"
        ><VButton class="line" v-for="d in trip.days" :key="d.id" @click="relocate(d.date)">{{
          d.date
        }}</VButton
        ><VButton v-if="own" class="line" @click="relocate('')">待计划</VButton></template
      >
      <template v-if="panel === '同行成员'"
        ><div v-for="u in members" :key="u" class="line">
          <Photo :name="s.user(u).avatar" class="avatar" />{{ s.user(u).name }}
        </div>
        <Collaborators :trip="trip"
      /></template>
    </Sheet>
    <div class="rightPane">
      <component
        :is="detailOpen ? Sheet : 'div'"
        v-if="detailOpen && chosen"
        :title="detailOpen ? '安排详情' : undefined"
        @close="closeDetail"
        ><div class="paper stack detail" :class="{ show: detailOpen }">
          <small>{{ chosen.kind }} · {{ chosen.status }} {{ chosen.locked ? ' · 已锁定' : '' }}</small>
          <div class="row between flow">
            <h2>{{ chosen.name }}</h2>
            <VButton
              v-if="chosen.status !== '已取消'"
              class="soft"
              :aria-pressed="!!trip.checkins?.[chosen.id]"
              @click="s.markTrip(trip.id, chosen.id, !trip.checkins?.[chosen.id])"
              >{{
                trip.checkins?.[chosen.id] ? '已打卡 · ' + fmt(trip.checkins[chosen.id], 'M/d') : '打卡'
              }}</VButton
            >
          </div>
          <div v-if="chosen.start" class="ticket">
            <b>{{ fmt(chosen.start, 'M/d HH:mm', chosen.zone) }}</b> {{ chosen.from }}
            <template v-if="chosen.end"
              ><br /><b>{{ fmt(chosen.end, 'M/d HH:mm', chosen.toZone) }}</b> {{ chosen.to }}</template
            >
            <small
              >{{ chosen.zone }} {{ chosen.zone !== chosen.toZone ? '→ ' + chosen.toZone : '' }}</small
            >
          </div>
          <PlaceSummary v-if="chosen.place" :id="chosen.place" />
          <p
            v-if="
              chosen.code ||
              chosen.terminal ||
              chosen.gate ||
              chosen.seat ||
              chosen.address ||
              chosen.meeting ||
              chosen.boarding ||
              chosen.note
            "
          >
            {{
              [
                chosen.code,
                chosen.terminal,
                chosen.gate,
                chosen.seat,
                chosen.address,
                chosen.meeting,
                chosen.boarding,
                chosen.note,
              ]
                .filter(Boolean)
                .join(' · ')
            }}
          </p>
          <div
            v-for="r in chosen.reminders.filter((r) => r.user === s.me.id)"
            :key="r.event"
            class="stack"
          >
            <h3><AlarmClock /> {{ r.event }}提醒</h3>
            <p v-if="r.event === '出门'" class="meta">
              {{
                r.manual
                  ? '手动模式'
                  : fmt(chosen.start!, 'HH:mm', chosen.zone) +
                    ' − 路程 ' +
                    r.road +
                    ' 分钟 − 预留 ' +
                    r.buffer +
                    ' 分钟'
              }}<br />{{ fmt(departure(chosen, r)!, 'HH:mm', chosen.zone) }} 出门
            </p>
            <small v-for="at in triggers(chosen, r)" :key="at"
              >{{ fmt(at, 'M/d HH:mm', chosen.zone) }} 站内提醒</small
            >
          </div>
          <VButton
            v-if="
              own ||
              (canEdit &&
                chosen.kind === '景点' &&
                chosen.shareTime &&
                chosen.sharePlace &&
                !chosen.locked) ||
              (!canEdit && chosen.start)
            "
            class="outline"
            @click="edit()"
          >
            <PencilLine />{{ canEdit ? '编辑安排' : '设置个人提醒' }}
          </VButton>
          <VButton class="text" @click="remember(chosen)"><NotebookPen />记一笔 · 仅自己可见</VButton>
          <small>{{
            s.online
              ? '服务运行时自动生成站内提醒，关页后可在消息中心查看。'
              : '演示版仅在页面运行时检查提醒，关页后不能保证送达。'
          }}</small>
        </div></component
      >
    </div>
    <Sheet
      v-if="editor"
      :title="creating ? '添加安排' : canEdit ? '编辑安排' : '设置个人提醒'"
      @close="
        () => {
          editor = false
          resumed = undefined
        }
      "
    >
      <div v-if="editingVersion !== trip.version" role="status" class="paper stack">
        <strong>{{ trip.changes?.[0] || '同行人刚更新了行程' }}</strong>
        <p v-if="changedItem">
          {{
            latestItem ? '最新安排 · ' + latestItem.name + ' / ' + latestItem.date : '这项安排已移除'
          }}。你的输入仍保留，另存时不会复制提醒。
        </p>
        <p v-else>当前表单仍在，请检查新行程后再保存。</p>
        <VButton v-if="!resumed && (!changedItem || canEdit)" class="soft" @click="keepDraft">{{
          changedItem ? '保留草稿，改为新增' : '保留输入，使用最新行程'
        }}</VButton>
        <VButton v-if="latestItem" class="text" @click="refreshEditor">放弃输入，载入最新安排</VButton>
      </div>
      <small v-if="copyOnSave">将另存为新安排，不覆盖同行人的修改。提醒须另行设置。</small>
      <BookingEditor
        :key="editorRevision"
        :trip="trip"
        :day="day"
        :kind="initialKind"
        :original="resumed || active"
        :readonly="!canEdit"
        @close="
          () => {
            editor = false
            resumed = undefined
          }
        "
        @save="save"
        @remove="remove"
    /></Sheet>
  </div>
  <section v-else class="empty stack">
    <h2>暂时无法打开这趟旅行</h2>
    <p>行程可能已删除，或你已不在同行名单中。</p>
    <RouterLink class="soft" to="/trips">返回我的行程</RouterLink>
  </section>
</template>

<style>
.planner {
  height: 100dvh;
  display: grid;
  grid-template-columns: clamp(370px, 32vw, 460px) 1fr;
  isolation: isolate;
  position: relative;
  overflow: hidden;
  color: #152537;
}
.planner .land {
  position: relative;
  grid-column: 2;
  grid-row: 1;
  min-width: 0;
  background: #e5eff6;
}
.noFix {
  position: absolute;
  left: 16px;
  top: 68px;
  max-width: 65%;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  background: #ffffffed;
  border-radius: 12px;
  padding: 6px 12px;
  font-size: 13px;
  z-index: 2;
}
.plannerTop {
  position: absolute;
  top: 14px;
  left: 16px;
  z-index: 4;
  gap: 6px;
}
.planner .plannerTop button {
  background: white;
  border-radius: 50%;
  box-shadow: 0 4px 18px #12345210;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  padding: 0;
}
.logbook {
  min-width: 0;
  min-height: 0;
  grid-column: 1;
  grid-row: 1;
  display: flex;
  flex-direction: column;
  padding-top: 72px;
  background: white;
  box-shadow: 6px 0 30px #17345914;
  z-index: 2;
}
.bookTitle {
  padding: 0 22px;
  gap: 8px;
}
.bookTitle h1 {
  font-size: clamp(21px, 2vw, 27px);
  line-height: 1.25;
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  margin: 0;
}
.period {
  display: flex;
  align-items: center;
  font-weight: 550;
  color: #586876;
  font-size: 13px;
  min-height: 40px;
  text-align: left;
}
.period svg {
  width: 15px;
}
.people {
  gap: 0;
  min-height: 44px;
}
.people .avatar,
.people svg {
  height: 30px;
  width: 30px;
  margin-left: -10px;
  border: 2px solid white;
  background: #edf4f8;
  border-radius: 50%;
}
.people svg {
  padding: 5px;
}
.planner .days {
  display: flex;
  flex-flow: row nowrap;
  margin: 0;
  padding: 0 16px;
  gap: 16px;
  overflow-x: auto;
  scrollbar-width: none;
  border-bottom: 1px solid #eef1f4;
  flex: none;
  align-items: center;
}
.planner .days button {
  background: none;
  color: #627381;
  font-size: 14px;
  padding: 0 3px;
  min-width: 44px;
  flex: none;
  min-height: 48px;
  border: 0;
  border-radius: 0;
  white-space: nowrap;
  font-weight: 500;
  position: relative;
}
.planner .days .on {
  color: #12212f;
  font-weight: 700;
}
.planner .days .on:after {
  content: '';
  position: absolute;
  bottom: 0;
  height: 3px;
  left: 25%;
  right: 25%;
  background: #3d9bd6;
  border-radius: 4px;
}
.bookFlow {
  overflow-y: auto;
  flex: 1;
  min-height: 0;
  padding: 16px 18px 32px;
  overscroll-behavior: contain;
}
.bookFlow h2 {
  font-size: 19px;
  margin: 6px 0 14px;
}
.bookFlow .stop {
  display: grid;
  grid-template-columns: 60px 20px minmax(0, 1fr);
  align-items: start;
  gap: 6px;
  padding: 10px 0;
}
.bookFlow .time {
  display: grid;
  justify-items: center;
  gap: 6px;
  padding: 0;
  font-size: 14px;
}
.bookFlow .time .thumb {
  width: 55px;
  height: 55px;
  border-radius: 15px;
}
.bookFlow .stem svg {
  width: 19px;
  height: 19px;
  padding: 2px;
}
.bookFlow .node {
  min-width: 0;
}
.bookFlow .nodeTitle {
  text-align: left;
  font-size: 16px;
  overflow-wrap: anywhere;
  min-height: 44px;
}
.bookFlow .segment {
  color: #326587;
  display: flex;
  align-items: center;
  font-size: 13px;
  padding-left: 85px;
  min-height: 44px;
}
.segment svg {
  width: 16px;
}
.bookBar {
  padding: 12px 16px max(15px, env(safe-area-inset-bottom));
  gap: 6px;
  box-shadow: 0 -8px 22px #18345108;
  flex: none;
}
.bookBar .primary {
  margin-left: auto;
  background: #15191d;
}
.bookBar .outline,
.bookBar .primary {
  border-radius: 25px;
  white-space: nowrap;
  padding: 0 14px;
  min-height: 46px;
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 14px;
}
.bookBar svg {
  width: 18px;
}
.bookBar .text {
  padding: 0;
  min-width: 40px;
}
.planner .rightPane {
  display: contents;
}
@media (max-width: 800px) {
  .planner {
    display: block;
  }
  .planner .land {
    position: absolute;
    inset: 0 0 calc(var(--portion) - 24px);
    transition: bottom 0.26s ease;
  }
  .planner .logbook {
    position: absolute;
    bottom: 0;
    left: 0;
    right: 0;
    height: var(--portion);
    padding: 0;
    border-radius: 26px 26px 0 0;
    transition: height 0.26s ease;
    box-shadow: 0 -14px 40px #1a334915;
    overflow: hidden;
  }
  .planner.dragging .land,
  .planner.dragging .logbook {
    transition: none;
  }
  .grip {
    width: 100%;
    display: grid;
    place-items: center;
    height: 32px;
    touch-action: none;
    cursor: grab;
    flex: none;
  }
  .grip span {
    width: 42px;
    height: 4px;
    background: #c2ccd1;
    border-radius: 5px;
  }
  .planner .bookTitle h1 {
    font-size: 23px;
  }
  .planner .atlas.fill .bar,
  .planner .unmapped span {
    bottom: 33px;
  }
  .planner .atlas.fill .canvas a {
    bottom: 24px;
    z-index: 3;
  }
  .planner:not(.folded) .bookFlow {
    padding-top: 10px;
  }
  .planner.folded .bookFlow {
    padding: 4px 18px;
  }
  .planner .land:has(+ .plannerTop) {
    min-height: 110px;
  }
  .planner .period {
    font-size: 12px;
  }
  .planner .land .atlas.shallow .canvas a {
    font-size: 9px;
  }
  .planner .land:has(.shallow) .routePill {
    font-size: 12px;
    padding-inline: 10px;
  }
  .planner .land:has(.shallow) .mapNote {
    display: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .planner .land,
  .planner .logbook {
    transition: none;
  }
}

.planner .plannerTop {
  gap: 0;
  left: 10px;
  top: max(10px, env(safe-area-inset-top));
}
.planner .plannerTop :is(.icon, .back) {
  display: grid;
  place-content: center;
  place-items: center;
  gap: 0;
  min-width: 44px;
  justify-content: center;
  background: transparent;
  box-shadow: none;
  isolation: isolate;
  position: relative;
}
.planner .plannerTop :is(.icon, .back)::before {
  content: '';
  position: absolute;
  inset: 4px;
  z-index: -1;
  border-radius: 50%;
  background: #fffffff5;
  box-shadow: 0 2px 10px #16324418;
}
.planner .plannerTop button svg {
  width: 18px;
  height: 18px;
  margin: 0;
  transform: none;
}
.planner .plannerTop .back svg {
  width: 19px;
  height: 19px;
}
.planner .plannerTop button:hover:before {
  background: #edf5fa;
}
</style>
