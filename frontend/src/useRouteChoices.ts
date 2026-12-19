import { computed, onUnmounted, ref, shallowRef, watch, type ComputedRef, type Ref } from 'vue'
import type { Place, TripItem } from './model'
import {
  compareRoutes,
  coords,
  drivingRoad,
  findRoad,
  hangzhouTaxi,
  metroRoad,
  optimizeDay,
  routeKey,
  schedule,
  taxiRoad,
  type Mode,
  type Road,
  type Transfer,
} from './routing'

type Raw = Road & { taxiFare?: number; tolls?: number }
export const distance = (m: number) => (m >= 1000 ? (m / 1000).toFixed(1) + ' 公里' : m + ' 米')
const endpoint = '/api/v1/transport/amap'
const unavailable = '暂无可靠路线，可手填用时或重新查询'
const urban = new Set(['hz-bridge', 'hz-moon', 'hz-temple', 'hz-westlake'])

async function amapRoutes(from: string, to: string, mode: Mode, signal: AbortSignal) {
  const res = await fetch(endpoint + '?' + new URLSearchParams({ from, to, mode }), {
    signal: AbortSignal.any([signal, AbortSignal.timeout(18000)]),
  })
  if (!res.ok) throw Error()
  const data: { routes?: Raw[] } = await res.json()
  if (!Array.isArray(data.routes)) throw Error()
  return data.routes.map((r, index) => {
    const road = {
      ...r,
      mode,
      gcj: true,
      offset: 0,
      source: '高德地图',
      taxiFare: index ? undefined : r.taxiFare,
    }
    return mode === '地铁' ? metroRoad(road) : road
  })
}

export function useRouteChoices(
  stops: ComputedRef<TripItem[]>,
  places: ComputedRef<(Place | undefined)[]>,
  legs: Ref<Record<string, Transfer>>,
) {
  const web = ref(false),
    useAmap = ref(false)
  const domesticRoad = computed(() => useAmap.value && web.value)
  const raw = shallowRef<Record<string, Raw[]>>({})
  const wait = ref<number | ''>(5),
    energy = ref<number | ''>(0.6)
  const meter = ref<{ base: number | ''; km: number | ''; rate: number | '' }>({
    base: '',
    km: '',
    rate: '',
  })
  const manualTariff = computed(() => {
    const { base, km, rate } = meter.value
    if (
      base === '' ||
      km === '' ||
      rate === '' ||
      base <= 0 ||
      km < 0 ||
      rate < 0 ||
      Math.max(base, km, rate) > 1000
    )
      return
    return { label: '自定义费率 · ', start: base, includedKm: km, perKm: rate }
  })
  const waitOK = computed(
    () =>
      typeof wait.value === 'number' &&
      Number.isInteger(wait.value) &&
      wait.value >= 0 &&
      wait.value <= 360,
  )
  const costOK = computed(
    () => typeof energy.value === 'number' && energy.value >= 0 && energy.value <= 100,
  )
  const busy = ref(''),
    loaded = ref(false),
    errors = ref<Record<string, string>>({})
  const preference = ref<'最快' | '省钱'>('最快'),
    preview = ref(false)
  let request = new AbortController()
  const availability = new AbortController()
  fetch(endpoint + '/status', {
    signal: AbortSignal.any([availability.signal, AbortSignal.timeout(4000)]),
  })
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      web.value = data?.available === true
    })
    .catch(() => {})
  function cancel() {
    request.abort()
    request = new AbortController()
    busy.value = ''
  }
  onUnmounted(() => {
    cancel()
    availability.abort()
  })
  const valid = (i: number) => i > 0 && !!coords(places.value[i - 1]) && !!coords(places.value[i])
  const roads = computed(() => {
    const results: Record<string, Road[]> = { ...raw.value }
    for (const [key, routes] of Object.entries(raw.value)) {
      if (!key.endsWith('/驾车')) continue
      const [a, b] = key.split('/')
      const tariff = manualTariff.value ?? (urban.has(a) && urban.has(b) ? hangzhouTaxi : undefined)
      results[key] = routes.map((r) =>
        drivingRoad(r, { yuanPerKm: costOK.value ? Number(energy.value) : undefined, tolls: r.tolls }),
      )
      if (waitOK.value)
        results[key.replace(/驾车$/, '打车')] = routes.map((r) =>
          taxiRoad(r, { wait: Number(wait.value), quotedFare: r.taxiFare, tariff }),
        )
    }
    return results
  })
  const plan = computed(() => schedule(stops.value, roads.value, legs.value))
  const suggested = computed(() =>
    preview.value && !busy.value
      ? optimizeDay(stops.value, roads.value, legs.value, preference.value)
      : undefined,
  )
  const options = (i: number) => compareRoutes(stops.value, roads.value, legs.value, i)
  watch(
    [useAmap, domesticRoad, () => stops.value.map((s) => [s.id, s.place].join(':')).join('/')],
    () => {
      cancel()
      raw.value = {}
      errors.value = {}
      loaded.value = false
      preview.value = false
    },
    { flush: 'sync' },
  )
  async function road(i: number, selected: Mode, signal: AbortSignal) {
    const mode = selected === '打车' ? '驾车' : selected
    if (
      signal.aborted ||
      !valid(i) ||
      mode === '其他' ||
      mode === '公交' ||
      (mode === '地铁' && !domesticRoad.value)
    )
      return
    const leg = plan.value[i]?.leg
    if (!leg) return
    const key = routeKey({ ...leg, mode })
    if (raw.value[key]) return
    busy.value = '第 ' + i + ' 段 · ' + mode
    errors.value[key] = ''
    try {
      const result = domesticRoad.value
        ? await amapRoutes(leg.start, leg.finish, mode, signal)
        : (await findRoad(places.value[i - 1], places.value[i], mode, signal)).map((r) => ({
            ...r,
            source: 'OSRM',
          }))
      if (signal.aborted) return
      if (result.length) raw.value = { ...raw.value, [key]: result }
      else errors.value[key] = mode === '地铁' ? '未找到同城地铁方案，可分项估时' : unavailable
    } catch {
      if (!signal.aborted)
        errors.value[key] = domesticRoad.value ? '高德暂不可用，请重试或切回开放路网' : unavailable
    }
  }
  function issue(leg: Transfer) {
    if (leg.mode === '打车' && !waitOK.value) return '请先设置等车时间'
    return errors.value[routeKey({ ...leg, mode: leg.mode === '打车' ? '驾车' : leg.mode })]
  }
  async function load(index?: number, all = false, single?: Mode) {
    if (busy.value) return
    const signal = request.signal
    if (index == null && !all && loaded.value) {
      raw.value = {}
      errors.value = {}
    }
    loaded.value = true
    preview.value = false
    try {
      for (let i = 1; i < plan.value.length && !signal.aborted; i++) {
        if (index != null && i !== index) continue
        const leg = plan.value[i].leg!
        if (index == null && leg.minutes != null) continue
        const modes: Mode[] = single
          ? [single]
          : all || index != null
            ? ['步行', '骑行', '驾车', '地铁']
            : [leg.mode]
        for (const mode of modes) await road(i, mode, signal)
      }
      if (!signal.aborted && all) preview.value = true
    } finally {
      if (!signal.aborted) busy.value = ''
    }
  }
  return {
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
  }
}
