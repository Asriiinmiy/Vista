<script setup lang="ts">
import { computed, ref, watch, onUnmounted } from 'vue'
import { Layers, MapPinned, ExternalLink, Plus, Minus, Scan } from 'lucide-vue-next'
import type { Place } from '../model'
import { project } from '../geography'
import type { Road } from '../routing'
const props = defineProps<{
  places: (Place | undefined)[]
  around?: Place[]
  stateKey?: string
  fill?: boolean
  footprints?: boolean
  cluster?: boolean
  roads?: (Road | undefined)[]
  selected?: number
  loaded?: boolean
}>()
const emit = defineEmits<{ pick: [index: number]; nearby: [id: string] }>()
const category = ref('关闭')
const layers = ref(false)
function select(index: number) {
  active.value = index
  emit('pick', points.value[index].i)
}
const lines = computed(
  () =>
    props.roads?.flatMap((road, i) =>
      road ? [{ i, mode: road.mode, coords: road.points.map(([lng, lat]) => project(lat, lng)) }] : [],
    ) || [],
)
const points = computed(() =>
  props.places.flatMap((p, i) => {
    const g = p?.guide
    return !g || g.sample || g.lat == null || g.lng == null
      ? []
      : [{ name: p!.name, i, ...project(g.lat, g.lng), lat: g.lat, lng: g.lng }]
  }),
)
const active = ref(0),
  zoomOffset = ref(0),
  show = ref(sessionStorage.getItem('Vista:basemap') === 'on'),
  failed = ref(false)
const chosen = computed(() => points.value[active.value] || points.value[0])
watch(
  () => [props.selected, points.value.map((p) => p.i).join('/')],
  () => {
    active.value = Math.max(
      0,
      points.value.findIndex((p) => p.i === props.selected),
    )
  },
  { immediate: true },
)
watch(
  () => props.loaded,
  (v) => {
    if (v) show.value = true
  },
  { immediate: true },
)
type Point = { x: number; y: number }
const maxZoom = 19
const pan = ref<Point>({ x: 0, y: 0 })
const shift = ref<Point>({ x: 0, y: 0 })
const pinchScale = ref(1)
const pointers = new Map<number, Point>()
const drag = ref<{ origin: Point; distance: number }>()
const saved = props.stateKey ? sessionStorage.getItem(props.stateKey) : null
if (saved) {
  const view = JSON.parse(saved)
  zoomOffset.value = view.zoom
  pan.value = view.pan
}
watch([zoomOffset, pan], () => {
  if (props.stateKey)
    sessionStorage.setItem(props.stateKey, JSON.stringify({ zoom: zoomOffset.value, pan: pan.value }))
})
watch([active, () => points.value.map((p) => p.name).join('/')], () => {
  pan.value = { x: 0, y: 0 }
})
function local(e: MouseEvent): Point {
  const rect = (e.currentTarget as SVGSVGElement).getBoundingClientRect()
  return {
    x: ((e.clientX - rect.left) * w.value) / rect.width,
    y: ((e.clientY - rect.top) * h.value) / rect.height,
  }
}
function touches() {
  const [a, b] = pointers.values()
  if (!b) return { origin: a, distance: 0 }
  return {
    origin: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    distance: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
  }
}
function begin(e: PointerEvent) {
  if (
    e.button !== 0 ||
    pointers.size >= 2 ||
    (!pointers.size && (e.target as Element).closest('[role=button]'))
  )
    return
  const svg = e.currentTarget as SVGSVGElement
  svg.setPointerCapture(e.pointerId)
  pointers.set(e.pointerId, local(e))
  if (pointers.size === 2) commitPan()
  drag.value = touches()
}
function move(e: PointerEvent) {
  if (!drag.value || !pointers.has(e.pointerId) || !map.value) return
  pointers.set(e.pointerId, local(e))
  const { origin, distance } = touches()
  const start = drag.value
  const scale = start.distance
    ? Math.max(2 ** (1 - map.value.z), Math.min(2 ** (maxZoom - map.value.z), distance / start.distance))
    : 1
  pinchScale.value = scale
  shift.value = { x: origin.x - start.origin.x * scale, y: origin.y - start.origin.y * scale }
}
function commitPan() {
  pan.value = { x: pan.value.x + shift.value.x, y: pan.value.y + shift.value.y }
  shift.value = { x: 0, y: 0 }
}
function finish(e: PointerEvent) {
  if (!drag.value || !pointers.has(e.pointerId)) return
  if (drag.value.distance) {
    zoom(Math.round(Math.log2(pinchScale.value)), drag.value.origin, touches().origin)
    pinchScale.value = 1
    shift.value = { x: 0, y: 0 }
  } else commitPan()
  pointers.delete(e.pointerId)
  drag.value = pointers.size ? touches() : undefined
}
// Preserve the geographic point under the cursor or between the two fingers.
function zoom(delta: number, anchor?: Point, target = anchor) {
  const view = map.value
  if (!view) return
  const z = Math.max(1, Math.min(maxZoom, view.z + delta))
  const ratio = 2 ** (z - view.z)
  const center = { x: w.value / 2, y: h.value / 2 }
  const at = anchor || center
  const to = target || center
  const offset = z - view.initial
  const origin = view.origin(z, offset)
  const panned = pan.value.x || pan.value.y
  pan.value =
    anchor || panned
      ? {
          x: origin.x + to.x - (view.x + at.x) * ratio,
          y: origin.y + to.y - (view.y + at.y) * ratio,
        }
      : { x: 0, y: 0 }
  zoomOffset.value = offset
}
let lastWheel = -Infinity
let lastZoom = -Infinity
let accumulated = 0
function wheel(e: WheelEvent) {
  if (!props.fill || !props.stateKey || e.ctrlKey || e.metaKey || e.shiftKey || !e.deltaY || drag.value)
    return
  e.preventDefault()
  const now = performance.now()
  if (now - lastWheel > 200 || Math.sign(accumulated) !== Math.sign(e.deltaY)) accumulated = 0
  lastWheel = now
  accumulated += e.deltaY * (e.deltaMode === 1 ? 20 : e.deltaMode === 2 ? 100 : 1)
  if (Math.abs(accumulated) < 55 || now - lastZoom < 110) return
  zoom(-Math.sign(accumulated), local(e))
  accumulated = 0
  lastZoom = now
}
function doubleClick(e: MouseEvent) {
  if (!(e.target as Element).closest('[role=button]')) zoom(e.shiftKey ? -1 : 1, local(e))
}
const box = ref<HTMLElement>(),
  w = ref(520),
  h = ref(290)
const observer = new ResizeObserver(([e]) => {
  w.value = Math.max(100, e.contentRect.width)
  h.value = Math.max(80, e.contentRect.height)
})
watch(box, (v) => {
  observer.disconnect()
  if (v) observer.observe(v)
})
onUnmounted(() => observer.disconnect())
const map = computed(() => {
  const pts = points.value
  if (!pts.length) return null
  const bounds = [...pts, ...lines.value.flatMap((l) => l.coords)]
  const xs = bounds.map((p) => p.x),
    ys = bounds.map((p) => p.y)
  const west = Math.min(...xs),
    north = Math.min(...ys),
    dx = Math.max(...xs) - west,
    dy = Math.max(...ys) - north
  const initial = Math.max(
    1,
    Math.min(
      16,
      Math.floor(
        Math.log2(
          Math.min((w.value - 76) / dx, Math.max(18, h.value - (h.value < 190 ? 85 : 160)) / dy) / 256,
        ),
      ),
    ),
  )
  const z = Math.max(1, Math.min(maxZoom, initial + zoomOffset.value))
  const size = 256 * 2 ** z
  function origin(level: number, offset: number) {
    const pixels = 256 * 2 ** level
    return {
      x: (offset ? chosen.value.x : west + dx / 2) * pixels - w.value / 2,
      y:
        (offset ? chosen.value.y : north + dy / 2) * pixels -
        (h.value < 190 ? h.value * 0.43 : h.value / 2),
    }
  }
  const start = origin(z, zoomOffset.value)
  // Keep the 256 px raster and map overlay on the same integer pixel grid.
  const x = Math.round(start.x - pan.value.x)
  const y = Math.round(start.y - pan.value.y)
  const tiles = []
  for (let i = Math.floor(x / 256); i < Math.ceil((x + w.value) / 256); i++)
    for (let j = Math.floor(y / 256); j < Math.ceil((y + h.value) / 256); j++) {
      if (i >= 0 && j >= 0 && i < 2 ** z && j < 2 ** z)
        tiles.push({
          x: i * 256 - x,
          y: j * 256 - y,
          url: 'https://tile.openstreetmap.org/' + z + '/' + i + '/' + j + '.png',
        })
    }
  const positions: { x: number; y: number; i: number; index: number; count: number }[] = []
  pts.forEach((p, index) => {
    let px = p.x * size - x,
      py = p.y * size - y
    if (!props.cluster)
      for (let k = 0; k < 30 && positions.some((q) => Math.hypot(q.x - px, q.y - py) < 37); k++) {
        const radius = 40 * Math.ceil((k + 1) / 6)
        px = Math.min(w.value - 22, Math.max(22, p.x * size - x + radius * Math.cos(k * 1.0472)))
        py = Math.min(h.value - 22, Math.max(22, p.y * size - y + radius * Math.sin(k * 1.0472)))
      }
    const group =
      props.cluster && z < maxZoom && positions.find((q) => Math.hypot(q.x - px, q.y - py) < 45)
    if (group) group.count++
    else positions.push({ x: px, y: py, i: p.i, index, count: 1 })
  })
  const extras = (props.around || []).flatMap((p) => {
    const a = p.guide
    if (
      category.value === '关闭' ||
      (category.value !== '全部' && category.value !== p.theme) ||
      !a ||
      a.sample ||
      a.lat == null ||
      a.lng == null ||
      props.places.some((v) => v?.id === p.id)
    )
      return []
    const projected = project(a.lat, a.lng)
    const mx = projected.x * size - x,
      my = projected.y * size - y
    if (
      mx < 35 ||
      mx > w.value - 35 ||
      my < 65 ||
      my > h.value - 65 ||
      positions.some((v) => Math.hypot(v.x - mx, v.y - my) < 46)
    )
      return []
    return [{ id: p.id, name: p.name, x: mx, y: my }]
  })
  return {
    origin,
    initial,
    x,
    y,
    extras,
    z,
    tiles,
    positions,
    paths: lines.value.map((l) => ({
      ...l,
      points: l.coords.map((p) => [p.x * size - x, p.y * size - y].join(',')).join(' '),
    })),
  }
})
function pickMarker(p: { count: number; index: number }) {
  if (p.count === 1) {
    select(p.index)
    return
  }
  active.value = p.index
  pan.value = { x: 0, y: 0 }
  zoomOffset.value += Math.min(3, maxZoom - map.value!.z)
}
watch(() => props.places.map((p) => p?.id).join('/'), reset)
function enable() {
  show.value = true
  sessionStorage.setItem('Vista:basemap', 'on')
}
function reset() {
  pan.value = { x: 0, y: 0 }
  zoomOffset.value = 0
}
</script>
<template>
  <div v-if="map && chosen" class="atlas" :data-zoom="map.z" :class="{ fill, shallow: h < 190 }">
    <small v-if="fill && !show" class="mapNote">OpenStreetMap · 点击加载底图</small>
    <div v-if="around?.length && h >= 260" class="layerButtons">
      <VButton class="icon" aria-label="周边地点" :aria-expanded="layers" @click="layers = !layers"
        ><Layers
      /></VButton>
      <div class="stack" v-if="layers">
        <VButton
          v-for="v in ['关闭', '全部', ...new Set(around.map((p) => p.theme))]"
          :key="v"
          :class="category === v ? 'soft' : 'text'"
          @click="
            ($event) => {
              category = v
              layers = false
            }
          "
          >{{ v === '关闭' ? '隐藏周边' : v }}</VButton
        >
      </div>
    </div>
    <div class="bar row between">
      <VButton v-if="!show" class="text" title="向 OpenStreetMap 请求地图范围" @click="enable"
        ><MapPinned />加载地图</VButton
      >
      <div class="row">
        <VButton class="icon" aria-label="放大" :disabled="map.z >= maxZoom" @click="zoom(1)"
          ><Plus /></VButton
        ><VButton class="icon" aria-label="缩小" :disabled="map.z <= 1" @click="zoom(-1)"
          ><Minus /></VButton
        ><VButton class="icon" aria-label="查看全图" @click="reset"><Scan /></VButton>
      </div>
      <a
        :href="
          'https://www.openstreetmap.org/?mlat=' +
          chosen.lat +
          '&mlon=' +
          chosen.lng +
          '#map=13/' +
          chosen.lat +
          '/' +
          chosen.lng
        "
        class="text"
        target="_blank"
        rel="noreferrer"
        >{{ chosen.name }}<ExternalLink
      /></a>
    </div>
    <div ref="box" class="canvas" :class="{ plain: !show || failed }" v-if="points.length">
      <svg
        role="img"
        :style="{ touchAction: 'none', cursor: drag ? 'grabbing' : 'grab' }"
        @dblclick="doubleClick"
        @wheel="wheel"
        @pointerdown="begin"
        @pointermove="move"
        @pointerup="finish"
        @pointercancel="finish"
        @lostpointercapture="finish"
        :aria-label="points.map((p) => p.name).join('、')"
        :viewBox="'0 0 ' + w + ' ' + h"
      >
        <g :transform="'translate(' + shift.x + ' ' + shift.y + ') scale(' + pinchScale + ')'">
          <g v-if="show && !failed">
            <image
              v-for="tile in map.tiles"
              :key="tile.url"
              :x="tile.x"
              :y="tile.y"
              width="256"
              height="256"
              :href="tile.url"
              @load="($event.currentTarget as SVGImageElement).classList.add('arrived')"
              @error="failed = true"
            />
          </g>
          <g
            v-for="line in map.paths"
            :key="line.i"
            fill="none"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <polyline :points="line.points" stroke="white" stroke-width="7" />
            <polyline
              :points="line.points"
              :stroke="line.mode === '步行' ? '#166494' : line.mode === '骑行' ? '#884c23' : '#24354a'"
              stroke-width="4"
              :stroke-dasharray="line.mode === '步行' ? '1 7' : line.mode === '骑行' ? '8 6' : undefined"
            />
          </g>
          <g
            v-for="v in map.extras"
            :key="v.id"
            role="button"
            tabindex="0"
            :aria-label="'查看附近的' + v.name"
            @click="emit('nearby', v.id)"
            @keydown.enter="emit('nearby', v.id)"
            :transform="'translate(' + v.x + ' ' + v.y + ')'"
            style="cursor: pointer"
          >
            <circle r="22" fill="transparent" />
            <circle r="8" fill="#c6864d" stroke="white" stroke-width="3" />
            <text
              y="24"
              text-anchor="middle"
              paint-order="stroke"
              stroke="white"
              stroke-width="3"
              font-size="12"
            >
              {{ v.name }}
            </text>
          </g>
          <g
            v-for="p in map.positions"
            :key="p.i"
            role="button"
            tabindex="0"
            :aria-label="
              p.count > 1
                ? '放大附近 ' + p.count + ' 个地点'
                : '定位第 ' + (p.i + 1) + ' 站 ' + points[p.index].name
            "
            @keydown.enter="pickMarker(p)"
            @keydown.space.prevent="pickMarker(p)"
            style="cursor: pointer"
            @click="pickMarker(p)"
            :transform="'translate(' + p.x + ' ' + p.y + ')'"
          >
            <text
              v-if="fill && active === p.index"
              text-anchor="middle"
              :y="p.y < 60 ? 31 : -21"
              font-size="12"
              font-weight="700"
              stroke="white"
              stroke-width="4"
              paint-order="stroke"
            >
              {{ points[p.index].name.slice(0, 12) }}
            </text>
            <circle r="22" fill="transparent" />
            <circle
              :r="p.count > 1 ? 17 : p.i > 98 ? 15 : 12.5"
              :fill="p.count > 1 ? '#1e4560' : active === p.index ? '#172b40' : '#517da6'"
              stroke="white"
              stroke-width="2"
            />
            <text text-anchor="middle" y="4.5" fill="white" font-size="13" font-weight="600">
              {{ p.count > 1 ? '×' + p.count : p.i + 1 }}
            </text>
          </g>
        </g>
      </svg>
      <a
        v-if="show && !failed"
        href="https://www.openstreetmap.org/copyright"
        target="_blank"
        rel="noreferrer"
        >© OpenStreetMap contributors</a
      >
    </div>
    <VButton v-if="failed" class="text" @click="failed = false">底图未加载，点此重试</VButton>
    <div v-if="!fill && points.length > 1 && !roads && points.length <= 12" class="row flow">
      <VButton
        v-for="(point, index) in points"
        :key="point.i"
        :class="active === index ? 'soft' : 'text'"
        @click="select(index)"
        >{{ point.i + 1 }} {{ point.name }}</VButton
      >
    </div>
    <small v-if="!fill && (!roads || !lines.length)"
      >{{
        footprints
          ? '按景点参考坐标标记。'
          : lines.length
            ? '路径来自 OSRM · © OpenStreetMap 贡献者。'
            : '仅标记参考点。'
      }}{{ places.length > points.length ? '无坐标的安排已略过。' : '' }}底图由 OpenStreetMap
      提供。</small
    >
  </div>
  <small v-else>暂无可定位的景点，示例地点不参与地图定位。</small>
</template>
<style scoped>
.atlas {
  min-width: 0;
  display: grid;
  gap: 10px;
}
.bar {
  flex-wrap: wrap;
}
.canvas {
  position: relative;
  overflow: hidden;
  border-radius: 14px;
  background: linear-gradient(30deg, #eaf1f4, #f6f6ee);
}
.canvas.plain {
  background-color: #f0f5f8;
  background-image:
    linear-gradient(#58749510 1px, transparent 1px),
    linear-gradient(90deg, #58749510 1px, transparent 1px);
  background-size: 28px 28px;
}
.atlas:not(.fill) .canvas {
  width: 100%;
  aspect-ratio: 52/29;
  max-height: 420px;
}
.atlas:not(.fill) .canvas.plain {
  max-height: 220px;
}
.canvas g:focus-visible circle:last-of-type {
  stroke: #123e61;
  stroke-width: 5;
}
.canvas svg {
  display: block;
  width: 100%;
  height: 100%;
  user-select: none;
}
.canvas a {
  position: absolute;
  bottom: 0;
  right: 0;
  font-size: 11px;
  background: #fffe;
  padding: 3px 6px;
}

.mapNote {
  position: absolute;
  bottom: 90px;
  left: 22px;
  z-index: 1;
}
.fill.atlas {
  position: absolute;
  inset: 0;
  display: block;
  background: #e8f3fa;
}
.fill .canvas {
  height: 100%;
  border-radius: 0;
}
.fill .canvas svg {
  height: 100%;
  max-height: none;
}
.fill .bar,
.fill > .text {
  position: absolute;
  bottom: 12px;
  left: 14px;
  z-index: 2;
  border-radius: 24px;
  padding: 0 10px;
  background: #fffffff2;
  box-shadow: 0 4px 20px #18355315;
  max-width: calc(100% - 28px);
  font-size: 13px;
}
.fill > .text {
  bottom: 62px;
}
.fill .bar a {
  max-width: 140px;
  white-space: nowrap;
  overflow: hidden;
}
.fill .canvas.plain {
  background-color: #e8f2f6;
  background-size: 48px 48px;
}
.fill.shallow .bar,
.fill.shallow .mapNote {
  display: none;
}
.fill .bar {
  max-height: 44px;
  overflow: hidden;
}
.fill .bar a {
  font-size: 13px;
}
.fill .canvas a {
  z-index: 4;
}
.fill .canvas svg {
  touch-action: none;
}
@media (max-width: 800px) {
  .fill .bar {
    bottom: 50px !important;
  }
  .fill .bar a {
    max-width: 92px;
  }
  .fill .mapNote {
    bottom: 100px;
  }
  .fill.shallow .canvas text:not([fill='white']) {
    display: none;
  }
}

.layerButtons {
  position: absolute;
  z-index: 5;
  top: 70px;
  right: 14px;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
}
.layerButtons > .icon,
.layerButtons > .stack {
  background: white;
  border-radius: 24px;
  box-shadow: 0 4px 18px #12345718;
}
.layerButtons .stack {
  gap: 2px;
  max-height: min(200px, 28dvh);
  padding: 6px;
  overflow: auto;
}
.layerButtons button {
  min-height: 44px;
}
.fill .bar {
  gap: 0;
  flex-wrap: nowrap;
}
.fill .bar .row {
  gap: 0;
}
.fill .bar .text {
  font-size: 13px;
}
.fill .bar a {
  max-width: 95px;
}
.fill > .text {
  bottom: 115px;
}
.fill.shallow > .text {
  display: none;
}
@media (max-width: 650px) {
  .fill .bar a {
    display: none;
  }
  .fill .bar button {
    padding: 0 8px;
  }
}

.fill .bar {
  box-shadow: none;
  background: transparent;
  isolation: isolate;
  padding-inline: 3px;
}
.fill .bar:before,
.layerButtons > .icon:before {
  content: '';
  position: absolute;
  inset: 4px 0;
  z-index: -1;
  border-radius: 24px;
  background: #fffffff2;
  box-shadow: 0 2px 10px #16324418;
}
.layerButtons > .icon:before {
  inset: 4px;
}
.layerButtons > .icon {
  position: relative;
  isolation: isolate;
  background: transparent;
  box-shadow: none;
}
.fill .bar button svg,
.layerButtons > .icon svg {
  width: 17px;
  height: 17px;
}

.layerButtons {
  right: 10px;
  top: calc(max(10px, env(safe-area-inset-top)) + 46px);
}
.fill .bar .row button {
  width: 44px;
  flex: none;
}

/* The interaction target stays 44px. Paint feedback inside the 36px toolbar. */
.fill .bar button,
.fill .bar a,
.layerButtons > .icon {
  position: relative;
  isolation: isolate;
  background: transparent;
  -webkit-tap-highlight-color: transparent;
}
.fill .bar button:before,
.fill .bar a:before {
  content: '';
  position: absolute;
  inset: 7px 2px;
  border-radius: 18px;
  pointer-events: none;
  z-index: -1;
}
.fill .bar button.icon:before {
  inset: 7px;
}
.fill .bar :is(button, a):focus-visible,
.layerButtons > .icon:focus-visible {
  outline: 0;
}
.fill .bar :is(button, a):focus-visible:before,
.layerButtons > .icon:focus-visible:before {
  outline: 2px solid #286590;
  outline-offset: -2px;
  background: #e5f2fa;
}
@media (hover: hover) {
  .fill .bar :is(button:enabled, a):hover:before,
  .layerButtons > .icon:hover:before {
    background: #e7eff6;
  }
}
.fill .bar button:enabled:active:before,
.layerButtons > .icon:active:before {
  background: #d2e5f3;
}
@media (prefers-reduced-motion: no-preference) {
  .fill .bar :is(button, a):before,
  .layerButtons > .icon:before {
    transition: background-color 0.14s ease;
  }
}
@media (max-width: 350px) {
  .fill .bar {
    bottom: 68px !important;
  }
  .fill .mapNote {
    bottom: 116px;
  }
}
@media (prefers-reduced-motion: no-preference) {
  .canvas image.arrived {
    animation: reveal-tile 0.16s ease;
  }
}
@keyframes reveal-tile {
  from {
    opacity: 0;
  }
}
</style>
