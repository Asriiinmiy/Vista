<script setup lang="ts">
import Discussion from './Discussion.vue'
import { ask } from '../confirm'
import { computed, ref, toRefs, watch } from 'vue'
import { useRoute } from 'vue-router'
import PhotoGallery from './PhotoGallery.vue'
import QuietState from './QuietState.vue'
import { Radio, Camera, ThumbsUp, Flag, ChevronDown } from 'lucide-vue-next'
import { fmt, ago, minute } from '../clock'
import { summary } from '../community'
import type { Observation } from '../model'
import { useStore } from '../store'
const props = defineProps<{ id: string }>(),
  s = useStore(),
  route = useRoute()
s.feeds[props.id] ??= { hours: 3, spot: '', expanded: false, highlight: '' }
const { hours, spot, expanded } = toRefs(s.feeds[props.id])
const full = ref(!!(route.query.highlight || route.query.posted || route.query.all))
function focusSpot(e: MouseEvent, id: string) {
  spot.value = id
  ;(e.currentTarget as HTMLElement).scrollIntoView({ inline: 'nearest', block: 'nearest' })
}
const list = computed(() => s.feed(props.id, hours.value, spot.value))
function brief(id: string) {
  const o = list.value.find((o) => o.spot === id)!
  const pair = Object.entries(o.fields)[0]
  return pair ? pair.join(' · ') : o.text || '查看反馈'
}
const thread = ref(String((route.query.comment && route.query.highlight) || ''))
const preview = ref<{ images: string[]; index: number }>()
const rows = computed(() => summary(list.value))
const disagreement = computed(() => rows.value.find((r) => r.values.length > 1))
watch(
  () => route.query.posted || route.query.highlight,
  (v) => {
    if (v && v !== s.feeds[props.id].highlight) {
      s.feeds[props.id].highlight = String(v)
      hours.value = s.feed(props.id).some((o) => o.id === v) ? 3 : 24
      spot.value = ''
    }
  },
  { immediate: true },
)
async function action(o: Observation, k: 'helpful' | 'changed' | 'reports') {
  if (k === 'changed') {
    s.open('发近况', o.place, o.spot)
    s.responding = o.id
    return
  }
  if (!(await s.write('/publications/' + o.id + '/' + k + '?active=true', undefined, 'PUT'))) return
  if (!o[k].includes(s.me.id)) o[k].push(s.me.id)
  s.say(k === 'reports' ? (s.online ? '已收到举报' : '已记录举报，仅供本地演示') : '感谢你的反馈')
}
async function withdraw(o: Observation) {
  if (
    (await ask('撤回这条近况？', '撤回')) &&
    (await s.write('/publications/' + o.id, undefined, 'DELETE'))
  )
    s.db.observations = s.db.observations.filter((a) => a.id !== o.id)
}
</script>
<template>
  <section class="moment">
    <div class="row between">
      <h2 class="row"><Radio />景区此刻</h2>
      <VButton aria-label="我在现场" class="primary" @click="s.open('发近况', id, spot)">
        <Camera />发近况
      </VButton>
    </div>
    <p v-if="list.length" class="meta stats">
      公开 · 近 {{ hours }} 小时 · {{ new Set(list.map((o) => o.user)).size }} 位游客
      {{ list.length ? '· 最近观察于 ' + ago(list[0].observedAt, s.now) : '' }}
    </p>
    <div class="chips spotRail">
      <VButton
        v-for="pt in [{ id: '', name: '全部' }, ...s.place(id).spots]"
        :key="pt.id"
        :aria-pressed="spot === pt.id"
        :class="{ on: spot === pt.id }"
        @click="focusSpot($event, pt.id)"
        >{{ pt.name }}</VButton
      >
    </div>
    <VButton class="text" :aria-expanded="full" @click="full = !full">{{
      full ? '收起近况' : '查看全部近况'
    }}</VButton>
    <div v-if="full" class="row between flow filters" :class="{ noReports: !list.length }">
      <div class="chips">
        <VButton
          v-for="t in [1, 3, 6, 24]"
          :key="t"
          :aria-label="t + ' 小时'"
          :class="{ on: t === hours }"
          :aria-pressed="t === hours"
          @click="hours = t"
        >
          {{ t }}<span class="long">小时</span><span class="short">h</span>
        </VButton>
      </div>
    </div>
    <div
      v-if="full && list.length && !spot && new Set(list.map((o) => o.spot)).size > 1"
      class="highlights"
    >
      <VButton
        v-for="pt in s.place(id).spots.filter((a) => list.some((o) => o.spot === a.id))"
        :key="pt.id"
        @click="spot = pt.id"
      >
        <b>{{ pt.name }}</b><span class="truncate">{{ brief(pt.id) }}</span>
      </VButton>
    </div>
    <details
      v-if="full && list.length"
      class="summary"
      :open="expanded"
      @toggle="expanded = ($event.target as HTMLDetailsElement).open"
    >
      <summary>
        <span
          >{{ disagreement ? s.spot(id, disagreement.spot) + '有不同反馈' : '各点位观察' }} ·
          {{ expanded ? '收起对比' : '查看对比' }}</span
        ><ChevronDown aria-hidden="true" />
      </summary>
      <p v-for="r in rows" :key="r.spot + r.dimension">
        {{ s.spot(id, r.spot) }} · {{ r.dimension }} {{ r.values.length > 1 ? '反馈有分歧' : '' }}
        {{ r.values.join(' / ') }} ·
        {{ r.entries.length === 1 ? '仅 1 位游客反馈' : r.entries.length + ' 位游客反馈' }}
        <a v-for="e in r.entries" :key="e.id" :href="'#o' + e.id">{{ fmt(e.observedAt) }} 原文</a>
      </p>
      <p v-if="!rows.length">这些观察里只有文字或照片，可以直接看下方原文。</p>
    </details>
    <QuietState
      v-else
      title="风景还在路上～"
      :detail="(spot ? s.spot(id, spot) + ' · ' : '') + '近 ' + hours + ' 小时还没有新的现场分享'"
    >
      <VButton
        v-if="hours !== 24"
        class="text"
        @click="
          ($event) => {
            full = true
            hours = 24
          }
        "
        >查看近 24 小时</VButton
      >
      <VButton v-if="spot" class="text" @click="spot = ''">查看全部点位</VButton>
      <VButton v-if="hours === 24 && !spot" class="text" @click="s.open('发近况', id)">
        <Camera />分享我看到的风景
      </VButton>
    </QuietState>
    <PhotoGallery
      v-if="preview"
      v-model="preview.index"
      :images="preview.images"
      alt="现场照片"
      observation
      viewer
      @close="preview = undefined"
    />
    <article
      v-for="o in full ? list : list.slice(0, 2)"
      :id="'o' + o.id"
      :key="o.id"
      class="observation"
      :class="{ highlight: o.id === (route.query.posted || route.query.highlight) }"
    >
      <div class="row flow">
        <b
          ><time>{{ o.backfill ? '补记 · ' : '' }}{{ fmt(o.observedAt) }}</time
          >　 {{ s.spot(id, o.spot) }}</b
        ><small>{{ ago(o.observedAt, s.now) }}</small>
      </div>
      <small
        >游客观察 · {{ s.user(o.user).name }}
        {{ o.createdAt - o.observedAt > 10 * minute ? ' · ' + fmt(o.createdAt) + ' 补发' : '' }}</small
      >
      <div class="row between">
        <div>
          <p>{{ o.text }}</p>
          <small v-for="(v, k) in o.fields" :key="k">{{ k }} · {{ v }}　</small>
        </div>
        <VButton v-if="o.images.length === 1" @click="preview = { images: o.images, index: 0 }">
          <Photo
            :name="o.images[0]"
            class="thumb"
            :alt="o.images[0].includes(':') ? '查看近况图片' : '查看景点示意图'"
          />
        </VButton>
      </div>
      <div v-if="o.images.length > 1" class="row">
        <VButton
          v-for="(im, i) in o.images"
          :key="im"
          :aria-label="'放大第 ' + (i + 1) + (im.includes(':') ? ' 张现场照片' : ' 张景点示意图')"
          @click="preview = { images: o.images, index: i }"
        >
          <Photo class="thumb" :name="im" alt="查看图片" />
        </VButton>
      </div>
      <div class="row actions flow">
        <VButton v-if="o.user === s.me.id" @click="withdraw(o)">撤回</VButton
        ><template v-else
          ><VButton :disabled="o.helpful.includes(s.me.id)" @click="action(o, 'helpful')">
            <ThumbsUp />有帮助 {{ o.helpful.length || '' }}</VButton
          ><VButton @click="action(o, 'changed')">情况已变 {{ o.changed.length || '' }}</VButton
          ><VButton :disabled="o.reports.includes(s.me.id)" @click="action(o, 'reports')">
            <Flag />{{ o.reports.includes(s.me.id) ? '已举报' : '举报' }}
          </VButton></template
        >
        <VButton :aria-expanded="thread === o.id" @click="thread = thread === o.id ? '' : o.id"
          >评论 {{ o.comments?.length || '' }}</VButton
        >
      </div>
      <Discussion v-if="thread === o.id" type="moment" :target="o.id" :author="o.user" />
    </article>
  </section>
</template>
<style scoped>
.stats {
  margin: 14px 0;
}
.filters .vistaSelect {
  width: auto;
  font-size: 16px;
}
.chips button {
  padding: 0 12px;
}
.summary {
  margin: 16px 0 4px;
  background: var(--mist);
  color: var(--action);
  border-radius: 9px;
  padding: 0 14px;
  font-size: 14px;
}
summary {
  min-height: 44px;
  line-height: 44px;
  cursor: pointer;
}
.summary a {
  text-decoration: underline;
}
.observation {
  position: relative;
  padding: 16px 0 6px 24px;
}
.observation:before {
  content: '';
  position: absolute;
  top: 25px;
  left: 2px;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--action);
}
.observation:not(:last-child):after {
  content: '';
  position: absolute;
  top: 34px;
  bottom: -25px;
  left: 6px;
  width: 1px;
  background: var(--line);
}
.observation > .row:nth-child(3) {
  margin: 8px 0;
}
.actions {
  font-size: 13px;
  color: var(--dim);
  gap: 20px;
}
.actions svg {
  width: 15px;
}
.thumb {
  width: 94px;
  height: 68px;
}
.short {
  display: none;
}
@media (max-width: 600px) {
  .stats {
    margin: 7px 0;
  }
  .chips {
    gap: 0;
  }
  .filters .chips button {
    padding: 0;
    min-width: 44px;
    gap: 1px;
  }
  .long {
    display: none;
  }
  .short {
    display: inline;
  }
  .filters .vistaSelect {
    padding-inline: 6px;
    max-width: 124px;
  }
  .summary {
    padding: 0 9px;
    margin: 9px 0 0;
    font-size: 13px;
  }
  summary {
    line-height: 44px;
  }
  .observation {
    padding: 10px 0 0 18px;
  }
  .observation:before {
    top: 17px;
  }
  .observation:not(:last-child):after {
    top: 26px;
    bottom: -17px;
  }
  .thumb {
    width: 64px;
    height: 56px;
  }
  .observation p {
    text-wrap: balance;
  }
  .observation > .row:nth-child(3) {
    margin: 3px 0;
  }
  .actions {
    gap: 14px;
  }
}
.observation time {
  font-size: 22px;
  letter-spacing: 0.02em;
  font-weight: 500;
}
.highlight {
  background: var(--mist);
}
.summary p {
  border-top: 1px solid var(--line);
}
.summary a {
  margin-inline: 6px;
}
@media (max-width: 600px) {
  .observation time {
    font-size: 19px;
  }
  .filters {
    gap: 2px;
  }
  .moment h2 {
    font-size: 18px;
  }
  .moment .primary {
    padding-inline: 10px;
  }
  .summary summary {
    line-height: 1.7;
    padding-block: 11px;
  }
}
.highlights {
  display: flex;
  gap: 16px;
  margin: 11px 0 0;
}
.highlights button {
  display: grid;
  gap: 0;
  flex: 1;
  border-left: 2px solid #b4cfe3;
  padding: 0 10px;
  text-align: left;
  justify-content: stretch;
  font-size: 14px;
}
.highlights span {
  color: var(--dim);
}
.summary {
  margin-top: 10px;
}
@media (max-width: 600px) {
  .highlights {
    gap: 7px;
  }
  .highlights button {
    font-size: 13px;
  }
  .summary {
    margin-top: 8px;
  }
}
.noReports {
  margin-top: 18px;
}

.spotRail {
  gap: 6px;
  max-width: 100%;
  padding-block: 4px;
}
.spotRail button {
  flex: none;
  width: auto;
  min-width: 44px;
  min-height: 44px;
  white-space: nowrap;
  padding-inline: 12px;
  border-radius: 14px;
}
</style>
