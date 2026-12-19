<script setup lang="ts">
import { computed, ref } from 'vue'
import { Map, Plus, LocateFixed, Check, Search } from 'lucide-vue-next'
import MapRoute from './MapRoute.vue'
import { fields, matching, relevance } from '../lookup'
import { useStore } from '../store'
import { useLibrary } from '../library'
import type { Place, Trip } from '../model'
const props = defineProps<{ trip?: Trip; value?: string; add?: boolean }>()
const emit = defineEmits<{ pick: [p: Place] }>()
const s = useStore(),
  library = useLibrary()
const q = ref(''),
  mode = ref('推荐'),
  map = ref(false),
  focus = ref(''),
  limit = ref(12)
const position = ref<GeolocationCoordinates>(),
  hint = ref('')
function locate() {
  if (!navigator.geolocation) {
    hint.value = '设备不支持定位，请搜索地点'
    return
  }
  hint.value = '正在定位…'
  navigator.geolocation.getCurrentPosition(
    (v) => {
      position.value = v.coords
      mode.value = '附近'
      hint.value = '按直线距离排序，仅在本次选择中使用'
    },
    () => (hint.value = '未获得位置，可重试或直接搜索'),
    { timeout: 8000 },
  )
}
function km(p: Place) {
  const a = position.value,
    b = p.guide
  if (!a || b?.sample || b?.lat == null || b.lng == null) return Infinity
  const r = Math.PI / 180
  return (
    12742 *
    Math.asin(
      Math.sqrt(
        Math.sin(((b.lat - a.latitude) * r) / 2) ** 2 +
          Math.cos(a.latitude * r) *
            Math.cos(b.lat * r) *
            Math.sin(((b.lng - a.longitude) * r) / 2) ** 2,
      ),
    )
  )
}
const filter = ref('')
const rows = computed(() => {
  const recent = library.history.filter((v) => v.kind === 'place').map((v) => v.term)
  const fav = library.folders.flatMap((f) => f.posts)
  const saved = s.db.posts
    .filter((n) => s.me.favorites.includes(n.id) || fav.includes(n.id))
    .flatMap((n) => [n.place, ...n.route])
  const cities = props.trip?.items.map((i) => s.place(i.place || '')?.city)
  const rank = (p: Place) =>
    mode.value === '最近'
      ? recent.indexOf(p.id)
      : mode.value === '附近'
        ? km(p)
        : cities?.includes(p.city)
          ? 0
          : saved.includes(p.id)
            ? 1
            : 2
  const src = s.db.places
    .filter((p) => !filter.value || p.theme === filter.value)
    .filter((p) =>
      mode.value === '最近'
        ? recent.includes(p.id)
        : mode.value === '收藏'
          ? saved.includes(p.id)
          : mode.value === '附近'
            ? isFinite(km(p))
            : true,
    )
  return matching(
    src.sort((a, b) => rank(a) - rank(b)),
    (p) => relevance(q.value, fields(p)),
  )
})
const preview = computed(() => rows.value.find((p) => p.id === focus.value))
const visits = (p: Place) =>
  props.trip?.items
    .filter((i) => i.place === p.id)
    .map((i) => i.date.slice(5))
    .join('、')
</script>
<template>
  <section class="picker stack">
    <label class="row"
      ><Search /><VInput
        unstyled
        v-model="q"
        aria-label="搜索地点"
        type="search"
        placeholder="城市、景点、点位或拼音"
        @input="
          ($event) => {
            mode = '推荐'
            focus = ''
            filter = ''
          }
        "
    /></label>
    <div class="row flow">
      <VButton
        type="button"
        v-for="v in ['推荐', '收藏', '最近']"
        :key="v"
        :class="mode === v ? 'soft' : 'text'"
        @click="
          ($event) => {
            mode = v
            filter = ''
          }
        "
        >{{ v }}</VButton
      >
      <VButton type="button" class="icon" aria-label="用我的位置" title="用我的位置" @click="locate"
        ><LocateFixed
      /></VButton>
      <VButton type="button" class="icon" aria-label="地图选点" :aria-pressed="map" @click="map = !map"
        ><Map
      /></VButton>
    </div>
    <div class="chips themes" v-if="!q && mode === '推荐'">
      <VButton
        type="button"
        v-for="v in [...new Set(s.db.places.map((p) => p.theme))]"
        :key="v"
        :class="{ on: filter === v }"
        @click="filter = filter === v ? '' : v"
        >{{ v }}</VButton
      >
    </div>
    <small v-if="hint">{{ hint }}</small>
    <MapRoute
      v-if="map"
      cluster
      :places="rows"
      :selected="rows.indexOf(preview!)"
      @pick="focus = rows[$event].id"
    />
    <div v-if="preview" class="stack preview">
      <Photo :name="preview.photo" class="peek" /><b>{{ preview.name }} · {{ preview.city }}</b
      ><small>{{ preview.guide?.transit || preview.title }}</small
      ><VButton type="button" class="primary" @click="emit('pick', preview)">{{
        add ? '加入安排' : '选这里'
      }}</VButton>
    </div>
    <div v-for="p in rows.slice(0, limit)" :key="p.id" class="row">
      <VButton
        class="row grow placeChoice"
        type="button"
        @click="add || map ? (focus = p.id) : emit('pick', p)"
        ><Photo :name="p.photo" class="thumb" /><span
          >{{ p.name
          }}<small
            >{{ p.city }} · {{ p.theme }} {{ isFinite(km(p)) ? km(p).toFixed(1) + ' km' : '' }}</small
          ><small v-if="visits(p)">已安排 {{ visits(p) }} · 可再去</small></span
        ></VButton
      >
      <VButton type="button" class="icon" :aria-label="'选择' + p.name" @click="emit('pick', p)"
        ><Check v-if="p.id === value" /><Plus v-else
      /></VButton>
    </div>
    <VButton v-if="limit < rows.length" type="button" class="text" @click="limit += 12"
      >更多地点</VButton
    >
    <small v-if="!rows.length">这里还没有匹配地点，换个地名或查看推荐</small>
  </section>
</template>
<style scoped>
.picker {
  gap: 9px;
  min-width: 0;
}
.placeChoice {
  text-align: left;
  justify-content: flex-start;
  font-size: 16px;
  font-weight: 600;
  padding: 5px 0;
}
.placeChoice small {
  display: block;
  font-weight: 400;
  margin-top: 4px;
}
.peek {
  height: 120px;
  width: 100%;
  object-fit: cover;
  border-radius: 14px;
}
.preview {
  padding: 12px;
  background: #eff6fa;
  border-radius: 18px;
}
.picker label {
  display: flex;
}
.picker label input {
  min-width: 0;
}
.themes {
  display: flex;
  overflow: auto;
  white-space: nowrap;
}
.themes button {
  flex: none;
  min-height: 44px;
}
</style>
