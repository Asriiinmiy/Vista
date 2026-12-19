<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useStore } from '../store'
import { fmt } from '../clock'
import { item, clone } from '../travel'
import {
  ListChecks,
  BookOpen,
  Receipt,
  Bookmark,
  UsersRound,
  Star,
  History,
  MessagesSquare,
} from 'lucide-vue-next'
import PlaceField from '../components/PlaceField.vue'
import PlaceSummary from '../components/PlaceSummary.vue'
const s = useStore(),
  route = useRoute(),
  u = s.me.id,
  m = computed(() => s.db.mates.find((x) => x.id === route.params.id)!),
  g = computed(() => m.value.group),
  member = computed(() => m.value?.group.members.find((a) => a.user === u)),
  trip = computed(() => s.trips.find((t) => t.id === m.value.trip)),
  msg = ref(''),
  option = ref('lake')
const tools = [
  ['清单', ListChecks],
  ['共同手帐', BookOpen],
  ['AA 账本', Receipt],
  ['共享收藏', Bookmark],
  ['成员与权限', UsersRound],
  ['同行评价', Star],
  ['协作记录', History],
  ['群聊摘要', MessagesSquare],
] as const
const count = (id: string) => Object.values(g.value.votes).filter((v) => v === id).length
async function add(id: string) {
  const t = trip.value && clone(trip.value)
  if (!t || !member.value?.edit) return
  if (s.online) {
    if (
      await s.write('/space/' + m.value.id + '/append', {
        place: id,
        version: t.version,
        day: 0,
        vote: true,
      })
    )
      s.say('已加入第一天', '/trips/' + t.id)
    return
  }
  if (t.owner !== u) return
  if (t.items.some((a) => a.place === id)) return s.say('行程已包含该地点')
  t.items.push(item(t.days[0].date, '景点', s.place(id).name, { place: id, sharePlace: true }))
  t.version++
  if (!(await s.commitTrip(t, t.version - 1))) return
  s.say('已加入第一天', '/trips/' + t.id)
}
async function send() {
  if (!msg.value.trim()) return
  if (s.online) {
    if (!(await s.write('/teams/' + m.value.id + '/chat', { text: msg.value }))) return
  } else g.value.chat.push({ user: u, text: msg.value, at: s.now })
  msg.value = ''
}
</script>
<template>
  <Back to="/mates" /><template v-if="member"
    ><h1 class="pageTitle">{{ m.name }}</h1>
    <nav v-if="s.online" class="groupLinks" aria-label="协作工具">
      <RouterLink
        v-for="[view, icon] in tools"
        :key="view"
        :to="
          view === '群聊摘要'
            ? { path: '/assistant/chat', query: { team: m.id } }
            : { path: '/groups/' + m.id + '/space', query: { view } }
        "
      >
        <component :is="icon" aria-hidden="true" />{{ view }}</RouterLink
      >
    </nav>
    <div class="split">
      <div class="stack">
        <h3>小组成员 · {{ g.members.length }}</h3>
        <div class="row flow">
          <div v-for="a in g.members" :key="a.user" class="row">
            <Photo :name="s.user(a.user).avatar" class="mini" />{{ s.user(a.user).name
            }}{{ a.user === m.owner ? ' · 组长' : a.edit ? ' · 协作者' : '' }}
          </div>
        </div>
        <RouterLink v-if="trip" class="soft" :to="'/trips/' + trip.id"
          >查看行程 · {{ trip.name }}</RouterLink
        ><small v-else>未关联行程</small>
        <h2>备选地点投票</h2>
        <small>每人一票，可改投。组长或协作者可将票数最高的地点加入行程。</small>
        <div v-for="id in g.options" :key="id">
          <PlaceSummary :id="id" />
          <div class="row">
            <VButton
              class="soft"
              @click="s.online ? s.write('/teams/' + m.id + '/vote', { place: id }) : (g.votes[u] = id)"
            >
              {{ g.votes[u] === id ? '已投' : '投票' }} · {{ count(id) }} 票</VButton
            ><VButton
              v-if="trip && member.edit && count(id) && count(id) === Math.max(...g.options.map(count))"
              class="text"
              @click="add(id)"
            >
              加入行程
            </VButton>
          </div>
        </div>
        <PlaceField v-model="option" label="备选景点" /><PlaceSummary :id="option" /><VButton
          class="outline"
          :disabled="g.options.includes(option)"
          @click="
            s.online ? s.write('/teams/' + m.id + '/option', { place: option }) : g.options.push(option)
          "
        >
          提出备选
        </VButton>
      </div>
      <div class="paper stack">
        <h2>小组消息</h2>
        <RouterLink class="text" :to="'/mates/' + m.id">招募与成员管理</RouterLink>
        <small>{{
          s.online
            ? s.live
              ? '仅小组成员可见 · 实时更新'
              : '仅小组成员可见 · 每 8 秒更新'
            : '演示数据 · 仅在本机同步'
        }}</small>
        <div v-for="(a, index) in g.chat" :key="index">
          <small>{{ s.user(a.user).name }} · {{ fmt(a.at, 'MM/dd HH:mm') }}</small>
          <p>{{ a.text }}</p>
        </div>
        <form class="row" @submit.prevent="send">
          <VInput unstyled v-model="msg" placeholder="说点什么…" required /><VButton
            class="primary"
            style="flex: none"
          >
            发送
          </VButton>
        </form>
      </div>
    </div>
  </template>
  <p v-else class="empty">无权查看，仅小组成员可进入</p>
</template>

<style scoped>
.groupLinks {
  display: grid;
  grid-template-columns: repeat(8, minmax(0, 1fr));
  padding: 10px 0 20px;
  gap: 6px;
  border-bottom: 1px solid #e3e8ec;
  margin-bottom: 24px;
}
.groupLinks a {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 66px;
  font-size: 14px;
  border-radius: 10px;
}
.groupLinks svg {
  width: 21px;
  height: 21px;
}
.groupLinks a:hover,
.groupLinks a:focus-visible {
  background: #f0f5f9;
  color: #28496b;
}
@media (max-width: 780px) {
  .groupLinks {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 4px;
    padding-top: 0;
    padding-bottom: 10px;
    margin-bottom: 14px;
  }
  .groupLinks a {
    font-size: 12px;
  }
}
</style>
