<script setup lang="ts">
import { ref, computed } from 'vue'
import QuietState from '../components/QuietState.vue'
import { useStore } from '../store'
import { Plus, Sparkles, BookOpen, TrainFront, Map as TravelMap } from 'lucide-vue-next'
import { useRouter } from 'vue-router'
import { matching, relevance } from '../lookup'
import { item } from '../travel'
import { fmt, plus, uid, instant } from '../clock'
const s = useStore()
const router = useRouter(),
  making = ref(false)
async function sample() {
  if (making.value) return
  making.value = true
  const id = uid(),
    date = plus(s.today, 1)
  const items = ['hz-bridge', 'hz-moon', 'hz-temple'].map((place, i) =>
    item(date, i === 1 ? '门票预约' : '景点', s.place(place).name, {
      place,
      start: instant(date, ['13:00', '14:00', '15:15'][i]),
      end: instant(date, ['13:45', '14:35', '16:15'][i]),
      note: i === 1 ? '示例固定时刻，仅供试排，无实际预订。' : '',
    }),
  )
  if (
    await s.commitTrip({
      id,
      name: '杭州 · 沿白堤走到岳湖',
      photo: 'mirror',
      owner: s.me.id,
      version: 1,
      days: [{ id: uid(), date }],
      items,
    })
  )
    await router.push('/trips/' + id + '?map=1')
  making.value = false
}
const filter = ref('全部'),
  archived = computed(() => filter.value === '已归档')
const term = ref('')
const list = computed(() =>
  matching(
    s.trips.filter(
      (t) =>
        !!t.archived === archived.value &&
        (filter.value === '我参与的'
          ? t.owner !== s.me.id
          : filter.value === '已结束'
            ? t.days.at(-1)!.date < s.today
            : filter.value === '计划中'
              ? t.days.at(-1)!.date >= s.today
              : true),
    ),
    (t) =>
      relevance(term.value, [
        t.name,
        ...t.days.map((d) => d.date),
        ...t.items.flatMap((i) => [
          i.name,
          i.code || '',
          i.from || '',
          i.to || '',
          s.place(i.place || '')?.city || '',
        ]),
      ]),
  ),
)
</script>
<template>
  <div class="row between pageTitle">
    <h1>我的旅行</h1>
    <VButton class="primary" @click="s.open('新建行程')"><Plus />新建行程</VButton>
  </div>
  <RouterLink
    v-if="s.nextRide"
    class="departureStrip"
    :to="'/trips/' + s.nextRide.t.id + '?item=' + s.nextRide.i.id"
  >
    <span
      ><TrainFront /> 下一程　{{ fmt(s.nextRide.i.start!, 'M/d', s.nextRide.i.zone) }} ·
      {{ s.nextRide.i.code }}</span
    >
    <b
      >{{ fmt(s.nextRide.time || s.nextRide.i.start!, 'HH:mm', s.nextRide.i.zone) }}
      {{ s.nextRide.time ? '出门' : '出发' }}</b
    ><span
      >{{ fmt(s.nextRide.i.start!, 'HH:mm', s.nextRide.i.zone) }}　{{ s.nextRide.i.from }} →
      {{ s.nextRide.i.to }}</span
    ></RouterLink
  >
  <div class="row between section">
    <h2>我的计划</h2>
    <div style="width: 135px">
      <VSelect
        v-model="filter"
        ariaLabel="行程筛选"
        :choices="['全部', '计划中', '已结束', '我参与的', '已归档']"
      />
    </div>
  </div>
  <div class="tripShelf" :class="{ paired: list.length > 1 }">
    <section class="tripAlbums">
      <VInput
        v-if="s.trips.length"
        unstyled
        v-model="term"
        type="search"
        aria-label="查找我的旅行"
        placeholder="行程名称、地点、日期或车次"
        maxlength="100"
      />
      <VButton v-if="term && !list.length" class="text" @click="term = ''">未找到行程，清空搜索</VButton>
      <QuietState
        v-if="!list.length && !term"
        :icon="TravelMap"
        :title="archived ? '还没有归档旅行' : '第一站，想去哪里？'"
        detail="建一趟旅行，或让旅行助手帮你规划。"
      />
      <article v-for="t in list" :key="t.id">
        <RouterLink :to="'/trips/' + t.id"
          ><Photo
            :name="t.photo || s.place(t.items.find((i) => i.place)?.place || '')?.photo || 'woods'"
            class="portrait"
          />
          <div>
            <small>{{
              t.owner !== s.me.id ? '同行邀请' : t.days.at(-1)!.date < s.today ? '已结束' : '计划中'
            }}</small>
            <h2>{{ t.name }}</h2>
            <p>
              {{ t.days[0].date.replaceAll('-', '.') }}
              {{
                t.days.length === 1
                  ? '· 当天往返'
                  : '– ' +
                    t.days.at(-1)!.date.slice(5).replace('-', '.') +
                    ' · ' +
                    t.days.length +
                    ' 天 ' +
                    (t.days.length - 1) +
                    ' 夜'
              }}
            </p>
            <small
              >{{ t.items.length }} 项安排 · {{ t.items.filter((i) => i.place).length }} 个地点</small
            >
            <div class="row">
              <Photo class="avatar" :name="s.user(t.owner).avatar" /><Photo
                v-for="u in t.participants"
                :key="u.id"
                class="avatar"
                :name="u.avatar"
              />
            </div>
          </div>
        </RouterLink>
        <RouterLink class="text" :to="'/journals/' + t.id"><BookOpen />手帐</RouterLink>
      </article>
    </section>
    <details v-if="!archived && s.place('hz-bridge')" class="sampleWalk">
      <summary>试排行程 · 西湖一日</summary>
      <Photo class="portrait" name="mirror" alt="湖岸风景示意" />
      <h2>杭州 · 沿白堤走到岳湖</h2>
      <small>断桥残雪　→　平湖秋月　→　岳王庙</small>
      <p>13:45 从断桥出发，步行能赶上 14:00 的约定吗？试试不同交通方式，看哪条路线更合适。</p>
      <VButton class="soft" :disabled="making" @click="sample"><TravelMap />创建西湖示例行程</VButton>
    </details>
  </div>
  <RouterLink class="text section" to="/assistant"><Sparkles />用旅行助手规划</RouterLink>
</template>
<style scoped>
.tripAlbums {
  display: grid;
  gap: 18px;
  min-width: 0;
  align-content: start;
}
.tripAlbums article {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  border-radius: 24px;
  background: #e6f2fc;
  color: #122b40;
}
.tripAlbums article:nth-child(odd) {
  background: #f4f1ec;
}

.tripAlbums article a:first-child {
  display: block;
  padding: clamp(18px, 3vw, 26px);
  overflow-wrap: anywhere;
}
.tripAlbums article a:first-child > div {
  width: 69%;
  position: relative;
}
.tripAlbums .portrait {
  position: absolute;
  inset: 0 0 0 auto;
  width: 61%;
  height: 100%;
  object-fit: cover;
  mask-image: linear-gradient(
    to right,
    transparent 0%,
    rgba(0, 0, 0, 0.09) 24%,
    rgba(0, 0, 0, 0.66) 62%,
    black 90%
  );
  border-radius: 0;
  z-index: -1;
}
.tripAlbums h2 {
  font-size: clamp(19px, 2vw, 28px);
  margin: 8px 0;
}
.tripAlbums p {
  font-size: 14px;
  margin: 4px 0;
}
.tripAlbums .avatar {
  margin-top: 12px;
  width: 30px;
  height: 30px;
  margin-right: -16px;
  border: 2px solid white;
}
.tripAlbums .text {
  position: absolute;
  top: 10px;
  right: 12px;
  min-height: 44px;
  padding: 0 12px;
  isolation: isolate;
  color: #142f43;
  font-size: 13px;
  gap: 4px;
}
.tripAlbums .text:before {
  content: '';
  position: absolute;
  inset: 6px 1px;
  background: rgba(255, 255, 255, 0.87);
  backdrop-filter: blur(12px);
  border-radius: 18px;
  z-index: -1;
}
.tripAlbums .text svg {
  width: 16px;
  height: 16px;
}
.tripAlbums h2 {
  line-height: 1.3;
  text-wrap: pretty;
}
.tripAlbums article a:first-child:focus-visible {
  outline-offset: -4px;
}
@media (max-width: 540px) {
  .tripAlbums article a:first-child > div {
    width: 76%;
  }
  .tripAlbums article a:first-child h2 {
    max-width: 91%;
    font-size: 19px;
  }
  .tripAlbums article a:first-child p {
    font-size: 13px;
  }
  .tripAlbums .portrait {
    width: 53%;
    mask-image: linear-gradient(to right, transparent, rgba(0, 0, 0, 0.15) 39%, black 97%);
  }
  .tripAlbums article {
    border-radius: 20px;
  }
  .tripAlbums .text {
    top: 5px;
    right: 8px;
  }
}
.sampleWalk {
  align-self: start;
}
.sampleWalk summary {
  font-weight: 600;
}
.sampleWalk .portrait {
  margin: 15px 0;
}

@media (min-width: 861px) {
  .tripShelf {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 24px;
  }
  .tripShelf.paired .tripAlbums {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 22px;
  }
  .tripAlbums input {
    grid-column: 1/-1;
  }
  .tripAlbums article a:first-child {
    height: 100%;
  }
  .tripAlbums h2 {
    font-size: clamp(21px, 1.7vw, 28px);
  }
  .sampleWalk {
    width: min(100%, 520px);
  }
}
@media (max-width: 359px) {
  .tripAlbums article a:first-child h2 {
    max-width: 100%;
    font-size: 18px;
  }
}
</style>
