<script lang="ts">
let booted = false
</script>
<script setup lang="ts">
import { computed, ref, watch, shallowRef } from 'vue'
import { feedBatch, impressions, refreshDiscovery } from '../discovery'
import { ListFilter, Check } from 'lucide-vue-next'
import Sheet from '../components/Sheet.vue'
import { rank } from '../recommend'
import { vRefract, vPhotoGlass } from '../glass'
import { tagsOf } from '../stories'
import { useSwipe } from '../swipe'
import {
  ArrowUpRight,
  ArrowRight,
  ArrowLeft,
  MapPin,
  Plus,
  Sparkles,
  Map as MapIcon,
  TrainFront,
  X,
  Radio,
} from 'lucide-vue-next'
import { useStore } from '../store'
import { fmt, date, ago } from '../clock'
import QuietState from '../components/QuietState.vue'
import PostGrid from '../components/PostGrid.vue'
const s = useStore(),
  f = s.filters
const specials = [
  { id: 'lake', photo: 'glacier', title: '雾岚湖的清晨', caption: '云岭 · 雾岚湖' },
  { id: 'snow', photo: 'snow', title: '第一束光，落在梅里', caption: '云南 · 梅里雪山' },
  { id: 'sea', photo: 'sea', title: '沿着海岸追日落', caption: '深圳 · 大鹏半岛' },
]
// Retain the selected cover on back. A full reload starts at the next feature.
try {
  const key = 'Vista:feature:' + s.me.id
  if (
    !booted &&
    (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming)?.type === 'reload'
  ) {
    f.feature = (Number(sessionStorage.getItem(key)) + 1) % specials.length || 0
  }
  watch(
    () => f.feature,
    (value) => {
      try {
        sessionStorage.setItem(key, String(value))
      } catch {
        /* optional */
      }
    },
    { immediate: true },
  )
} catch {
  /* Storage is optional. */
}
booted = true
const story = computed(() => specials[f.feature]),
  p = computed(() => s.place(story.value.id))
const latest = computed(() => s.feed(p.value.id)[0])
const observations = computed(() => s.feed(p.value.id).slice(1, 3))
const sortOpen = ref(false)
const cities = [...new Set(s.db.places.map((p) => p.city))]
function chooseSort(value: string) {
  f.sort = value
  if (value === '同城') {
    f.localCity ||= cities[0]
    return
  }
  sortOpen.value = false
}
const channels = ['推荐', '关注', '笔记', '行程', '手帐']
const channel = computed(() => (f.following ? '关注' : f.kind === '全部' ? '推荐' : f.kind))
function switchChannel(c: string) {
  f.following = c === '关注'
  f.kind = ['推荐', '关注'].includes(c) ? '全部' : c
}
const score = (n: (typeof s.db.posts)[number]) => rank(n, s.me, s.now, f.sort, s.likes(n.id))
const recommending = computed(() => f.sort === '推荐' && channel.value === '推荐')
const candidates = computed(() =>
  s.db.posts
    .filter(
      (n) =>
        (f.sort !== '同城' || n.route.some((id) => s.place(id)?.city === f.localCity)) &&
        (!s.online || n.audience !== 'personal') &&
        (!recommending.value || (!s.me.skipped?.includes(n.id) && (!s.online || n.position != null))) &&
        !s.me.blocked?.includes(n.author) &&
        (!f.following || s.me.follows.includes(n.author)) &&
        (f.kind === '全部' || (n.kind || '笔记') === f.kind) &&
        (n.author === s.me.id || !tagsOf(n).some((t) => s.me.hiddenTopics?.includes(t))),
    )
    .sort((a, b) =>
      recommending.value && s.online
        ? a.position! - b.position!
        : f.sort === '推荐' && (!recommending.value || s.me.noPersonal)
          ? 0
          : score(b) - score(a),
    ),
)
const historyLog = impressions(s.me.id, s.online)
function makeBatch(force = false) {
  const ranked = recommending.value ? candidates.value : []
  return feedBatch(s.me.id, ranked, historyLog.snapshot(s.db.posts), force)
}
const batch = shallowRef(makeBatch())
const busy = ref(false)
const retryAfterReconnect = ref(false)
watch(
  () => s.connection,
  (message) => {
    if (!message && retryAfterReconnect.value) {
      retryAfterReconnect.value = false
      if (recommending.value) batch.value = makeBatch(true)
    }
  },
)
const posts = computed(() => {
  if (!recommending.value) return candidates.value
  const positions = new Map(batch.value.order.map((id, i) => [id, i]))
  return candidates.value
    .filter((n) => !batch.value.exclude.has(n.id))
    .sort((a, b) => (positions.get(a.id) ?? Infinity) - (positions.get(b.id) ?? Infinity))
})
async function refresh() {
  if (busy.value) return
  busy.value = true
  try {
    retryAfterReconnect.value = false
    switchChannel('推荐')
    f.sort = '推荐'
    f.feature = (f.feature + 1) % specials.length
    if (s.online) {
      await Promise.all([historyLog.flush(), s.refresh()])
      if (s.connection) {
        retryAfterReconnect.value = true
        return
      }
    }
    batch.value = makeBatch(true)
  } finally {
    busy.value = false
  }
}
watch(refreshDiscovery, refresh)
const swipe = useSwipe((delta) => {
  f.feature = (f.feature + delta + specials.length) % specials.length
})
function resetFeed(e: MouseEvent) {
  if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
  delete s.feeds[p.value.id]
}
</script>
<template>
  <div
    v-if="s.nextRide && date(s.nextRide.i.start!, s.nextRide.i.zone) === s.today && !f.collapsed"
    class="row between hint"
  >
    <RouterLink :to="'/trips/' + s.nextRide.t.id + '?item=' + s.nextRide.i.id"
      ><TrainFront />下一程 ·
      {{ s.nextRide.time ? fmt(s.nextRide.time, 'HH:mm', s.nextRide.i.zone) + ' 出门' : '' }}
      {{ fmt(s.nextRide.i.start!, 'HH:mm', s.nextRide.i.zone) }} {{ s.nextRide.i.from }}</RouterLink
    ><VButton class="icon" aria-label="收起" @click="f.collapsed = true"><X /></VButton>
  </div>
  <section class="feature">
    <div class="hero" :class="story.id">
      <RouterLink custom :to="'/places/' + p.id" v-slot="{ href, navigate }">
        <a
          :href="href"
          :aria-label="'查看目的地 ' + p.name"
          draggable="false"
          @dragstart.prevent
          @pointerdown="swipe.down"
          @pointerup="swipe.up"
          @pointercancel="swipe.cancel"
          @lostpointercapture="swipe.cancel"
          @click="!swipe.draggedClick($event) && navigate($event)"
          ><Transition name="landscape"
            ><Photo :key="p.id" :name="story.photo" :alt="p.name + '风光示意'" hero
          /></Transition>
          <div class="heroText" aria-live="polite">
            <h1>{{ story.title }}</h1>
            <div class="row"><MapPin />{{ story.caption }}<ArrowUpRight /></div>
          </div> </a
      ></RouterLink>
      <div class="slides row" v-photo-glass="story.photo">
        <span class="count"
          >0{{ f.feature + 1 }}<i><b :style="{ left: (f.feature * 100) / 3 + '%' }" /></i>03</span
        >
        <VButton
          v-refract
          data-pill
          class="glass"
          aria-label="上一个专题"
          @click="f.feature = (f.feature + 2) % 3"
          ><ArrowLeft /></VButton
        ><VButton
          v-refract
          data-pill
          class="glass"
          aria-label="下一个专题"
          @click="f.feature = (f.feature + 1) % 3"
          ><ArrowRight
        /></VButton>
      </div>
    </div>
    <div class="live">
      <div class="liveHead">
        <div class="row"><Radio />景区此刻</div>
        <small>{{ s.online ? '游客反馈 · 待核实' : '演示数据' }}</small>
      </div>
      <RouterLink
        v-if="latest"
        class="record"
        :to="'/places/' + p.id + '?highlight=' + latest.id"
        @click="resetFeed"
      >
        <Photo v-if="latest.images[0]" :name="latest.images[0]" alt="近况示意图" />
        <div class="grow">
          <small class="row"
            >{{ s.spot(p.id, latest.spot) }}<i />{{ ago(latest.observedAt, s.now)
            }}<span class="desktop">{{ fmt(latest.observedAt) }}</span
            ><span v-if="latest.images[0] && !s.online && !latest.images[0].startsWith('blob:')"
              >配图示意</span
            ></small
          >
          <p>
            {{
              latest.text ||
              Object.entries(latest.fields)
                .map((a) => a.join(' · '))
                .join('，')
            }}
          </p>
        </div>
      </RouterLink>
      <QuietState v-else class="grow" compact title="风景还在路上～" detail="看看附近的其他地点" />
      <div class="nearbyUpdates" v-if="observations.length">
        <RouterLink
          v-for="o in observations"
          :key="o.id"
          :to="'/places/' + p.id + '?highlight=' + o.id"
          @click="resetFeed"
        >
          <small>{{ s.spot(p.id, o.spot) }} · {{ ago(o.observedAt, s.now) }}</small>
          <span class="truncate">{{ o.text || Object.values(o.fields).join('，') }}</span>
        </RouterLink>
      </div>
      <RouterLink class="more" :to="'/places/' + p.id + '?all=1'" @click="resetFeed"
        >查看全部近况 <ArrowRight
      /></RouterLink>
    </div>
  </section>
  <div class="mobile quick">
    <RouterLink :to="'/places/' + p.id"><MapPin />{{ p.name }}</RouterLink>
    <RouterLink to="/places"><MapIcon />目的地</RouterLink
    ><RouterLink to="/assistant"><Sparkles />旅行助手</RouterLink>
  </div>
  <section class="community" id="inspiration" :aria-busy="busy">
    <div class="row toolsBar">
      <h2 class="desktop">旅行灵感</h2>
      <div class="row tabs" role="group" aria-label="发现频道">
        <VButton
          v-for="(t, i) in channels"
          :key="t"
          :aria-label="i > 1 ? '只看' + t : t"
          :aria-pressed="channel === t"
          :class="{ active: channel === t }"
          @click="t === '推荐' && channel === t ? refresh() : switchChannel(t)"
          >{{ t }}</VButton
        >
      </div>
      <VButton v-if="s.online" class="icon" aria-label="浏览顺序" @click="sortOpen = true"
        ><ListFilter
      /></VButton>
      <VButton class="primary desktop" @click="s.open('发布')"><Plus />发布</VButton>
    </div>
    <VButton class="text selection" v-if="f.sort !== '推荐'" @click="chooseSort('推荐')"
      >{{ f.sort === '同城' ? f.localCity + ' · 同城' : f.sort }}<X
    /></VButton>
    <Sheet v-if="sortOpen" title="浏览顺序" @close="sortOpen = false"
      ><div class="stack">
        <VButton
          v-for="k in ['推荐', '热门', '最新', '同城']"
          :key="k"
          class="line row between"
          :aria-pressed="f.sort === k"
          @click="chooseSort(k)"
          >{{ k }}<Check v-if="f.sort === k"
        /></VButton>
        <template v-if="f.sort === '同城'"
          ><VSelect ariaLabel="所在城市" v-model="f.localCity" :choices="cities" /><VButton
            class="primary"
            @click="sortOpen = false"
            >查看同城</VButton
          ></template
        >
        <small>推荐会参考喜欢的主题、关注、收藏和发布时间。同城使用你选的城市，不读取定位。</small>
      </div></Sheet
    >
    <small class="refreshStatus" role="status" v-if="busy">正在找新的旅行分享…</small>
    <PostGrid v-if="posts.length" :posts="posts" :recommend="recommending" :record="historyLog.mark" />
    <QuietState
      v-else-if="recommending && candidates.length"
      title="你已经看完了这批推荐"
      detail="有新分享时，会优先出现在这里。"
    >
      <VButton class="text" :disabled="busy" @click="refresh">刷新推荐</VButton>
      <VButton class="text" @click="chooseSort('热门')">浏览全部热门</VButton>
    </QuietState>
    <QuietState v-else :title="f.following ? '关注的人还没有这类分享' : '这片风景，等你来写'">
      <RouterLink
        v-if="s.me.hiddenTopics?.length || s.me.skipped?.length"
        class="text"
        to="/settings/interests"
        >调整内容偏好</RouterLink
      >
      <VButton v-if="f.kind !== '全部'" class="text" @click="switchChannel('推荐')"
        >查看全部类型</VButton
      >
      <VButton v-if="f.following" class="text" @click="f.following = false">看看推荐</VButton>
      <VButton v-if="s.online && recommending" class="text" @click="s.open('发布')"
        >分享一次旅行</VButton
      >
    </QuietState>
    <div v-if="s.online && recommending && !posts.length" class="coldPlaces">
      <div class="row between">
        <h3>从目的地开始</h3>
        <RouterLink to="/places" class="text">全部地点<ArrowRight /></RouterLink>
      </div>
      <div class="grid">
        <RouterLink
          v-for="place in s.db.places.filter((p) => ['hz-bridge', 'town', 'sea', 'snow'].includes(p.id))"
          :key="place.id"
          class="card"
          :to="'/places/' + place.id"
          ><Photo class="portrait" :name="place.photo" :alt="place.name + '风景示意'" />
          <h3>{{ place.name }}</h3></RouterLink
        >
      </div>
    </div>
  </section>
</template>
