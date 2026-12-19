<script setup lang="ts">
import { fields, relevance } from '../lookup'
import { fit } from '../team'
import { computed, ref } from 'vue'
import QuietState from '../components/QuietState.vue'
import { UsersRound, Plus } from 'lucide-vue-next'
import { useStore } from '../store'
const s = useStore(),
  f = s.filters
const term = ref(sessionStorage.getItem('mates-query') || ''),
  filtering = ref(false)
function remember() {
  sessionStorage.setItem('mates-query', term.value)
}
const budget = ref(0),
  pace = ref(''),
  matching = ref(false)
const match = (m: (typeof s.db.mates)[number]) =>
  fit(m, f.when, s.today, budget.value, pace.value, s.me.interests || [])
const list = computed(() =>
  s.db.mates
    .filter(
      (m) =>
        (!term.value ||
          relevance(term.value, [...fields(s.place(m.place)), m.name, m.interest, m.from]) > 0) &&
        (!matching.value || match(m).score >= 0) &&
        !m.closed &&
        !m.paused &&
        !s.me.blocked?.includes(m.owner) &&
        (!f.where || m.place === f.where) &&
        (!f.when || (m.start <= f.when && m.end >= f.when)) &&
        (f.interest === '全部' || m.interest === f.interest),
    )
    .sort((a, b) => (matching.value ? match(b).score - match(a).score : 0)),
)
</script>
<template>
  <div class="row between pageTitle">
    <h1>找搭子</h1>
    <VButton class="primary" @click="s.open('找搭子')"><Plus />发布招募</VButton>
  </div>
  <div class="mateResults">
    <aside class="mateOptions">
      <div class="stack">
        <VInput
          unstyled
          type="search"
          v-model="term"
          placeholder="想去哪儿，做什么？"
          aria-label="搜索同行"
          @change="remember"
        />
        <div class="chips">
          <VButton
            v-for="city in [...new Set(s.db.mates.map((m) => s.place(m.place).city))].slice(0, 4)"
            :key="city"
            :class="{ on: term === city }"
            @click="term = term === city ? '' : city"
            >{{ city }}</VButton
          >
        </div>
        <VButton class="text" @click="filtering = !filtering"
          >{{ f.when || '选择同行日期' }} · 筛选</VButton
        >
      </div>
      <div v-if="filtering" class="fields mateFilter">
        <label
          >目的地<VSelect
            v-model="f.where"
            ariaLabel="目的地"
            :choices="[
              { id: '', name: '全部地点' },
              ...s.db.places.map((p) => ({ id: p.id, name: p.city + ' · ' + p.name })),
            ]" /></label
        ><label>同行日期<VDate v-model="f.when" type="date" /></label>
      </div>
      <div class="chips" style="margin: 18px 0">
        <VButton
          v-for="i in ['全部', '旅行', '摄影', '徒步', '观星', '看展', '演唱会', '城市漫步']"
          :key="i"
          :aria-pressed="f.interest === i"
          :class="{ on: f.interest === i }"
          @click="f.interest = i"
        >
          {{ i }}
        </VButton>
      </div>
      <div v-if="s.online" style="margin-bottom: 20px">
        <VButton class="text" :aria-pressed="matching" @click="matching = !matching">{{
          matching ? '关闭匹配' : '按我的偏好匹配'
        }}</VButton>
        <template v-if="matching"
          ><div class="fields">
            <label>人均预算（元）<VNumber v-model="budget" min="0" /></label>
            <label
              >同行节奏<VSelect
                ariaLabel="同行节奏"
                v-model="pace"
                :choices="[{ id: '', name: '不限' }, '慢慢走', '紧凑', '随性']"
            /></label>
          </div>
          <small>仅看可报名的招募，根据兴趣、预算与节奏排序。预算填 0 不限。</small></template
        >
      </div>
    </aside>
    <div>
      <div class="triple recruits">
        <RouterLink v-for="m in list" :key="m.id" class="card" :to="'/mates/' + m.id"
          ><Photo
            class="portrait"
            :name="
              m.place === 'sea'
                ? 'shore'
                : m.place === 'snow'
                  ? 'watch'
                  : m.place === 'town'
                    ? 'lane'
                    : s.place(m.place).photo
            "
          />
          <div class="row between recruitTime">
            <span
              >{{ m.start.slice(5).replace('-', ' / ')
              }}{{ m.end !== m.start ? ' – ' + m.end.slice(5).replace('-', ' / ') : '' }}　{{
                s.place(m.place).name
              }}</span
            ><b>{{
              m.end < s.today
                ? '已结束'
                : m.limit > (m.memberCount ?? m.group.members.length)
                  ? '还差 ' + (m.limit - (m.memberCount ?? m.group.members.length)) + ' 人'
                  : '名额已满'
            }}</b>
          </div>
          <h3>{{ m.name }}</h3>
          <p class="meta" v-if="matching">{{ match(m).reasons.join(' · ') || '有空位，可申请' }}</p>
          <small>{{ m.from }}出发　·　{{ m.interest }}</small>
          <div class="row line">
            <Photo :name="s.user(m.owner).avatar" class="mini" />{{ s.user(m.owner).name
            }}<small
              >{{ f.when ? '日期重合 1 天 · ' : ''
              }}{{
                m.owner === s.me.id ? '我的招募' : m.apps.find((a) => a.user === s.me.id)?.state
              }}</small
            >
          </div></RouterLink
        >
      </div>
      <QuietState
        v-if="!list.length"
        :icon="UsersRound"
        title="暂时没有同路的伙伴"
        detail="试试附近的日期，或自己发起一次招募。"
      >
        <VButton
          class="text"
          @click="
            () => {
              f.interest = '全部'
              f.where = f.when = ''
            }
          "
        >
          重置筛选
        </VButton>
        <VButton class="text" @click="s.open('找搭子', f.where)">发起招募</VButton></QuietState
      >
    </div>
  </div>
</template>
