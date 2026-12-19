<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Layers, Minus, Plus, Scan } from 'lucide-vue-next'
import { createProjector, loadAmap, type AmapView, type Overlay, type Position } from '../amap'
import type { Place } from '../model'
import { coords, type Road } from '../routing'

const props = defineProps<{
  places: (Place | undefined)[]
  roads?: (Road | undefined)[]
  selected?: number
  around?: Place[]
}>()
const emit = defineEmits<{ pick: [index: number]; nearby: [id: string]; fallback: [] }>()
const container = ref<HTMLElement>()
const ready = ref(false)
const zoom = ref(14)
const layers = ref(false)
const category = ref('关闭')
function selectLayer(value: string) {
  category.value = value
  layers.value = false
}
const themes = computed(() => [...new Set(props.around?.map((p) => p.theme))])
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
const markers = computed(() =>
  props.places.flatMap((p, index) => {
    const point = coords(p)
    return point ? [{ index, name: p!.name, at: [...point] as Position }] : []
  }),
)
const nearby = computed(() =>
  category.value === '关闭'
    ? []
    : (props.around || []).flatMap((p) => {
        if (category.value !== '全部' && category.value !== p.theme) return []
        if (props.places.some((stop) => stop?.id === p.id)) return []
        const point = coords(p)
        return point ? [{ id: p.id, name: p.name, at: [...point] as Position }] : []
      }),
)
// Keep disconnected geometry separate. Never join a station to a road across a gap.
const paths = computed(() =>
  (props.roads || []).flatMap((road) => {
    if (!road) return []
    const segments = road.sections?.length ? road.sections : [road.points]
    return segments.filter((path) => path.length > 1).map((points) => ({ ...road, points }))
  }),
)
let map: AmapView | undefined
let overlays: Overlay[] = []
let stops: { index: number; button: HTMLElement; at: Position }[] = []
let extras: Overlay[] = []
let destroyed = false
let timer: number | undefined
let resize: ResizeObserver | undefined
let project: ReturnType<typeof createProjector> | undefined
let request: AbortController | undefined
let routeChanged = false

function fit() {
  if (!container.value || !map || !overlays.length) return
  const short = container.value.clientHeight < 240
  map.setFitView(overlays, true, short ? [54, 50, 38, 38] : [90, 84, 54, 54], 16)
}
function fail() {
  if (destroyed) return
  cleanup()
  emit('fallback')
}
function cleanup() {
  destroyed = true
  request?.abort()
  clearTimeout(timer)
  resize?.disconnect()
  map?.destroy()
  map = undefined
}
onBeforeUnmount(cleanup)
function highlight(pan: boolean) {
  const chosen = stops.find((p) => p.index === props.selected) ?? stops[0]
  for (const stop of stops) stop.button.setAttribute('aria-pressed', String(stop === chosen))
  if (pan && chosen) map?.setCenter(chosen.at, reduce.matches)
}
watch(
  () => props.selected,
  () => highlight(true),
)

// Use text nodes even for user-created places. Do not insert names as SDK HTML.
function pin(name: string, index: number | undefined, action: () => void) {
  const element = document.createElement('div')
  element.className = index == null ? 'vistaNearby' : 'vistaStop'
  element.tabIndex = 0
  element.setAttribute('role', 'button')
  element.setAttribute(
    'aria-label',
    index == null ? '查看附近的' + name : '定位第 ' + (index + 1) + ' 站 ' + name,
  )
  element.onkeydown = (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    e.preventDefault()
    e.stopPropagation()
    action()
  }
  const dot = document.createElement('span')
  if (index != null) dot.textContent = String(index + 1)
  const title = document.createElement('b')
  title.textContent = name
  element.append(dot, title)
  return element
}

async function draw(reset: boolean) {
  if (destroyed) return
  routeChanged ||= reset
  request?.abort()
  request = new AbortController()
  const { signal } = request
  try {
    const sdk = await loadAmap()
    if (signal.aborted) return
    project ??= createProjector(sdk)
    const positions = markers.value
    if (!positions.length) return fail()
    const roads = paths.value
    const around = nearby.value
    const points = [
      ...positions.map((p) => p.at),
      ...roads.flatMap((road) => (road.gcj ? [] : road.points)),
      ...around.map((p) => p.at),
    ]
    const convert = await project(points, signal)
    if (signal.aborted || !container.value) return
    if (!map) {
      map = new sdk.Map(container.value, {
        center: convert(positions[0].at),
        zoom: 14,
        zooms: [3, 19],
        viewMode: '2D',
        resizeEnable: true,
        animateEnable: !reduce.matches,
        rotateEnable: false,
      })
      timer = window.setTimeout(fail, 12000)
      map.on('complete', () => {
        clearTimeout(timer)
        ready.value = true
      })
      map.on('zoomend', () => {
        if (map) zoom.value = map.getZoom()
      })
      resize = new ResizeObserver(() => {
        map?.resize()
        fit()
      })
      resize.observe(container.value)
    }
    if (extras.length) map.remove(extras)
    extras = around.map((p) => {
      const action = () => emit('nearby', p.id)
      const marker = new sdk.Marker({
        position: convert(p.at),
        content: pin(p.name, undefined, action),
        anchor: 'center',
        zIndex: 90,
      })
      marker.on('click', action)
      return marker
    })
    if (extras.length) map.add(extras)
    if (!routeChanged && overlays.length) return
    if (overlays.length) map.remove(overlays)
    overlays = roads.map(
      (road) =>
        new sdk.Polyline({
          path: road.gcj ? road.points : road.points.map(convert),
          strokeColor: road.mode === '步行' ? '#166494' : road.mode === '骑行' ? '#884c23' : '#24354a',
          strokeStyle: ['步行', '骑行'].includes(road.mode) ? 'dashed' : 'solid',
          strokeWeight: 4,
          isOutline: true,
          outlineColor: '#ffffff',
          borderWeight: 1.5,
          lineJoin: 'round',
        }),
    )
    stops = positions.map(({ index, at, name }) => {
      const action = () => emit('pick', index)
      const button = pin(name, index, action)
      const position = convert(at)
      const marker = new sdk.Marker({ position, content: button, anchor: 'center', zIndex: 120 })
      marker.on('click', action)
      overlays.push(marker)
      return { index, button, at: position }
    })
    map.add(overlays)
    routeChanged = false
    highlight(false)
    fit()
  } catch {
    if (!signal.aborted) fail()
  }
}
onMounted(() => draw(true))
watch([markers, paths, nearby], ([m, p, n], [oldM, oldP, oldN]) => {
  // Parent renders fresh arrays for every selection. Do not reset a user's
  // viewport, or issue another conversion, unless the geometry changed.
  const reset =
    JSON.stringify(m) !== JSON.stringify(oldM) ||
    p.length !== oldP.length ||
    p.some((road, i) => road !== oldP[i])
  if (reset || JSON.stringify(n) !== JSON.stringify(oldN)) draw(reset)
})
</script>
<template>
  <div class="amapView" @keydown.esc="layers = false">
    <div ref="container" class="surface" role="region" aria-label="行程地图 · 高德地图" />
    <span v-if="!ready" class="status" role="status">正在加载高德地图…</span>
    <template v-else>
      <div class="amapTools">
        <VButton class="icon" aria-label="放大" :disabled="zoom >= 19" @click="map?.zoomIn()"
          ><Plus
        /></VButton>
        <VButton class="icon" aria-label="缩小" :disabled="zoom <= 3" @click="map?.zoomOut()"
          ><Minus
        /></VButton>
        <VButton class="icon" aria-label="显示完整行程" @click="fit"><Scan /></VButton>
      </div>
      <div v-if="around?.length" class="amapExtras">
        <VButton class="icon" aria-label="周边地点" :aria-expanded="layers" @click="layers = !layers"
          ><Layers
        /></VButton>
        <div v-if="layers" class="stack">
          <VButton
            v-for="theme in ['关闭', '全部', ...themes]"
            :key="theme"
            :class="category === theme ? 'soft' : 'text'"
            @click="selectLayer(theme)"
            >{{ theme === '关闭' ? '隐藏周边' : theme }}</VButton
          >
        </div>
      </div>
    </template>
  </div>
</template>
<style scoped>
.amapView,
.surface {
  position: absolute;
  inset: 0;
  isolation: isolate;
  background: #edf3f7;
  container-type: size;
}
.surface {
  z-index: 0;
}
.surface :deep(:is(.vistaStop, .vistaNearby)) {
  position: relative;
  width: 44px;
  height: 44px;
  display: grid;
  place-items: center;
  cursor: pointer;
}
.surface :deep(:is(.vistaStop, .vistaNearby) span) {
  display: grid;
  place-items: center;
  height: 26px;
  min-width: 26px;
  border-radius: 14px;
  padding: 0 4px;
  border: 2px solid white;
  font:
    600 13px/1 system-ui,
    sans-serif;
  color: white;
  background: #517da6;
  box-shadow: 0 1px 5px #15354d44;
}
.surface :deep(.vistaStop[aria-pressed='true'] span) {
  background: #172b40;
}
.surface :deep(:is(.vistaStop, .vistaNearby):focus-visible span) {
  outline: 2px solid #20557c;
  outline-offset: 1px;
}
.surface :deep(.vistaNearby span) {
  height: 16px;
  min-width: 16px;
  background: #b36732;
}
.surface :deep(:is(.vistaStop, .vistaNearby) b) {
  position: absolute;
  bottom: 38px;
  color: #102135;
  text-shadow:
    0 0 3px white,
    0 0 3px white;
  font:
    650 12px/1.3 system-ui,
    sans-serif;
  white-space: nowrap;
  max-width: 12em;
  overflow: hidden;
  text-overflow: ellipsis;
  pointer-events: none;
}
.surface :deep(.vistaStop[aria-pressed='false']:not(:focus-visible) b) {
  display: none;
}
.amapTools,
.amapExtras,
.status {
  position: absolute;
  bottom: 34px;
  left: 14px;
  display: flex;
  isolation: isolate;
}
.status {
  font-size: 13px;
  padding: 10px;
  background: #ffffffed;
  border-radius: 16px;
}
.amapExtras {
  inset: calc(max(10px, env(safe-area-inset-top)) + 46px) 10px auto auto;
  flex-direction: column;
  align-items: flex-end;
}
.amapExtras .stack {
  max-height: calc(100cqh - 140px);
  overflow-y: auto;
  padding: 6px;
  background: #fffffff5;
  border-radius: 16px;
}
.amapTools::before,
.amapExtras > .icon::before {
  content: '';
  position: absolute;
  inset: 4px 0;
  z-index: -1;
  background: #fffffff5;
  box-shadow: 0 2px 10px #16324418;
  border-radius: 20px;
}
.amapView .icon {
  position: relative;
  display: grid;
  place-items: center;
  border: 0;
  padding: 0;
  width: 44px;
  height: 44px;
  background: transparent;
  outline: none;
  isolation: isolate;
  box-shadow: none;
}
.amapView .icon svg {
  width: 17px;
  height: 17px;
}
.amapTools .icon::before {
  content: '';
  position: absolute;
  inset: 7px;
  border-radius: 50%;
  z-index: -1;
}
.amapExtras > .icon::before {
  inset: 4px;
}
.amapView .icon:focus-visible::before {
  outline: 2px solid #286590;
  outline-offset: -2px;
  background: #e5f2fa;
}
@media (hover: hover) {
  .amapView .icon:enabled:hover::before {
    background: #e7eff6;
  }
}
.amapView .icon:enabled:active::before {
  background: #d2e5f3;
}
@container (height < 255px) {
  .amapExtras {
    display: none;
  }
}
</style>
