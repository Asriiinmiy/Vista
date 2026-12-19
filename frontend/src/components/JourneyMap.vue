<script setup lang="ts">
import { computed, ref, watch, nextTick } from 'vue'
import {
  Navigation,
  CloudSun,
  PersonStanding,
  Bike,
  Car,
  CarTaxiFront,
  TrainFront,
  SlidersHorizontal,
  Route,
  Bus,
  Clock3,
  Check,
} from 'lucide-vue-next'
import { useStore } from '../store'
import { clone, ordered, ride, hotel } from '../travel'
import { fmt, date } from '../clock'
import type { Trip } from '../model'
import { modes, coords, forecast, type Stage, type Transfer, type Mode } from '../routing'
import MetroTiming from './MetroTiming.vue'
import AmapCanvas from './AmapCanvas.vue'
import { amapEnabled } from '../amap'
import { useRouteChoices, distance } from '../useRouteChoices'
import Sheet from './Sheet.vue'
import MapRoute from './MapRoute.vue'
const props = defineProps<{ trip: Trip; day: string; selected: string }>()
const emit = defineEmits<{ select: [id: string]; plan: [value: Stage[]] }>()
const s = useStore()
const original = computed(() =>
  ordered(props.trip.items.filter((i) => i.date === props.day && i.status !== '已取消')),
)
const stays = ref<Record<string, number>>({})
const stops = computed(() =>
  original.value.map((i) => ({ ...i, stayMinutes: stays.value[i.id] ?? i.stayMinutes })),
)
const places = computed(() => stops.value.map((i) => (i.place ? s.place(i.place) : undefined)))
const owner = computed(() => props.trip.owner === s.me.id || props.trip.role === 'edit')
const legs = ref<Record<string, Transfer>>({})
const {
  web,
  useAmap,
  wait,
  energy,
  meter,
  manualTariff,
  waitOK,
  costOK,
  busy,
  loaded,
  preference,
  preview,
  valid,
  plan,
  suggested,
  options,
  issue,
  load,
  cancel,
} = useRouteChoices(stops, places, legs)
const mapUnavailable = ref(false)
const domestic = computed(() => useAmap.value && amapEnabled && !mapUnavailable.value)
const nearby = computed(() => s.db.places.filter((v) => places.value.some((a) => a?.city === v.city)))
const lines = computed(() =>
  plan.value.map((r) => (r.road?.gcj && !domestic.value ? undefined : r.road)),
)
function selectAmap() {
  mapUnavailable.value = false
  useAmap.value = true
}
function fallback() {
  mapUnavailable.value = true
  s.say('高德底图暂时无法打开，已切回原地图')
}
function applyDay() {
  if (!suggested.value) return
  legs.value = { ...suggested.value.legs }
  dirty.value = true
  preview.value = false
  s.say('已应用到当天预览，保存后生效')
}
watch(plan, (v) => emit('plan', v), { immediate: true })
const selected = computed(() => stops.value.findIndex((i) => i.id === props.selected))
const active = ref(-1),
  dirty = ref(false),
  weather = ref(''),
  saving = ref(false)
const more = ref(false)
const comparisons = computed(() => (active.value < 1 ? [] : options(active.value)))
const visibleRows = computed(() =>
  comparisons.value.filter(
    (item, index, list) =>
      more.value ||
      item.r === plan.value[active.value]?.road ||
      list.findIndex((o) => o.mode === item.mode) === index,
  ),
)
watch([active, useAmap], () => {
  more.value = false
})
const expanded = ref(false),
  showCost = ref(false)
function open(id?: string) {
  expanded.value = true
  const i = stops.value.findIndex((v) => v.id === id)
  if (i >= 0) choose(i, true)
}
defineExpose({ dirty, open })
const baseVersion = ref(props.trip.version)
watch(
  () => props.trip.version,
  (v) => {
    if (!dirty.value) baseVersion.value = v
  },
)
watch(selected, (v) => {
  if (v >= 0) active.value = v
})
const stats = computed(() => {
  const rows = plan.value.slice(1)
  const complete = rows.every((r) => r.minutes != null)
  const total = rows.reduce((n, r) => n + (r.minutes || 0) + (r.leg?.buffer || 0), 0)
  const conflicts = rows.filter((r) => r.fixed && r.slack != null && r.slack < 0)
  return { total, complete, conflicts }
})
const icons = {
  步行: PersonStanding,
  骑行: Bike,
  驾车: Car,
  打车: CarTaxiFront,
  地铁: TrainFront,
  公交: Bus,
  其他: Clock3,
}
const format = (at: number | undefined, z: string) =>
  at != null ? fmt(at, date(at, z) === props.day ? 'HH:mm' : 'M/d HH:mm', z) : '待定'
const time = (r: Stage) => format(r.arrival, r.item.zone)
function choose(i: number, scroll = false) {
  active.value = i
  emit('select', stops.value[i].id)
  if (scroll) nextTick(() => document.getElementById('stage-' + i)?.scrollIntoView({ block: 'nearest' }))
}
function change(i: number, patch: Partial<Transfer>) {
  const id = stops.value[i].id
  legs.value[id] = { ...plan.value[i].leg!, ...patch }
  dirty.value = true
}
function duration(i: number, k: 'minutes' | 'buffer' | 'stay', value: number | '') {
  const id = stops.value[i].id
  if (
    value !== '' &&
    (!Number.isInteger(value) || value < 0 || value > { minutes: 4320, buffer: 360, stay: 1440 }[k])
  ) {
    s.say('请输入范围内的整数分钟')
    return
  }
  if (k === 'stay') {
    if (value === '') delete stays.value[id]
    else stays.value[id] = value
    dirty.value = true
  } else change(i, { [k]: value === '' ? undefined : value })
}
async function switchMode(i: number, mode: Mode, alternative = 0) {
  if (busy.value) cancel()
  change(i, { mode, alternative, minutes: undefined })
  if (valid(i) && !['公交', '其他'].includes(mode) && (mode !== '地铁' || useAmap.value))
    await load(i, false, mode)
}
function discard() {
  preview.value = false
  legs.value = {}
  stays.value = {}
  dirty.value = false
  baseVersion.value = props.trip.version
}
async function save() {
  if (baseVersion.value !== props.trip.version) return s.say('原行程已更新，请重置后再调整')
  const t = clone(props.trip)
  for (const i of t.items) {
    if (legs.value[i.id]) i.transfer = legs.value[i.id]
    if (stays.value[i.id] != null) i.stayMinutes = stays.value[i.id]
  }
  const version = t.version++
  saving.value = true
  if (await s.commitTrip(t, version)) {
    discard()
    s.say('已保存交通与停留，原定时间和提醒保持不变')
  }
  saving.value = false
}
const current = computed(() => plan.value[selected.value])
watch(
  () => [props.selected, current.value?.arrival].join('/'),
  () => (weather.value = ''),
)
async function checkWeather() {
  const i = selected.value,
    t = current.value?.arrival
  if (t == null) return
  weather.value = '查询中…'
  try {
    const info = await forecast(places.value[i]!, t)
    if (i === selected.value && t === current.value?.arrival)
      weather.value = fmt(t, 'M/d HH:00', current.value.item.zone) + ' · ' + info + ' · Open-Meteo'
  } catch (e) {
    if (i === selected.value && t === current.value?.arrival) weather.value = (e as Error).message
  }
}
</script>
<template>
  <div class="routeCanvas">
    <template v-if="places.some((p) => coords(p))">
      <AmapCanvas
        v-if="domestic"
        :places="places"
        :roads="lines"
        :selected="selected"
        :around="nearby"
        @nearby="$router.push('/places/' + $event)"
        @pick="choose($event)"
        @fallback="fallback"
      />
      <MapRoute
        v-else
        fill
        :around="nearby"
        @nearby="$router.push('/places/' + $event)"
        :state-key="'vista-map:' + s.me.id + trip.id + day"
        :places="places"
        :loaded="loaded"
        :roads="lines"
        :selected="selected"
        @pick="choose($event)"
      />
    </template>
    <div v-else class="unmapped">
      <Photo :name="trip.photo" class="scenery" /><span>{{
        plan.length ? '这些安排暂无参考坐标' : '加入地点，在这里看路线'
      }}</span>
    </div>
    <VButton v-if="plan.length" class="routePill" @click="open(props.selected)"
      ><Navigation />{{ plan.length }} 站 ·
      {{ stats.complete && stats.total ? stats.total + ' 分钟' : '交通与路线' }}</VButton
    >
  </div>
  <Sheet v-if="expanded" title="路线与时间" @close="expanded = false"
    ><section class="journeyMap">
      <div class="row between flow">
        <h2 class="row"><Navigation />当日路线</h2>
        <VButton
          v-if="plan.length > 1 && places.some((_, i) => valid(i))"
          class="soft"
          :disabled="!!busy"
          @click="load()"
          >{{ busy || (loaded ? '重新查询' : '计算道路路线') }}</VButton
        >
      </div>
      <small v-if="!plan.length">为今天添加带地点的安排，就能查看路线。</small>
      <template v-else>
        <div v-if="web || amapEnabled" class="modeToggle" role="group" aria-label="地图服务">
          <VButton :aria-pressed="!useAmap" @click="useAmap = false">开放路网</VButton>
          <VButton :aria-pressed="useAmap" @click="selectAmap">{{
            web ? (amapEnabled ? '高德地图与路线' : '高德路线') : '高德底图'
          }}</VButton>
        </div>
        <small v-if="useAmap" class="providerNote">
          {{ domestic ? '高德底图会使用行程点位。' : '当前仅显示站点，高德路线不会叠加到其他底图。' }}
          {{ web ? '查询会将相邻地点的坐标发送至高德。' : '未配置高德路线服务，按开放路网查询。' }}
        </small>
        <small v-else-if="!loaded && places.some((_, i) => valid(i))"
          >查询路线会将相邻站点的参考坐标发送给 OSRM。开启底图后，OpenStreetMap 会收到地图范围。</small
        >
        <VButton v-if="busy" class="text" @click="cancel">停止查询</VButton>
        <small v-if="plan.length > 1 && !places.some((_, i) => valid(i))"
          >相邻安排缺少可定位的景点，点「调整」手填交通用时。</small
        >
        <div v-if="plan.length > 1" class="routeStats row flow">
          <b>{{ plan.length }} 站</b>
          <span>{{
            stats.complete ? '当前交通及预留 ' + stats.total + ' 分钟' : '有路段用时待补充'
          }}</span>
          <b class="warning" v-if="stats.conflicts.length"
            >{{ stats.conflicts.length }} 处固定安排可能迟到</b
          >
        </div>
        <div v-if="plan.length > 1 && places.some((_, i) => valid(i))" class="tripTools">
          <VButton class="text" :disabled="!!busy" @click="load(undefined, true)"
            ><Route />规划全天交通</VButton
          >
          <VButton class="text" :aria-expanded="showCost" @click="showCost = !showCost"
            ><SlidersHorizontal />估算参数</VButton
          >
        </div>
        <div v-if="showCost" class="costFields">
          <label>每公里能耗（元）<VNumber v-model="energy" step="0.1" min="0" max="100" /></label>
          <label>等车（分钟）<VNumber v-model="wait" min="0" max="360" /></label>
          <small v-if="!costOK || !waitOK" class="warning">每公里 0–100 元，等车 0–360 整数分钟。</small>
          <small v-else>本次试算不含停车费。打车优先用地图报价，西湖一带可按杭州日间费率估算。</small>
          <details class="meter">
            <summary>设置其他城市的打车费率</summary>
            <small>当地图未报价时，以下费率用于当天所有路段。清空即可恢复默认。</small>
            <div>
              <label>起步价（元）<VNumber v-model="meter.base" min="0" placeholder="—" /></label>
              <label>起步公里<VNumber v-model="meter.km" min="0" placeholder="—" /></label>
              <label>每公里（元）<VNumber v-model="meter.rate" min="0" placeholder="—" /></label>
            </div>
            <small v-if="Object.values(meter).some((v) => v !== '') && !manualTariff" class="warning"
              >请完整填写 0–1000 之间的费率，起步价需大于 0。</small
            >
            <VButton
              v-if="Object.values(meter).some((v) => v !== '')"
              class="text"
              @click="meter = { base: '', km: '', rate: '' }"
              >清空自定义费率</VButton
            >
          </details>
        </div>
        <section class="dayPreview" v-if="preview" aria-label="全天交通预览">
          <div class="row between flow">
            <b>全天交通预览</b>
            <div class="modeToggle" role="group" aria-label="交通偏好">
              <VButton
                v-for="p in ['最快', '省钱'] as const"
                :key="p"
                :aria-pressed="preference === p"
                @click="preference = p"
                >{{ p }}</VButton
              >
            </div>
          </div>
          <template v-if="suggested">
            <strong
              >交通含预留 {{ suggested.minutes }} 分钟 ·
              {{ suggested.fare != null ? '约 ¥' + suggested.fare : '费用待核实' }}</strong
            >
            <div v-for="step in suggested.plan.slice(1)" :key="step.item.id" class="previewStep">
              <component :is="icons[step.leg!.mode]" /><span
                >{{ step.leg!.mode }} {{ step.minutes }} 分钟 · {{ step.item.name }}</span
              ><b>{{ time(step) }} 到</b>
            </div>
            <small v-if="suggested.missed || suggested.late || suggested.unknown" class="warning">
              {{ suggested.missed ? '可能错过班次。' : ''
              }}{{ suggested.late ? '固定安排累计迟到 ' + suggested.late + ' 分钟。' : ''
              }}{{ suggested.unknown ? '部分到达时间待核实。' : '' }}</small
            >
            <small
              >按现有站序优先保障预约，保留手填用时。仅比较查询成功的路线，省钱优先选择费用明确的方式。</small
            >
            <div class="row flow">
              <VButton class="primary" @click="applyDay">应用方案</VButton>
              <VButton class="text" @click="preview = false">收起预览</VButton>
            </div>
          </template>
          <div v-else>
            <small>有路段未查到方案。请补填缺失的交通用时，或重新查询。</small
            ><VButton class="text" @click="preview = false">收起预览</VButton>
          </div>
        </section>
        <div v-if="current && current.arrival && coords(places[selected])" class="row flow">
          <VButton class="text" @click="checkWeather"
            ><CloudSun />{{ time(current) }} 到达时天气</VButton
          >
          <small>{{ weather || '按参考坐标查询 Open-Meteo' }}</small>
        </div>
        <p v-if="stats.conflicts.length" class="routeAdvice">
          {{ stats.conflicts[0].item.name }} 预计迟到
          {{ -stats.conflicts[0].slack! }} 分钟。可提前出发，或比较其他交通方式。
        </p>
        <div class="routeSteps">
          <div v-for="(r, i) in plan" :key="r.item.id" :id="'stage-' + i" class="leg">
            <template v-if="r.leg">
              <VButton
                class="legSummary"
                :aria-expanded="active === i"
                @click="active === i ? (active = -1) : choose(i)"
              >
                <component :is="icons[r.leg.mode]" />{{ r.leg.mode }}
                <span
                  >{{ r.road ? distance(r.road.meters) + ' · ' : ''
                  }}{{
                    r.minutes != null
                      ? r.minutes +
                        ' 分钟' +
                        (r.road
                          ? r.road.fare != null
                            ? ' · 约 ¥' + r.road.fare
                            : ' · 路网估算'
                          : ' · 手填')
                      : '用时待定'
                  }}{{ r.leg.buffer ? ' + 预留 ' + r.leg.buffer + ' 分钟' : '' }}</span
                >
                <b>{{ active === i ? '收起' : '调整' }}</b>
              </VButton>
              <small v-if="issue(r.leg) && !r.road && r.minutes == null">{{ issue(r.leg) }}</small>
              <div v-if="active === i" class="legEdit">
                <div class="legFields">
                  <label
                    >交通方式<VSelect
                      :modelValue="r.leg.mode"
                      :choices="modes"
                      ariaLabel="交通方式"
                      @change="switchMode(i, String($event) as Mode)"
                  /></label>
                  <label
                    >手填分钟<VNumber
                      min="0"
                      max="4320"
                      placeholder="自动"
                      :modelValue="r.leg.minutes"
                      @update:model-value="duration(i, 'minutes', $event)"
                  /></label>
                  <label
                    >预留分钟<VNumber
                      min="0"
                      max="360"
                      placeholder="0"
                      :modelValue="r.leg.buffer"
                      @update:model-value="duration(i, 'buffer', $event)"
                  /></label>
                </div>

                <small v-if="!valid(i) || ['公交', '其他'].includes(r.leg.mode)"
                  >此段请手填含换乘的总用时。暂不绘制道路。</small
                >
                <template v-if="r.leg.mode === '地铁'">
                  <small v-if="!(useAmap && web)">{{
                    web ? '切换到高德路线可查询同城地铁。' : '本机未配置地铁路线服务，可手填或分项估时。'
                  }}</small>
                  <MetroTiming @apply="duration(i, 'minutes', $event)" />
                </template>
                <div class="roadDescription" v-if="r.road">
                  <small
                    >{{ r.road.source }} ·
                    {{
                      r.road.gcj
                        ? '按查询时的路线估算'
                        : '接驳距离最远约 ' + r.road.offset + ' 米，未计路况'
                    }}</small
                  >
                  <small v-if="r.road.fareNote">{{ r.road.fareNote }}</small>
                  <small v-if="r.road.wait != null">总时长已含等车 {{ r.road.wait }} 分钟</small>
                  <details v-if="r.road.details?.length && r.road.gcj" :open="r.leg.mode === '地铁'">
                    <summary>沿途指引</summary>
                    <ol>
                      <li v-for="(text, n) in r.road.details" :key="n">{{ text }}</li>
                    </ol>
                  </details>
                </div>
                <VButton v-if="valid(i)" class="text compareAction" :disabled="!!busy" @click="load(i)"
                  ><Route />比较交通方式</VButton
                >
                <div v-if="valid(i)" class="options">
                  <VButton
                    v-for="o in visibleRows"
                    :key="o.mode + o.alternative"
                    class="option"
                    :disabled="!!busy"
                    :aria-pressed="r.road === o.r"
                    @click="switchMode(i, o.mode, o.alternative)"
                  >
                    <component :is="icons[o.mode]" />
                    <span class="optionMain">
                      <b
                        >{{ o.mode }}{{ o.alternative ? ' · 备选 ' + o.alternative : ''
                        }}<em v-if="o.recommended">推荐</em><Check v-if="r.road === o.r"
                      /></b>
                      <small
                        >{{ distance(o.r.meters)
                        }}{{ o.r.wait != null ? ' · 等车 ' + o.r.wait + ' 分' : '' }}</small
                      >
                    </span>
                    <span class="optionTime">
                      <b>{{ o.r.minutes }} 分钟</b
                      ><small>{{
                        o.arrival != null ? format(o.arrival, r.item.zone) + ' 到' : '到达待定'
                      }}</small>
                    </span>
                    <span class="optionFare" v-if="o.r.fare != null">约 ¥{{ o.r.fare }}</span>
                    <small class="optionFare" v-else-if="['地铁', '驾车', '打车'].includes(o.mode)"
                      >价格待查</small
                    >
                    <small v-if="o.r.offset > 100" class="optionInfo"
                      >道路距参考点最远 {{ o.r.offset }} 米，请另留接驳时间</small
                    >
                    <small class="optionInfo warning" v-if="o.missed || o.late">{{
                      o.missed ? '可能错过班次' : '预计累计迟到 ' + o.late + ' 分'
                    }}</small>
                    <small class="optionInfo" v-if="o.mode === '地铁'">{{
                      o.r.details?.join(' · ')
                    }}</small>
                  </VButton>
                </div>
                <VButton
                  v-if="more || comparisons.length > visibleRows.length"
                  class="text moreRoutes"
                  @click="more = !more"
                  :aria-expanded="more"
                  >{{
                    more
                      ? '收起备选路线'
                      : '另有 ' + (comparisons.length - visibleRows.length) + ' 条备选路线'
                  }}</VButton
                >
                <small v-if="comparisons.some((o) => o.mode === '驾车')" class="quoteBasis"
                  >驾车按 ¥{{ costOK ? energy : '—' }} / 公里估算，打车含等车
                  {{ waitOK ? wait : '—' }} 分钟。</small
                >
                <small
                  v-if="useAmap && web && issue({ ...r.leg, mode: '地铁' }) && r.leg.mode !== '地铁'"
                  >{{ issue({ ...r.leg, mode: '地铁' }) }}</small
                >
              </div>
            </template>
            <VButton class="stage" :aria-pressed="selected === i" @click="choose(i)">
              <b>{{ i + 1 }}</b><span
                >{{ r.item.name }}
                <small
                  >{{ r.fixed ? '固定 · ' : ''
                  }}{{ r.item.start ? '原定 ' + format(r.item.start, r.item.zone) : '时间待定' }}</small
                ></span
              >
              <span
                >{{ time(r) }} 到<br /><small>{{ format(r.departure, r.item.toZone) }} 离开</small></span
              >
            </VButton>
            <small v-if="r.unknown">到达待核实{{ r.item.start ? '，后续暂按原定时间估算' : '' }}</small>
            <small v-else-if="r.slack != null" :class="{ warning: r.slack < 0 }">{{
              r.slack < 0
                ? (r.missed ? '可能错过班次 · ' : r.fixed ? '预计迟到 ' : '比计划晚 ') +
                  -r.slack +
                  ' 分钟'
                : r.slack
                  ? '可用余量 ' + r.slack + ' 分钟'
                  : '刚好赶上'
            }}</small>
            <label
              v-if="
                !r.item.end && !ride(r.item) && !hotel(r.item) && (i < plan.length - 1 || active === i)
              "
              class="row dwell"
              >停留分钟<VNumber
                min="0"
                max="1440"
                :aria-label="'第 ' + (i + 1) + ' 站停留分钟'"
                placeholder="待补充"
                :modelValue="r.stay"
                @update:model-value="duration(i, 'stay', $event)"
            /></label>
          </div>
        </div>
        <div v-if="dirty && !preview" class="saveBar">
          <VButton v-if="owner" class="primary" :disabled="saving || !!busy" @click="save"
            >保存路线设置</VButton
          ><small v-else>仅供当前预览</small> <VButton class="text" @click="discard">重置调整</VButton
          ><small>不改变原定时间</small>
        </div>
        <small v-if="loaded && useAmap && web"
          >路线来自高德地图。用时与价格供参考，出发前请核对班次、入口和路况。</small
        >
        <small v-else-if="loaded"
          >路网估算来自
          <a href="https://routing.openstreetmap.de/" target="_blank" rel="noreferrer">FOSSGIS OSRM</a> ·
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer"
            >© OpenStreetMap contributors</a
          >，出发前请核对入口和路况。</small
        >
      </template>
    </section></Sheet
  >
</template>
<style scoped>
.journeyMap {
  display: grid;
  gap: 10px;
  min-width: 0;
  grid-template-columns: minmax(0, 1fr);
  font-variant-numeric: tabular-nums;
}
.journeyMap h2 {
  font-size: 21px;
}
.journeyMap small {
  font-size: 13px;
  line-height: 1.6;
}
.routeStats {
  gap: 14px;
  padding-top: 6px;
  font-size: 14px;
}
.routeAdvice {
  font-size: 14px;
  line-height: 1.7;
  color: #87431d;
}
.routeSteps {
  display: grid;
  gap: 10px;
}
.stage,
.legSummary,
.option {
  display: flex;
  width: 100%;
  gap: 12px;
  text-align: left;
  justify-content: flex-start;
  padding: 10px;
  border-radius: 12px;
  line-height: 1.5;
}
.stage[aria-pressed='true'],
.option[aria-pressed='true'] {
  background: var(--mist);
  color: var(--action);
}
.stage > b {
  display: grid;
  place-items: center;
  flex: none;
  border-radius: 50%;
  width: 28px;
  height: 28px;
  background: var(--ink);
  color: white;
}
.stage span {
  overflow-wrap: anywhere;
}
.stage span:last-child {
  margin-left: auto;
  white-space: nowrap;
  text-align: right;
  font-weight: 600;
  font-size: 14px;
}
.stage span small {
  display: block;
  font-weight: 400;
}
.legSummary {
  color: var(--action);
  font-size: 14px;
  border-top: 1px solid var(--line);
  border-radius: 0;
}
.legSummary b {
  margin-left: auto;
  flex: none;
}
.legEdit {
  padding: 12px;
  background: #f5f8fa;
  border-radius: 12px;
}
.legFields {
  display: grid;
  grid-template-columns: 1.3fr 1fr 1fr;
  gap: 8px;
}
.legFields label,
.dwell {
  font-size: 13px;
  color: var(--dim);
  min-width: 0;
}
.legFields :is(.vistaSelect, input) {
  width: 100%;
  min-width: 0;
  margin-top: 4px;
}
.dwell {
  padding-left: 10px;
}
.dwell input {
  width: 96px;
  padding: 6px 10px;
}
.option {
  font-size: 14px;
  flex-wrap: wrap;
}
@media (max-width: 500px) {
  .legFields {
    grid-template-columns: 1fr 1fr;
  }
  .legFields label:first-child {
    grid-column: 1/-1;
  }
  .stage,
  .legSummary {
    gap: 7px;
    padding-inline: 5px;
  }
}
.routeCanvas,
.unmapped,
.scenery {
  position: absolute;
  inset: 0;
  height: 100%;
  width: 100%;
  overflow: hidden;
}
.scenery {
  object-fit: cover;
  opacity: 0.81;
}
.unmapped {
  background: #15344d;
}
.unmapped span {
  position: absolute;
  bottom: 16px;
  left: 15px;
  font-size: 13px;
  color: white;
  text-shadow: 0 2px 4px black;
}
.routePill {
  position: absolute;
  top: max(10px, env(safe-area-inset-top));
  right: 14px;
  display: flex;
  align-items: center;
  gap: 8px;
  border-radius: 24px;
  background: transparent;
  font-size: 13px;
  font-weight: 550;
  min-height: 44px;
  padding: 0 12px;
  z-index: 3;
  isolation: isolate;
}

.routePill:before {
  content: '';
  position: absolute;
  inset: 4px 0;
  z-index: -1;
  border-radius: 22px;
  background: #fffffff5;
  box-shadow: 0 2px 10px #16324418;
}
.routePill svg {
  width: 15px;
  height: 15px;
}

.tripTools,
.modeToggle {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}
.tripTools {
  justify-content: space-between;
}
.tripTools .text,
.compareAction {
  font-size: 14px;
  gap: 6px;
  min-height: 44px;
  padding-inline: 2px;
}
.tripTools svg,
.compareAction svg {
  width: 16px;
}
.modeToggle {
  background: var(--mist);
  border-radius: 12px;
  padding: 3px;
}
.modeToggle button {
  flex: auto;
  font-size: 14px;
  font-weight: 550;
  padding: 6px 12px;
  min-height: 38px;
  border-radius: 10px;
  color: var(--dim);
}
.modeToggle button[aria-pressed='true'] {
  color: var(--ink);
  background: white;
  box-shadow: 0 1px 5px #15344718;
}
.costFields,
.dayPreview {
  background: #f4f8fb;
  border-radius: 14px;
  padding: 14px;
  display: grid;
  gap: 10px;
}
.costFields {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  font-size: 13px;
}
.costFields input {
  margin-top: 6px;
  width: 100%;
  min-width: 0;
}
.costFields small {
  grid-column: 1/-1;
}
.previewStep {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
}
.previewStep svg {
  width: 18px;
}
.previewStep b {
  margin-left: auto;
  white-space: nowrap;
}
.legSummary {
  display: grid;
  grid-template-columns: auto auto minmax(0, 1fr) auto;
  align-items: center;
}
.legSummary span {
  font-weight: 450;
  color: var(--dim);
}
.legEdit {
  min-width: 0;
  padding: 12px 14px;
}
.legEdit > small,
.roadDescription {
  display: grid;
  margin-top: 8px;
}
.roadDescription details {
  font-size: 14px;
  line-height: 1.65;
}
.roadDescription summary {
  padding: 8px 0;
  cursor: pointer;
}
.roadDescription ol {
  padding-left: 22px;
}
.routeSteps {
  grid-template-columns: minmax(0, 1fr);
}
.options {
  background: #fff;
  overflow: hidden;
  border-radius: 12px;
}
.options .option {
  display: grid;
  grid-template-columns: 20px minmax(0, 1fr) auto minmax(66px, auto);
  align-items: center;
  gap: 5px 10px;
  border-radius: 0;
  padding: 12px;
  text-align: left;
  font-size: 14px;
  line-height: 1.45;
}
.option + .option {
  border-top: 1px solid var(--line);
}
.option svg {
  width: 18px;
}
.optionMain b {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}
.optionMain b svg {
  width: 14px;
  height: 14px;
}
.optionMain em {
  font-size: 11px;
  font-style: normal;
  color: var(--action);
}
.option small {
  display: block;
  font-size: 12px;
  font-weight: 400;
}
.optionInfo {
  grid-column: 2/-1;
}
.optionTime,
.optionFare {
  text-align: right;
  white-space: nowrap;
}
.option[aria-pressed='true'] {
  box-shadow: inset 3px 0 var(--action);
}
.saveBar {
  position: sticky;
  bottom: 0;
  padding: 10px 0;
  background: #fffffffa;
  border-top: 1px solid var(--line);
  z-index: 2;
}
@media (max-width: 510px) {
  .legEdit {
    padding: 10px;
  }
  .options .option {
    gap: 4px 7px;
    grid-template-columns: 17px 1fr auto;
    padding: 10px 8px;
  }
  .optionMain {
    grid-column: 2;
    grid-row: 1 / span 2;
  }
  .option > svg {
    grid-column: 1;
    grid-row: 1 / span 2;
  }
  .optionTime,
  .optionFare {
    grid-column: 3;
  }
  .optionTime small {
    display: inline;
    margin-left: 4px;
  }
  .optionTime b {
    display: block;
  }
  .optionFare {
    font-size: 13px;
  }
  .saveBar small:last-child {
    display: none;
  }
}
@media (max-width: 360px) {
  .tripTools .text {
    font-size: 13px;
  }
  .legSummary {
    font-size: 13px;
  }
  .stage span:last-child {
    font-size: 13px;
  }
}

.meter {
  grid-column: 1/-1;
  font-size: 13px;
}
.meter summary {
  cursor: pointer;
  padding: 10px 0;
}
.meter div {
  display: grid;
  gap: 10px;
  grid-template-columns: repeat(auto-fit, minmax(104px, 1fr));
  margin-top: 6px;
}
.meter label {
  min-width: 0;
}
.moreRoutes {
  width: 100%;
  font-size: 13px;
  color: var(--action);
}
.journeyMap .saveBar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: nowrap;
}
.journeyMap .saveBar button {
  width: auto;
  min-height: 44px;
  flex-shrink: 0;
}
.saveBar button.primary {
  flex: 1;
}
.stage,
.option,
.legSummary,
.compareAction,
.dayPreview {
  scroll-margin-block: 80px;
}
.roadDescription {
  row-gap: 3px;
}
.journeyMap .roadDescription small,
.journeyMap .quoteBasis {
  color: var(--dim);
  font-size: 12px;
}
.optionMain em {
  background: #e1f0fc;
  color: #155b84;
  border-radius: 4px;
  padding: 1px 4px;
}
.journeyMap .optionInfo.warning {
  padding: 2px 0;
  background: none;
  color: #984818;
  line-height: 1.4;
}
.options .option[aria-pressed='true'] {
  background: #e9f4fd;
  box-shadow: inset 3px 0 #4276a2;
}
@media (max-width: 510px) {
  .options .option {
    grid-template-columns: 18px minmax(0, 1fr) auto;
    column-gap: 9px;
    row-gap: 3px;
  }
  .optionTime {
    display: flex;
    align-items: baseline;
    justify-content: flex-end;
    gap: 5px;
  }
  .optionTime small {
    margin: 0;
  }
  .optionMain b {
    gap: 4px;
  }
  .journeyMap .saveBar {
    padding: 8px 0;
    gap: 4px;
  }
}
@media (max-width: 360px) {
  .optionTime {
    display: block;
  }
  .optionTime small {
    display: block;
  }
}
</style>
