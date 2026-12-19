<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ArrowUpRight, Compass } from 'lucide-vue-next'
import { useStore } from '../store'
import { useJournal, photos } from '../journal'
import { request } from '../api'
import { date } from '../clock'
import type { Mark } from '../geography'
import MapRoute from '../components/MapRoute.vue'
import QuietState from '../components/QuietState.vue'
const s = useStore(),
  j = useJournal(),
  marks = ref<Mark[]>([]),
  year = ref(s.today.slice(0, 4)),
  error = ref('')
onMounted(async () => {
  if (s.online)
    try {
      marks.value = await request('/me/destinations')
    } catch (e) {
      error.value = (e as Error).message
    }
})
const visits = computed(() =>
  [
    ...marks.value.flatMap((m) => (m.visited ? [{ place: m.place, day: date(m.visited) }] : [])),
    ...s.trips.flatMap((t) =>
      t.items.flatMap((i) =>
        i.place && t.checkins?.[i.id] && i.status !== '已取消'
          ? [{ place: i.place, day: date(t.checkins[i.id]) }]
          : [],
      ),
    ),
  ].sort((a, b) => a.day.localeCompare(b.day)),
)
const years = computed(() =>
  [
    ...new Set(
      [s.today, ...visits.value.map((v) => v.day), ...j.entries.map((e) => e.day)].map((day) =>
        day.slice(0, 4),
      ),
    ),
  ]
    .sort()
    .reverse(),
)
const pages = computed(() => j.entries.filter((e) => e.day.startsWith(year.value)))
const visited = computed(() =>
  [...new Set(visits.value.filter((v) => v.day.startsWith(year.value)).map((v) => v.place))]
    .map((p) => s.place(p))
    .filter(Boolean),
)
const wishlist = computed(() => marks.value.filter((m) => m.wanted || m.tracked || m.following))
</script>
<template>
  <Back to="/me" />
  <section class="annual">
    <div class="row between">
      <h1>旅行足迹</h1>
      <div style="width: 118px"><VSelect ariaLabel="报告年份" v-model="year" :choices="years" /></div>
    </div>
    <p v-if="error" class="warning">{{ error }}</p>
    <div class="yearCover">
      <Photo :name="visited[0]?.photo || 'white'" alt="" />
      <div>
        <span>{{ year }}　/　年度旅行报告</span>
        <h2>
          {{ visited.length ? '这一年，走过 ' + visited.length + ' 个地方' : '把今年的风景留在这里' }}
        </h2>
        <p>{{ pages.length }} 篇手帐　·　{{ pages.flatMap(photos).length }} 张手帐照片</p>
      </div>
    </div>
    <small>仅自己可见。足迹来自「去过」和行程打卡，按记录时间去重，不读取设备位置。</small>
    <MapRoute
      v-if="visited.length"
      :places="visited"
      footprints
      @pick="$router.push('/places/' + visited[$event].id)"
    />
    <QuietState v-else :icon="Compass" title="还没有这一年的足迹"
      ><RouterLink class="text" to="/places">去标记到过的地方</RouterLink
      ><RouterLink class="soft" to="/trips">从行程打卡</RouterLink></QuietState
    >
    <div v-if="visited.length" class="yearPlaces">
      <RouterLink v-for="p in visited" :key="p.id" :to="'/places/' + p.id"
        ><Photo :name="p.photo" class="portrait" />
        <h3>{{ p.name }}</h3>
        <small>{{ p.city }} · {{ p.theme }}</small></RouterLink
      >
    </div>
    <div v-if="wishlist.length">
      <h2>想去与订阅</h2>
      <RouterLink v-for="m in wishlist" :key="m.place" :to="'/places/' + m.place" class="line"
        ><span class="grow">{{ s.place(m.place)?.name }}</span
        ><small>{{
          [m.wanted ? '想去' : '', m.tracked ? '已关注' : '', m.following ? '订阅近况' : '']
            .filter(Boolean)
            .join(' · ')
        }}</small
        ><ArrowUpRight
      /></RouterLink>
    </div>
  </section>
</template>
<style scoped>
.annual {
  max-width: 800px;
  margin: auto;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 22px;
}
.yearCover {
  position: relative;
  isolation: isolate;
  padding: clamp(20px, 5vw, 54px);
  min-height: clamp(248px, 28vw, 350px);
  display: grid;
  align-items: end;
  color: white;
  background: #27384a;
  border-radius: 18px;
  overflow: hidden;
}
.yearCover :deep(img),
.yearCover:before {
  position: absolute;
  inset: 0;
  object-fit: cover;
  width: 100%;
  height: 100%;
  z-index: -2;
}
.yearCover:before {
  content: '';
  background: linear-gradient(0deg, #102132dd, transparent);
  z-index: -1;
}
.yearCover h2 {
  color: white;
  font-size: clamp(23px, 3.6vw, 42px);
  margin: 10px 0;
}
.yearCover span {
  letter-spacing: 0.13em;
  font-size: 13px;
}
.yearPlaces {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(145px, 100%), 1fr));
  gap: 12px;
}
.yearPlaces a {
  display: block;
  min-width: 0;
}
.yearPlaces .portrait {
  width: 100%;
  height: 150px;
  margin-bottom: 8px;
  object-fit: cover;
}
</style>
