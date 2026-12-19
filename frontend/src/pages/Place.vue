<script setup lang="ts">
import { useRelated } from '../related'
import { ChevronRight } from 'lucide-vue-next'
import Discussion from '../components/Discussion.vue'
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import {
  UsersRound,
  NotebookTabs,
  CloudSun,
  Expand,
  Copy,
  NotebookPen,
  MapPin,
  Plus,
  Sparkles,
} from 'lucide-vue-next'
import { useStore } from '../store'
import FieldGuide from '../components/FieldGuide.vue'
import Bulletins from '../components/Bulletins.vue'
import MomentFeed from '../components/MomentFeed.vue'
import MapRoute from '../components/MapRoute.vue'
import Sheet from '../components/Sheet.vue'
import PhotoGallery from '../components/PhotoGallery.vue'
import QuietState from '../components/QuietState.vue'
import PostGrid from '../components/PostGrid.vue'
import { useJournal } from '../journal'
const journal = useJournal()
const s = useStore(),
  route = useRoute(),
  p = computed(() => s.place(String(route.params.id)))
const guide = ref<InstanceType<typeof FieldGuide>>(),
  viewer = ref(false),
  index = ref(0),
  sheet = ref('')
const { related, groups } = useRelated(() => String(route.params.id))
const gallery = computed(() =>
  [
    ...new Set([
      p.value.id === 'lake' ? 'north' : p.value.id === 'snow' ? 'white' : p.value.photo,
      p.value.photo,
      ...related.value.flatMap((n) => n.images),
    ]),
  ].slice(0, 8),
)
const spot = computed(() => s.feeds[p.value.id]?.spot || '')
const target = computed(() => p.value.spots.find((v) => v.id === spot.value))
const address = computed(() =>
  [p.value.city, p.value.name, target.value?.name].filter(Boolean).join(' · '),
)
const g = computed(() =>
  target.value?.lat != null && p.value.guide
    ? { ...p.value.guide, lat: target.value.lat, lng: target.value.lng }
    : p.value.guide,
)
const onMap = computed(() => ({ ...p.value, guide: g.value, name: target.value?.name || p.value.name }))
const mapped = computed(
  () => g.value?.lat != null && !g.value.sample && (!target.value || target.value.lat != null),
)
const nav = computed(() =>
  mapped.value
    ? 'https://www.openstreetmap.org/directions?to=' + g.value?.lat + ',' + g.value?.lng
    : 'https://www.openstreetmap.org/search?query=' +
      encodeURIComponent(address.value.replaceAll(' · ', ' ')),
)
async function copy() {
  try {
    await navigator.clipboard.writeText(address.value)
    s.say('地址已复制')
  } catch {
    s.say('长按地址可复制')
  }
}
</script>
<template>
  <Back to="/places" /><template v-if="p">
    <section class="scene">
      <div class="landscape">
        <PhotoGallery
          :images="gallery"
          v-model="index"
          :alt="p.name"
          :hint-key="'place' + p.id"
          @expand="viewer = true"
        />
        <PhotoGallery
          v-if="viewer"
          viewer
          :images="gallery"
          v-model="index"
          :alt="p.name"
          @close="viewer = false"
        />
      </div>
      <div class="placeHead">
        <div class="row between">
          <div>
            <small><MapPin /> {{ p.city }} · {{ p.theme }}</small>
            <h1>{{ p.name }}</h1>
          </div>
          <VButton
            v-if="g?.lat && !g.sample"
            class="text"
            title="向 Open-Meteo 查询该地点天气"
            @click="guide?.weather()"
            ><CloudSun />{{ guide?.loading ? '查询中' : '查当地天气' }}</VButton
          ><small v-else>暂无天气</small>
        </div>
        <VButton v-if="guide?.forecast" class="text" @click="guide.guide()"
          >{{ p.name }} · Open-Meteo · {{ guide.forecast }}</VButton
        >
        <div class="sceneActions">
          <VButton class="soft" @click="s.open('加入行程', p.id)"><Plus />加入行程</VButton
          ><VButton @click="sheet = '附近与相似地点'"><Sparkles />看备选</VButton
          ><VButton title="仅自己可见" @click="journal.begin({ place: p.name })"
            ><NotebookPen />记一笔</VButton
          ><VButton @click="guide?.guide()"><NotebookTabs />出行参考</VButton>
        </div>
        <FieldGuide ref="guide" :p="p" /><small>摄影示意 · 含相关公开分享</small>
      </div>
      <div class="where">
        <div class="miniAtlas" :class="{ missing: !mapped }">
          <MapRoute v-if="mapped" :places="[onMap]" fill />
          <div v-else class="unavailable"><MapPin />{{ target?.name || p.name }}暂无可靠坐标</div>
          <VButton v-if="mapped" class="icon enlarge" aria-label="放大地图" @click="sheet = '查看位置'"
            ><Expand
          /></VButton>
        </div>
        <div v-if="p.spots.some((v) => v.lat)" class="chips">
          <VButton
            v-for="v in p.spots.filter((a) => a.lat)"
            :key="v.id"
            :aria-pressed="spot === v.id"
            :class="{ on: spot === v.id }"
            @click="s.feeds[p.id].spot = v.id"
            >{{ v.name }}</VButton
          >
        </div>
        <div class="row between">
          <span>{{ address }}</span><VButton class="icon" aria-label="复制地址" @click="copy"
            ><Copy /></VButton
          ><a class="text" :href="nav" target="_blank" rel="noreferrer">{{
            mapped ? '导航' : '地图搜索'
          }}</a>
        </div>
      </div>
    </section>
    <Sheet v-if="sheet" :title="sheet" @close="sheet = ''">
      <template v-if="sheet === '查看位置'"
        ><div class="miniAtlas large">
          <MapRoute v-if="mapped" fill loaded :places="[onMap]" />
          <p v-else>点位缺少坐标，请在外部地图核对名称</p>
        </div>
        <a :href="nav" target="_blank" rel="noreferrer">{{ address }} · 打开地图</a></template
      >
      <template v-else
        ><RouterLink
          v-for="a in s.db.places
            .filter((v) => v.id !== p.id && (v.city === p.city || v.theme === p.theme))
            .slice(0, 6)"
          :key="a.id"
          :to="'/places/' + a.id"
          class="line"
          ><Photo :name="a.photo" class="thumb" />{{ a.name }} · {{ a.city }}</RouterLink
        ><RouterLink class="primary" :to="'/assistant?place=' + p.id">查看替代行程</RouterLink></template
      ></Sheet
    >
    <div class="placeStreams">
      <div><Bulletins :place="p.id" /><MomentFeed :id="p.id" /></div>
      <section id="comments">
        <h2>游客评论</h2>
        <RouterLink
          v-if="s.db.discussions?.[p.id]?.length"
          class="text"
          :to="
            route.query.tab === 'comments'
              ? route.path
              : { path: route.path, query: { tab: 'comments' }, hash: '#comments' }
          "
          >{{
            route.query.tab === 'comments'
              ? '收起评论'
              : '查看全部 ' + (s.db.discussions?.[p.id]?.length || 0) + ' 条评论'
          }}</RouterLink
        >
        <Discussion
          type="place"
          :key="p.id + String(route.query.compose)"
          :compact="route.query.tab !== 'comments'"
          :target="p.id"
        />
      </section>
    </div>
    <section class="section relatedPreview" v-for="group in groups" :key="group.kind">
      <div class="row between">
        <h2>相关{{ group.kind }}</h2>
        <RouterLink
          class="text"
          :aria-label="'查看全部' + group.kind"
          :to="{ path: '/places/' + p.id + '/related', query: { kind: group.kind } }"
          >全部 {{ group.items.length }} 篇<ChevronRight
        /></RouterLink>
      </div>
      <PostGrid :posts="group.items.slice(0, 2)" />
    </section>
    <h2 v-if="s.db.mates.some((m) => m.place === p.id && !m.closed && !m.paused)" class="section">
      一起出发
    </h2>
    <RouterLink
      v-for="m in s.db.mates.filter(
        (m) => m.place === p.id && !m.closed && !m.paused && !s.me.blocked?.includes(m.owner),
      )"
      :key="m.id"
      class="line"
      :to="'/mates/' + m.id"
      ><UsersRound aria-hidden="true" />{{ m.name }} <small>{{ m.start }}</small></RouterLink
    >
    <VButton class="text" @click="s.open('找搭子', p.id)">发起招募</VButton></template
  ><QuietState v-else title="未找到景点" />
</template>
<style scoped>
.scene,
.placeStreams {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
  gap: 18px 34px;
}
.scene > *,
.placeStreams > * {
  min-width: 0;
}
.landscape .gallery:not(.zoomView),
.miniAtlas {
  width: 100%;
  height: clamp(330px, 44vh, 540px);
  position: relative;
  overflow: hidden;
  border-radius: 22px;
}
.landscape .gallery:not(.zoomView) :deep(.canvas) {
  height: 100%;
}
.placeHead {
  grid-column: 1/-1;
  grid-row: 2;
}
.where {
  grid-column: 2;
  grid-row: 1;
  font-size: 14px;
}
.placeHead h1 {
  margin: 4px 0 14px;
}
.sceneActions {
  display: flex;
  gap: 12px;
}
.sceneActions button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  font-weight: 600;
  min-height: 48px;
  padding: 0 12px;
}
.placeStreams {
  margin: 26px 0 40px;
  padding-top: 24px;
  border-top: 1px solid var(--line);
}
.enlarge {
  position: absolute;
  background: white;
  right: 10px;
  top: 10px;
  z-index: 3;
}
.unavailable {
  height: 100%;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 12px;
  background: #e7f0f5;
  color: #425e71;
}
.miniAtlas.large {
  height: 65dvh;
}
@media (max-width: 850px) {
  .scene,
  .placeStreams {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .landscape .gallery:not(.zoomView) {
    height: 39dvh;
  }
  .miniAtlas:not(.large) {
    height: 202px;
  }
  .sceneActions {
    gap: 4px;
  }
  .sceneActions button {
    flex: 1;
    flex-direction: column;
    font-size: 13px;
    min-height: 58px;
    padding: 0 3px;
  }
  .where .row span {
    flex: 1;
  }
  .placeStreams {
    gap: 32px;
  }
}

.miniAtlas.missing {
  height: 86px;
}
.miniAtlas.missing .unavailable {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 12px;
}
.scene:has(.missing) .placeHead {
  grid-column: 2;
  grid-row: 1;
  align-self: start;
}
.scene:has(.missing) .where {
  align-self: end;
}
.scene:has(.missing) .sceneActions {
  gap: 5px;
}
.scene:has(.missing) .sceneActions button {
  font-size: 14px;
}
@media (min-width: 851px) {
  .scene:has(.missing) .placeHead {
    padding-bottom: 155px;
  }
  .scene:has(.missing) .sceneActions {
    flex-wrap: wrap;
  }
}
@media (max-width: 850px) {
  .scene:has(.missing) .placeHead,
  .scene:has(.missing) .where {
    align-self: stretch;
  }
  .scene:has(.missing) .sceneActions button {
    font-size: 13px;
  }
  .sceneActions button {
    white-space: nowrap;
  }
}
@media (max-width: 339px) {
  .sceneActions {
    display: grid;
    grid-template-columns: 1fr 1fr;
  }
  .sceneActions button {
    flex-direction: row;
    min-height: 44px;
  }
}

.miniAtlas:not(.large) :deep(.fill .bar) {
  bottom: 12px !important;
}
.miniAtlas:not(.large) :deep(.fill .mapNote) {
  top: 14px;
  bottom: auto;
  left: 14px;
  max-width: calc(100% - 80px);
}
.miniAtlas:not(.large) :deep(.fill .bar:not(:has(button.text))) {
  display: none;
}
.miniAtlas:not(.large) :deep(.fill .bar > .row),
.miniAtlas:not(.large) :deep(.fill .bar > a) {
  display: none;
}
.miniAtlas:not(.large) :deep(.fill > .text) {
  bottom: 10px;
}
.miniAtlas:not(.large) :deep(.fill:has(> .text) .mapNote) {
  display: none;
}

.relatedPreview > .row {
  margin-bottom: 12px;
}
.relatedPreview h2 {
  margin: 0;
}
.relatedPreview .text svg {
  width: 15px;
  height: 15px;
}
@media (min-width: 861px) {
  .relatedPreview :deep(.postGrid) {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 24px;
  }
  .relatedPreview :deep(.post .cover) {
    aspect-ratio: 2.25;
  }
  .relatedPreview :deep(.post .cover img) {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
}
</style>
