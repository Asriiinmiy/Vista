<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useStore } from '../store'
import { Search, Compass, MapPin, SlidersHorizontal, Radio, RotateCcw } from 'lucide-vue-next'
import QuietState from '../components/QuietState.vue'
import { ago } from '../clock'
import { area, fields, relevance, matching } from '../lookup'
import { coords } from '../routing'
import MapRoute from '../components/MapRoute.vue'
import { useRoute, useRouter } from 'vue-router'
const s = useStore(),
  route = useRoute(),
  router = useRouter()
const from = (key: string, alt = '全部') => String(route.query[key] || alt)
const query = ref(from('q', '')),
  province = ref(from('area')),
  city = ref(from('city')),
  theme = ref(from('theme')),
  only = ref(from('only', '不限')),
  order = ref(from('order', '综合')),
  filtering = ref(false),
  focused = ref(0),
  map = ref(false),
  size = ref(12)
const base = computed(() => s.db.places)
const regions = computed(() => ['全部', ...new Set(base.value.map(area))])
const regionPlaces = computed(() =>
  base.value.filter((p) => province.value === '全部' || area(p) === province.value),
)
const cities = computed(() => ['全部', ...new Set(regionPlaces.value.map((p) => p.city))])
const themes = computed(() => ['全部', ...new Set(base.value.map((p) => p.theme))])
const state = computed(() => ({
  q: query.value.trim() || undefined,
  area: province.value === '全部' ? undefined : province.value,
  city: city.value === '全部' ? undefined : city.value,
  theme: theme.value === '全部' ? undefined : theme.value,
  only: only.value === '不限' ? undefined : only.value,
  order: order.value === '综合' ? undefined : order.value,
}))
watch(state, (q) => {
  size.value = 12
  void router.replace({ query: q })
})
const info = computed(() =>
  base.value.map((p) => ({
    p,
    last: s.feed(p.id)[0],
    count: s.db.posts.filter(
      (n) => !s.me.blocked?.includes(n.author) && (n.place === p.id || n.stages?.flat().includes(p.id)),
    ).length,
  })),
)
const places = computed(() => {
  const list = matching(
    info.value.filter(
      ({ p, last, count }) =>
        (province.value === '全部' || area(p) === province.value) &&
        (city.value === '全部' || city.value === p.city) &&
        (theme.value === '全部' || theme.value === p.theme) &&
        (only.value === '不限' ||
          (only.value === '有近况' && last) ||
          (only.value === '可定位' && coords(p)) ||
          (only.value === '有分享' && count)),
    ),
    ({ p }) => relevance(query.value, fields(p)),
  )
  if (order.value === '近况优先')
    list.sort((a, b) => (b.last?.observedAt || 0) - (a.last?.observedAt || 0))
  if (order.value === '分享最多') list.sort((a, b) => b.count - a.count)
  return list
})
function reset() {
  query.value = ''
  province.value = city.value = theme.value = '全部'
  only.value = '不限'
  order.value = '综合'
  map.value = false
}
function select(i: number) {
  focused.value = i
}
</script>
<template>
  <Back mobile-only to="/discover" />
  <div class="row between pageTitle">
    <h1>目的地</h1>
    <VButton class="text" @click="filtering = !filtering" :aria-expanded="filtering"
      ><SlidersHorizontal />筛选</VButton
    ><VButton v-if="filtering" class="text" @click="reset"><RotateCcw />重置筛选</VButton>
  </div>
  <section class="catalogBar" :style="filtering ? {} : { display: 'block' }">
    <label class="placeQuery"
      ><Search /><VInput
        unstyled
        v-model="query"
        type="search"
        maxlength="100"
        aria-label="搜索地点"
        placeholder="城市、景点、点位或拼音"
    /></label>
    <template v-if="filtering"
      ><label
        >地区<VSelect v-model="province" :choices="regions" ariaLabel="地区" @change="city = '全部'"
      /></label>
      <label>城市<VSelect v-model="city" :choices="cities" ariaLabel="城市" /></label>
      <label>主题<VSelect v-model="theme" :choices="themes" ariaLabel="主题" /></label>
      <label
        >现场与资料<VSelect
          v-model="only"
          :choices="['不限', '有近况', '可定位', '有分享']"
          ariaLabel="现场与资料"
      /></label>
    </template>
  </section>
  <div v-if="!filtering && !query" class="chips cityTrail">
    <VButton
      v-for="c in ['全部', ...cities.filter((c) => c !== '全部').slice(0, 10)]"
      :key="c"
      :class="{ on: c === city }"
      @click="
        ($event) => {
          city = c
          focused = 0
        }
      "
      >{{ c }}</VButton
    >
  </div>
  <div class="row flow catalogResults">
    <b class="grow">{{ places.length }} 个地点</b>
    <VButton
      v-if="places.some(({ p }) => coords(p))"
      class="text"
      :aria-pressed="map"
      @click="map = !map"
      ><MapPin />{{ map ? '收起地图' : '地图' }}</VButton
    >
    <VSelect v-model="order" :choices="['综合', '近况优先', '分享最多']" ariaLabel="地点排序" />
  </div>
  <div v-if="map && places.length" class="catalogMap">
    <small>点击聚合点放大，选择编号查看地点。</small>
    <RouterLink v-if="places[focused]" class="line" :to="'/places/' + places[focused].p.id"
      ><Photo class="thumb" :name="places[focused].p.photo" />{{ places[focused].p.name }} ·
      查看详情</RouterLink
    ><MapRoute
      :selected="focused"
      :places="places.map((x) => x.p)"
      loaded
      cluster
      footprints
      @pick="select"
    />
  </div>
  <div v-if="places.length" class="grid locations">
    <RouterLink
      v-for="{ p, last, count } in places.slice(0, size)"
      :key="p.id"
      class="card"
      :class="{ focused: map && places[focused]?.p.id === p.id }"
      @mouseenter="map && (focused = places.findIndex((v) => v.p.id === p.id))"
      @focus="map && (focused = places.findIndex((v) => v.p.id === p.id))"
      :to="'/places/' + p.id"
    >
      <Photo
        class="portrait"
        :name="p.id === 'lake' ? 'mirror' : p.id === 'sea' ? 'harbour' : p.photo"
        :alt="p.name + '风景示意'"
      />
      <div class="row between">
        <h3>{{ p.name }}</h3>
        <MapPin v-if="coords(p)" aria-label="可定位" />
      </div>
      <small>{{ p.city }} · {{ p.theme }} {{ count ? ' · ' + count + ' 篇分享' : '' }}</small>
      <small class="truncate" v-if="last"
        ><Radio /> {{ ago(last.observedAt, s.now) }} ·
        {{ last.text || Object.values(last.fields).join('，') }}</small
      >
    </RouterLink>
  </div>
  <QuietState
    v-else
    :icon="Compass"
    title="没有符合这些条件的地点"
    detail="换个关键词，或放宽地区与主题限制。"
    ><VButton class="text" @click="reset"><SlidersHorizontal />查看全部地点</VButton></QuietState
  >
  <VButton class="outline morePlaces" v-if="size < places.length" @click="size += 12"
    >再看 {{ Math.min(12, places.length - size) }} 个地点</VButton
  >
  <small class="catalogHint">封面为风景示意 · 近况指最近 3 小时的游客反馈</small>
</template>
<style scoped>
.catalogBar {
  display: grid;
  grid-template-columns: 2fr repeat(4, minmax(0, 1fr));
  gap: 18px;
  align-items: end;
  padding-bottom: 24px;
  border-bottom: 1px solid var(--line);
}
.catalogBar label {
  font-size: 13px;
  color: var(--dim);
  display: grid;
  gap: 6px;
  min-width: 0;
}
.catalogBar .placeQuery {
  position: relative;
  display: block;
}
.placeQuery svg {
  position: absolute;
  left: 14px;
  top: 50%;
  transform: translateY(-50%);
}
.placeQuery input {
  padding-left: 43px;
  height: 48px;
  width: 100%;
  font-size: 16px;
}
.catalogResults {
  margin: 16px 0 22px;
}
.catalogResults .vistaSelect {
  width: 132px;
}
.locations {
  row-gap: 32px;
}
.locations svg {
  width: 16px;
  color: var(--dim);
}
.locations h3 {
  font-size: 18px;
}
.locations .portrait {
  aspect-ratio: 1.55;
}
.catalogMap {
  margin: 0 auto 28px;
  max-width: 820px;
}
.morePlaces,
.catalogHint {
  display: flex;
  margin: 32px auto;
  justify-content: center;
}
@media (max-width: 960px) {
  .catalogBar {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 12px;
  }
  .placeQuery {
    grid-column: 1/-1;
  }
}
@media (max-width: 650px) {
  .catalogBar {
    grid-template-columns: 1fr 1fr;
    gap: 10px;
    padding-bottom: 16px;
  }
  .catalogResults {
    gap: 10px;
    font-size: 14px;
  }
  .catalogResults .vistaSelect {
    width: 112px;
  }
  .locations h3 {
    font-size: 16px;
  }
  .locations .portrait {
    aspect-ratio: 1.2;
  }
  .locations .row {
    gap: 4px;
  }
  .locations {
    row-gap: 18px;
  }
}
.cityTrail {
  margin: 18px 0;
  overflow: auto;
}
.cityTrail button {
  flex: none;
}
.focused {
  outline: 2px solid #4e96bc;
  outline-offset: 4px;
}
</style>
