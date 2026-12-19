<script setup lang="ts">
import { ref, computed, onMounted, watch, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Plus, Trash2, Check, Camera, ArrowUpRight, UsersRound } from 'lucide-vue-next'
import { request } from '../api'
import { useStore } from '../store'
import { upload } from '../repository'
import { ask } from '../confirm'
import { fmt } from '../clock'
import { balances, type TeamRecord, type Board } from '../team'
import QuietState from '../components/QuietState.vue'
import Sheet from '../components/Sheet.vue'
const route = useRoute(),
  router = useRouter(),
  s = useStore(),
  id = String(route.params.id),
  u = s.me.id
const base = '/me/space/' + id
const group = computed(() => s.db.mates.find((m) => m.id === id))
const me = computed(() => group.value?.group.members.find((a) => a.user === u))
const admin = computed(() => group.value?.owner === u)
const people = computed(
  () => group.value?.group.members.map((a) => s.user(a.user)).filter(Boolean) || [],
)
const others = computed(() => people.value.filter((p) => p.id !== u))
const friends = computed(() =>
  s.db.users.filter((p) => !people.value.some((a) => p.id === a.id) && !s.me.blocked?.includes(p.id)),
)
const trip = computed(() => s.trips.find((t) => t.id === group.value?.trip))
const board = ref<Board>({ records: [], reviews: [] })
const tabs = ['清单', '共同手帐', 'AA 账本', '共享收藏', '成员与权限', '同行评价', '协作记录']
const tab = ref(tabs.includes(String(route.query.view)) ? String(route.query.view) : tabs[0])
const title = ref(''),
  text = ref(''),
  target = ref(''),
  amount = ref(0),
  participants = ref<string[]>([]),
  score = ref(5)
const day = ref(0),
  photo = ref(''),
  error = ref(''),
  busy = ref(false),
  active = ref(''),
  invite = ref('')
const records = (...kinds: TeamRecord['kind'][]) =>
  board.value.records.filter((x) => kinds.includes(x.kind))
const transfer = computed(() => records('transfer')[0])
const ledger = computed(() => balances(board.value.records))
const money = (amount: number) => '¥' + (Math.abs(amount) / 100).toFixed(2)
const labels: Record<string, string> = {
  task: '添加清单项',
  memory: '写入共同手帐',
  expense: '记录支出',
  payment: '登记结算',
  notice: '更新公告',
  review: '评价旅伴',
  appeal: '提交申诉',
}
let sequence = 0
async function load() {
  if (!s.online || !me.value) return
  const ticket = ++sequence
  try {
    const result = await request<Board>(base)
    if (sequence === ticket) board.value = result
  } catch (e) {
    error.value = (e as Error).message
  }
}
let timer = 0
onMounted(() => {
  void load()
  timer = window.setInterval(() => {
    if (!s.live && !document.hidden) void load()
  }, 10000)
})
onUnmounted(() => clearInterval(timer))
watch(() => s.revision, load)
function open(action: string, subject = '') {
  active.value = subject
  title.value = action
  target.value = action === 'task' ? u : others.value[0]?.id || ''
  text.value = action === 'notice' ? records('notice')[0]?.text || '' : ''
  if (action === 'review') target.value = subject
  error.value = photo.value = ''
  amount.value = 0
  score.value = 5
  participants.value = people.value.map((p) => p.id)
}
async function post(action: string, body: unknown = {}, prompt = '') {
  if (busy.value || (prompt && !(await ask(prompt, '确认')))) return
  error.value = ''
  busy.value = true
  try {
    await request(base + '/' + action, 'POST', body)
    title.value = ''
    await s.refresh()
    if (!me.value) {
      router.replace('/mates')
      return
    }
    await load()
    s.say('已更新')
  } catch (e) {
    error.value = (e as Error).message
    if (error.value.includes('其他窗口')) error.value = '内容已变化或已添加，请刷新后核对。'
  } finally {
    busy.value = false
  }
}
async function pick(ev: Event) {
  const input = ev.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 10485760) {
    error.value = '请选择 10 MB 以内的 JPG、PNG 或 WebP。'
    return
  }
  busy.value = true
  error.value = ''
  try {
    photo.value = await upload(file)
  } catch {
    error.value = '上传失败，请重新选择照片。'
  } finally {
    busy.value = false
  }
}
const valid = computed(() => {
  if (title.value === 'memory') return text.value.trim() || photo.value
  if (title.value === 'payment') return amount.value > 0 && target.value
  if (title.value === 'expense')
    return amount.value > 0 && participants.value.length && text.value.trim()
  return text.value.trim()
})
function submit() {
  if (!valid.value) return
  return post(title.value, {
    id: active.value,
    text: text.value.trim(),
    target: target.value,
    photo: photo.value,
    participants: participants.value,
    score: score.value,
    amount: Math.round(amount.value * 100),
  })
}
const remove = (x: TeamRecord) =>
  post('remove', { id: x.id, version: x.version }, '确认移除这条小组记录？')
const toggle = (x: TeamRecord) =>
  post(
    'toggle',
    { id: x.id, version: x.version },
    x.kind === 'payment' ? '请确认已经收到这笔款项。确认后会更新账本，无法撤回。' : '',
  )
const tabsChoice = computed(() => s.db.places.map((p) => ({ id: p.id, name: p.name })))
const stop = ref('lake'),
  linked = ref(group.value?.trip || '')
</script>
<template>
  <section class="space">
    <Back :to="'/groups/' + id" />
    <QuietState v-if="!s.online || !me || !group" title="仅在组成员可以查看" />
    <template v-else>
      <div class="row between heading">
        <div class="grow">
          <small>{{ group.name }}</small>
          <h1>小组协作</h1>
        </div>
        <VSelect class="mobile" ariaLabel="小组工具" v-model="tab" :choices="tabs" />
      </div>
      <nav class="chips desktop" aria-label="协作分类">
        <VButton
          v-for="v in tabs"
          :key="v"
          :class="{ on: v === tab }"
          :aria-pressed="v === tab"
          @click="tab = v"
          >{{ v }}</VButton
        >
      </nav>
      <p v-if="error && !title" class="warning" role="alert">{{ error }}</p>
      <div v-if="records('notice').length || admin" class="noticeArea">
        <p>{{ records('notice')[0]?.text || '还没有小组公告' }}</p>
        <VButton v-if="admin" class="text" @click="open('notice')">编辑公告</VButton>
      </div>
      <div v-if="transfer" class="row flow">
        <p>邀请 {{ transfer.targetName }} 接任组长</p>
        <VButton
          class="primary"
          v-if="transfer.target === u"
          @click="post('accept', { id: transfer.id }, '接任组长后，原行程将解除关联，协作权限会重置。')"
          >接受转让</VButton
        >
        <VButton v-if="admin" class="text" @click="remove(transfer)">取消转让</VButton>
      </div>
      <template v-if="tab === tabs[0]">
        <div class="row between">
          <span
            >{{ records('task').filter((x) => x.done).length }} /
            {{ records('task').length }} 已完成</span
          ><VButton class="primary" @click="open('task')"><Plus />添加清单项</VButton>
        </div>
        <div class="row line" v-for="x in records('task')" :key="x.id">
          <VButton
            :disabled="!admin && x.target !== u && x.user !== u"
            class="icon taskCheck"
            :aria-label="x.text"
            :aria-pressed="x.done"
            @click="toggle(x)"
            ><Check v-if="x.done"
          /></VButton>
          <div class="grow">
            <span :class="{ strike: x.done }">{{ x.text }}</span><small
              >负责人 · {{ x.targetName }}</small
            >
          </div>
          <VButton v-if="admin || x.user === u" class="icon" aria-label="删除清单项" @click="remove(x)"
            ><Trash2
          /></VButton>
        </div>
        <QuietState
          v-if="!records('task').length"
          title="把出发前的事分一分"
          detail="从订好集合点、带上三脚架开始。"
        />
      </template>
      <template v-else-if="tab === tabs[1]">
        <div class="row between">
          <small>仅小组成员可见，与私人手帐分开</small
          ><VButton class="primary" @click="open('memory')"><Camera />记录</VButton>
        </div>
        <div class="album">
          <article v-for="x in records('memory')" :key="x.id">
            <Photo v-if="x.photo" :name="x.photo" :alt="x.text || '小组照片'" />
            <p>{{ x.text }}</p>
            <div class="row between">
              <small>{{ x.name }} · {{ fmt(x.at, 'M/d HH:mm') }}</small
              ><VButton
                class="icon"
                v-if="x.user === u || admin"
                aria-label="移除记录"
                @click="remove(x)"
                ><Trash2
              /></VButton>
            </div>
          </article>
        </div>
        <QuietState
          v-if="!records('memory').length"
          title="一起留下第一张照片"
          detail="也可以只写一句话。"
        />
      </template>
      <template v-else-if="tab === tabs[2]">
        <div class="row flow">
          <VButton class="primary" @click="open('expense')">记录支出</VButton
          ><VButton :disabled="!others.length" class="outline" @click="open('payment')"
            >登记结算</VButton
          >
        </div>
        <p class="meta" style="margin-top: 12px">按人数平摊，尾差按成员编号分配。仅记录线下收付。</p>
        <div class="line row between" v-for="row in ledger" :key="row.user">
          <b>{{ row.name }}</b><span>{{
            row.sum > 0 ? '应收 ' + money(row.sum) : row.sum < 0 ? '应付 ' + money(row.sum) : '已结清'
          }}</span>
        </div>
        <h3>收支明细</h3>
        <div class="row line flow" v-for="x in records('expense', 'payment')" :key="x.id">
          <div class="grow">
            <b>{{ x.kind === 'expense' ? x.text : x.name + ' → ' + x.targetName }}</b>
            <small
              >{{ fmt(x.at, 'M/d HH:mm') }} ·
              {{ x.kind === 'expense' ? x.name + ' 垫付' : x.done ? '已确认' : '待确认' }}</small
            >
            <small v-if="x.shares">{{
              x.shares.map((r) => r.name + ' ' + money(r.amount)).join(' · ')
            }}</small>
          </div>
          <b>{{ money(x.amount) }}</b>
          <VButton
            v-if="x.kind === 'payment' && !x.done && x.target === u"
            class="text"
            @click="toggle(x)"
            >确认收款</VButton
          >
          <VButton v-if="x.user === u && !x.done" class="icon" aria-label="撤销记录" @click="remove(x)"
            ><Trash2
          /></VButton>
        </div>
        <QuietState v-if="!ledger.length" title="还没有支出" />
      </template>
      <template v-else-if="tab === tabs[3]">
        <div class="row">
          <VSelect v-model="stop" ariaLabel="收藏景点" :choices="tabsChoice" /><VButton
            class="primary"
            @click="post('place', { place: stop })"
            >共享收藏</VButton
          >
        </div>
        <label v-if="trip && me.edit"
          >添加到哪一天<VSelect
            v-model="day"
            ariaLabel="添加到哪一天"
            :choices="trip.days.map((d, i) => ({ id: i, name: '第 ' + (i + 1) + ' 天 · ' + d.date }))"
        /></label>
        <div class="row line flow" v-for="x in records('place')" :key="x.id">
          <RouterLink class="grow row" :to="'/places/' + x.place"
            ><Photo class="thumb" :name="x.place" />{{ s.place(x.place).name }}<ArrowUpRight
          /></RouterLink>
          <VButton
            v-if="trip && me.edit"
            class="text"
            @click="post('append', { place: x.place, day, version: trip.version })"
            >加入行程</VButton
          >
          <VButton v-if="admin || x.user === u" class="icon" aria-label="移除收藏" @click="remove(x)"
            ><Trash2
          /></VButton>
        </div>
      </template>
      <template v-else-if="tab === tabs[4]">
        <div class="stack" v-if="admin">
          <form
            class="row"
            @submit.prevent="
              post('link', { trip: linked }, '更改关联后，成员将失去旧行程的访问权限和个人提醒。')
            "
          >
            <VSelect
              ariaLabel="关联行程"
              v-model="linked"
              :choices="[{ id: '', name: '不关联行程' }, ...s.own]"
            /><VButton class="outline" :disabled="linked === group.trip">更新关联</VButton>
          </form>
          <form
            class="row"
            v-if="!group.closed && !group.paused && friends.length"
            @submit.prevent="post('invite', { target: invite })"
          >
            <VSelect
              v-model="invite"
              ariaLabel="邀请旅伴"
              :choices="friends"
              empty="选择邀请对象"
            /><VButton :disabled="!invite" class="primary">邀请申请</VButton>
          </form>
          <small>可邀请社区旅伴，仍需经过申请和审核。协作者只能添加共享景点。</small>
        </div>
        <div class="row line flow" v-for="a in group.group.members" :key="a.user">
          <div class="row grow">
            <Photo class="mini" :name="s.user(a.user).avatar" />{{ s.user(a.user).name
            }}<small>{{ a.user === group.owner ? '组长' : a.edit ? '协作者' : '组员' }}</small>
          </div>
          <template v-if="admin && a.user !== u"
            ><VButton class="text" @click="post('permission', { target: a.user, edit: !a.edit })">{{
              a.edit ? '取消协作' : '允许协作'
            }}</VButton>
            <VButton
              class="text"
              @click="
                post('transfer', { target: a.user }, '邀请对方接任组长？接受后将解除私人行程关联。')
              "
              >转让</VButton
            ></template
          >
          <RouterLink v-if="a.user !== u" class="text" :to="'/conversations/' + a.user">私信</RouterLink>
        </div>
        <VButton
          v-if="admin"
          class="danger"
          @click="
            post('disband', {}, '解散后所有人将失去群聊、共同手帐和账本访问权限，无法撤销。确定解散？')
          "
          >解散小组</VButton
        >
      </template>
      <template v-else-if="tab === tabs[5]">
        <p class="meta">行程结束当日起可以评价同行成员，每人一次。评价仅双方及申诉审核人员可见。</p>
        <div v-for="person in others" :key="person.id" class="row line between">
          {{ person.name
          }}<VButton
            :disabled="s.today < group.end || board.reviews.some((r) => r.recipient === person.id)"
            class="outline"
            @click="open('review', person.id)"
            >评价旅伴</VButton
          >
        </div>
        <div v-for="r in board.reviews" :key="r.id" class="line">
          <p>
            {{
              r.author === u
                ? '我给 ' + s.user(r.recipient)?.name
                : '来自 ' + (s.user(r.author)?.name || '同行成员')
            }}
            · {{ r.score }} / 5
          </p>
          <p>{{ r.hidden ? '评价已隐藏' : r.text }}</p>
          <small v-if="r.appealed">{{ r.decision || '申诉审核中' }}</small>
          <VButton v-else-if="r.recipient === u" class="text" @click="open('appeal', r.id)"
            >申诉</VButton
          >
        </div>
      </template>
      <template v-else
        ><div v-for="x in records('log')" :key="x.id" class="line">
          <small>{{ fmt(x.at, 'M/d HH:mm') }} · {{ x.name }}</small>
          <p>{{ x.text }}</p>
        </div>
        <QuietState v-if="!records('log').length" :icon="UsersRound" title="暂无协作修改"
      /></template>
      <Sheet v-if="title" :title="labels[title]" @close="!busy && (title = '')">
        <form class="stack" @submit.prevent="submit">
          <label v-if="title !== 'payment'"
            >{{ title === 'task' ? '事项' : title === 'expense' ? '项目' : '内容'
            }}<VText
              v-model="text"
              :maxlength="
                title === 'memory' ? 3000 : title === 'task' ? 120 : title === 'expense' ? 80 : 400
              "
              :required="title !== 'memory'"
          /></label>
          <label v-if="title === 'memory'" class="uploadField"
            ><Camera />选择照片<input
              class="visuallyHidden"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              @change="pick"
              :disabled="busy"
          /></label>
          <Photo class="thumb" v-if="photo" :name="photo" />
          <label v-if="title === 'expense' || title === 'payment'"
            >金额（元）<VNumber v-model="amount" min=".01" step=".01" max="1000000" required
          /></label>
          <label v-if="title === 'task' || title === 'payment'"
            >{{ title === 'task' ? '负责人' : '收款人'
            }}<VSelect
              :ariaLabel="title === 'task' ? '负责人' : '收款人'"
              v-model="target"
              :choices="title === 'task' ? people : others"
          /></label>
          <label v-if="title === 'review'"
            >评分<VSelect
              ariaLabel="评分"
              v-model="score"
              :choices="[5, 4, 3, 2, 1].map((id) => ({ id, name: id + ' 分' }))"
          /></label>
          <template v-if="title === 'expense'"
            ><b>分摊成员</b
            ><label v-for="p in people" :key="p.id" class="row"
              ><VCheck v-model="participants" :value="p.id" />{{ p.name }}</label
            ></template
          >
          <p v-if="error" class="warning" role="alert">{{ error }}</p>
          <VButton class="primary" :disabled="busy || !valid">{{
            busy ? '正在保存…' : '确认保存'
          }}</VButton>
        </form>
      </Sheet>
    </template>
  </section>
</template>
<style scoped>
.space {
  max-width: 780px;
  margin: auto;
  overflow-wrap: anywhere;
}
.space h1 {
  font-size: clamp(22px, 4vw, 32px);
}
.space h3 {
  margin: 28px 0 10px;
}
.space .row > .grow {
  min-width: 0;
}
.space .primary,
.space .outline {
  flex: none;
}
.space small {
  display: block;
  color: var(--dim);
  line-height: 1.7;
}
.heading {
  margin-bottom: 20px;
}
.heading .vistaSelect {
  max-width: 148px;
}
.noticeArea {
  background: var(--mist);
  border-radius: 14px;
  padding: 16px 20px;
  display: flex;
  align-items: center;
  gap: 20px;
  justify-content: space-between;
  margin-bottom: 24px;
}
.noticeArea button {
  flex: none;
}
.taskCheck {
  border: 1px solid var(--line);
  border-radius: 50%;
}
.taskCheck[aria-pressed='true'] {
  background: var(--ink);
  color: white;
}
.strike {
  text-decoration: line-through;
  color: var(--dim);
}
.album {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(256px, 100%), 1fr));
  gap: 20px;
  margin: 24px 0;
}
.album article {
  background: #f8f5ed;
  padding: 16px;
  border-radius: 5px;
  align-self: start;
}
.album img {
  width: 100%;
  display: block;
  max-height: min(46vh, 460px);
  object-fit: contain;
}
.album p {
  white-space: pre-line;
  margin: 18px 0;
}
.space .line {
  padding: 14px 0;
}
</style>
