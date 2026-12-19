<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  Bookmark,
  MapPinCheck,
  Bell,
  Heart,
  Star,
  Camera,
  CloudSun,
  MapPinned,
  ArrowUpRight,
  X,
} from 'lucide-vue-next'
import { useStore } from '../store'
import { request } from '../api'
import { upload } from '../repository'
import type { Place } from '../model'
import Sheet from './Sheet.vue'
import { ask } from '../confirm'
import { instant, plus, fmt } from '../clock'
import MapRoute from './MapRoute.vue'
import type { Mark } from '../geography'
const { p } = defineProps<{ p: Place }>()
const s = useStore(),
  busy = ref(false),
  tab = ref(''),
  error = ref(''),
  mark = ref<Mark>(),
  ratings = ref<(Mark & { actor: string; name: string; changed: number })[]>([])
const rating = ref(5),
  feedback = ref(''),
  photo = ref(''),
  forecast = ref(''),
  loading = ref(false)
const weatherResult = ref<HTMLElement>()
const marks = [
  { k: 'wanted', icon: Bookmark, title: '想去' },
  { k: 'visited', icon: MapPinCheck, title: '去过' },
  { k: 'tracked', icon: Heart, title: '关注' },
  { k: 'following', icon: Bell, title: '订阅近况' },
] as const
const mean = computed(() =>
  ratings.value.length
    ? (ratings.value.reduce((total, r) => total + (r.rating || 0), 0) / ratings.value.length).toFixed(1)
    : '',
)
async function load() {
  if (!s.online) return
  try {
    const [list, reviews] = await Promise.all([
      request<Mark[]>('/me/destinations'),
      request<typeof ratings.value>('/me/destinations/' + p.id),
    ])
    mark.value = list.find((m) => m.place === p.id)
    ratings.value = reviews.filter((r) => !s.me.blocked?.includes(r.actor))
  } catch (e) {
    error.value = (e as Error).message
  }
}
function open() {
  rating.value = mark.value?.rating || 5
  feedback.value = mark.value?.feedback || ''
  photo.value = mark.value?.photo || ''
  tab.value = '评价实拍'
}
const when = ref('')
const mornings = computed(() =>
  [
    ...new Set(
      s.trips.flatMap((t) =>
        t.items
          .filter((i) => i.place === p.id && i.status !== '已取消' && i.date >= s.today)
          .map((i) => i.date),
      ),
    ),
  ].sort(),
)
function choose(kind: (typeof marks)[number]['k']) {
  if (kind === 'following') {
    when.value = mornings.value[0] || ''
    tab.value = '订阅近况'
  } else void act(kind)
}
async function act(kind: 'tracked' | 'wanted' | 'visited' | 'following' | 'rate', remove = false) {
  if (busy.value) return
  if (kind === 'visited' && mark.value?.rating) return s.say('如需取消去过，请先移除评价。')
  if (remove && !(await ask('将删除你的评分、文字和实拍展示。', '移除评价'))) return
  busy.value = true
  error.value = ''
  try {
    await request(
      '/me/destinations/' + p.id + '/' + kind,
      'PUT',
      kind === 'rate'
        ? { rating: remove ? 0 : rating.value, feedback: feedback.value, photo: photo.value }
        : {
            active: !mark.value?.[kind],
            ...(kind === 'following' && when.value
              ? { starts: instant(plus(when.value, -1)), ends: instant(plus(when.value, 1)) }
              : {}),
          },
    )
    await load()
    if (kind === 'rate' || kind === 'following') tab.value = ''
    if (kind === 'following')
      s.say(mark.value?.following ? '有新近况时，会在消息中心通知你。' : '已取消订阅')
  } catch (e) {
    if (tab.value) s.writeError = (e as Error).message
    else error.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
async function pick(e: Event) {
  const el = e.target as HTMLInputElement,
    file = el.files?.[0]
  if (!file) return
  busy.value = true
  try {
    photo.value = await upload(file)
  } catch {
    s.writeError = '照片上传失败，请换一张试试。'
  } finally {
    busy.value = false
    el.value = ''
  }
}
const outlook = ref<string[]>([])
async function weather() {
  outlook.value = []
  const g = p.guide
  if (g?.lat == null || g.lng == null || loading.value) return
  loading.value = true
  try {
    const res = await fetch(
      'https://api.open-meteo.com/v1/forecast?latitude=' +
        g.lat +
        '&longitude=' +
        g.lng +
        '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=3&current=temperature_2m,precipitation,wind_speed_10m&timezone=Asia%2FShanghai',
      { signal: AbortSignal.timeout(7000), credentials: 'omit', referrerPolicy: 'no-referrer' },
    )
    const { current: c, daily } = await res.json()
    if (daily?.time)
      outlook.value = daily.time.map(
        (day: string, i: number) =>
          day +
          ' · ' +
          daily.temperature_2m_min[i] +
          '–' +
          daily.temperature_2m_max[i] +
          ' °C · 降水概率 ' +
          (daily.precipitation_probability_max[i] ?? '未知') +
          '%',
      )
    if (!res.ok || ![c.temperature_2m, c.precipitation, c.wind_speed_10m].every(Number.isFinite))
      throw Error()
    forecast.value =
      c.time.replace('T', ' ') +
      ' · ' +
      c.temperature_2m +
      ' °C · 降水 ' +
      c.precipitation +
      ' mm · 风速 ' +
      c.wind_speed_10m +
      ' km/h'
  } catch {
    forecast.value = '天气暂时无法获取，请稍后重试。'
  } finally {
    loading.value = false
    requestAnimationFrame(() => weatherResult.value?.scrollIntoView({ block: 'nearest' }))
  }
}
defineExpose({ guide: () => (tab.value = '出行参考'), weather, forecast, loading })
onMounted(load)
</script>
<template>
  <section class="fieldGuide" :class="{ full: s.online }">
    <div class="row flow">
      <template v-if="s.online">
        <VButton
          v-for="m in marks"
          :key="m.k"
          :disabled="busy"
          class="text"
          :aria-pressed="!!mark?.[m.k]"
          @click="choose(m.k)"
          ><component :is="m.icon" />{{ m.title }}</VButton
        >
        <VButton
          class="text"
          :aria-label="mean ? mean + ' · ' + ratings.length + ' 条' : '评价实拍'"
          @click="open"
          ><Star />{{ mean ? mean + ' 分' : '评价实拍' }}</VButton
        >
      </template>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <Sheet v-if="tab" :title="p.name + ' · ' + tab" @close="tab = ''">
      <div v-if="tab === '订阅近况'" class="stack">
        <p>有人分享近 3 小时的现场信息时，你会收到站内消息。关注只会将景点存入「旅行足迹」。</p>
        <template v-if="!mark?.following">
          <label
            >订阅时间<VSelect
              ariaLabel="订阅时间"
              v-model="when"
              :choices="[
                { id: '', name: '持续订阅' },
                ...mornings.map((d) => ({ id: d, name: d + ' · 出行前一天至当天' })),
              ]"
          /></label>
          <small>{{
            mornings.length
              ? '限时订阅按北京时间计算，到期自动结束。'
              : '行程里有这个景点时，可只订阅出行前一天和当天。'
          }}</small>
          <VButton class="primary" :disabled="busy" @click="act('following')">确认订阅</VButton>
        </template>
        <template v-else
          ><small>{{
            mark.ends ? '订阅至 ' + fmt(mark.ends, 'yyyy/MM/dd HH:mm') : '已开启持续订阅'
          }}</small
          ><VButton class="outline" :disabled="busy" @click="act('following')"
            >取消订阅</VButton
          ></template
        >
      </div>
      <div v-else-if="tab === '出行参考' && p.guide" class="stack">
        <small>行前规划示例 · 费用按每人估算，实际交通和价格以出发前查询为准</small>
        <dl>
          <dt>月份</dt>
          <dd>{{ p.guide.months }}</dd>
          <dt>花费</dt>
          <dd>{{ p.guide.cost }}</dd>
          <dt>交通</dt>
          <dd>{{ p.guide.transit }}</dd>
          <dt>住宿</dt>
          <dd>{{ p.guide.stay }}</dd>
        </dl>
        <template v-if="!p.guide.sample">
          <h3><MapPinned /> 位置与天气</h3>
          <MapRoute :places="[p]" />
          <div class="row flow">
            <VButton class="soft" :disabled="loading" @click="weather"
              ><CloudSun />{{ loading ? '查询中…' : '查询天气' }}</VButton
            >
            <p v-for="row in outlook" :key="row">{{ row }}</p>
            <a href="https://open-meteo.com/" class="text" target="_blank" rel="noopener noreferrer"
              >Open-Meteo <ArrowUpRight
            /></a>
          </div>
          <p ref="weatherResult" style="scroll-margin-bottom: 90px" aria-live="polite">{{ forecast }}</p>
          <small>点击查询仅向 Open-Meteo 提交景点参考坐标。天气为区域模型估算，北京时间。</small>
        </template>
        <small v-else>示例地点，无真实定位和天气。</small>
      </div>
      <div v-else class="stack">
        <form class="stack" @submit.prevent="act('rate')">
          <div class="row">
            <VButton
              type="button"
              v-for="i in 5"
              :key="i"
              class="icon"
              :aria-label="i + ' 分'"
              :aria-pressed="i === rating"
              @click="rating = i"
              ><Star :fill="i <= rating ? 'currentColor' : 'none'" /></VButton
            ><b>{{ rating }} 分</b>
          </div>
          <label
            >你的体验<VText
              v-model.trim="feedback"
              maxlength="400"
              required
              placeholder="哪里值得停留？有什么需要提前知道？"
          /></label>
          <label class="uploadField"
            ><Camera />添加实拍<input
              type="file"
              class="visuallyHidden"
              accept="image/jpeg,image/png,image/webp"
              @change="pick"
              :disabled="busy"
          /></label>
          <div v-if="photo" class="row">
            <Photo class="thumb" :name="photo" /><VButton
              type="button"
              aria-label="移除实拍"
              class="icon"
              @click="photo = ''"
              ><X
            /></VButton>
          </div>
          <small>评分、文字和照片对站内用户可见，同时标记去过。</small>
          <div class="row">
            <VButton class="primary" :disabled="busy || !feedback">{{
              mark?.rating ? '更新评价' : '发布评价'
            }}</VButton><VButton
              v-if="mark?.rating"
              class="text"
              type="button"
              :disabled="busy"
              @click="act('rate', true)"
              >移除评价</VButton
            >
          </div>
        </form>
        <h3>{{ ratings.length ? '近期评价 · ' + mean + ' 分' : '还没有评价' }}</h3>
        <article v-for="r in ratings" :key="r.actor" class="stack">
          <small>{{ r.name }} · {{ r.rating }} 分 · {{ fmt(r.changed, 'yyyy/MM/dd') }}</small>
          <p>{{ r.feedback }}</p>
          <Photo v-if="r.photo" :name="r.photo" class="snapshot" />
        </article>
      </div>
    </Sheet>
  </section>
</template>
<style scoped>
.fieldGuide > .row {
  gap: 8px 18px;
}
.full > .row {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 0;
  background: #f5f8fa;
  border-radius: 14px;
  padding: 6px 0;
}
.fieldGuide.full > .row > .text {
  flex-direction: column;
  justify-content: center;
  align-items: center;
  padding: 0;
  min-height: 56px;
  min-width: 0;
  gap: 5px;
  font-size: 12px;
  white-space: nowrap;
}
.fieldGuide.full > .row > .text svg {
  width: 18px;
  height: 18px;
}
.fieldGuide.full > .row > [aria-pressed='true'] {
  text-decoration: none;
  color: #315c83;
}
.fieldGuide.full > .row > [aria-pressed='true'] svg {
  fill: #b4d2e9;
}
@media (max-width: 339px) {
  .full > .row {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
.fieldGuide .text {
  font-size: 14px;
  color: #272e36;
  min-height: 44px;
}
.fieldGuide [aria-pressed='true'] {
  color: #386389;
  text-decoration: underline;
  text-underline-offset: 6px;
}
dl {
  display: grid;
  grid-template-columns: 4em auto;
  gap: 12px;
}
dt {
  color: #65707a;
}
dd {
  margin: 0;
}
.thumb {
  width: 80px;
  height: 80px;
  border-radius: 12px;
}
.snapshot {
  width: 100%;
  max-height: 300px;
  object-fit: contain;
  border-radius: 12px;
}
article {
  border-top: 1px solid #e3e8ec;
  padding-top: 14px;
  overflow-wrap: anywhere;
}
</style>
