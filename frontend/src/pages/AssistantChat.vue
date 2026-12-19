<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, nextTick, watch } from 'vue'
import { useRoute } from 'vue-router'
import { Plus, History, ArrowUp, Trash2, NotebookTabs, Square, ArrowUpRight } from 'lucide-vue-next'
import { useStore } from '../store'
import { request, assistantStream } from '../api'
import { uid, fmt } from '../clock'
import { ask } from '../confirm'
import Sheet from '../components/Sheet.vue'
import QuietState from '../components/QuietState.vue'
type Overview = {
  threads: { thread: string; prompt: string; updated: number }[]
  daily: number
  used: number
  configured: boolean
}
type Turn = {
  question: string
  answer: string
  mode: string
  model: boolean
  place?: string
  at: number
  sources: { url: string; name: string }[]
}
const s = useStore(),
  q = useRoute().query
const teams = computed(() =>
  s.db.mates.filter((m) => m.group.members.some((member) => member.user === s.me.id)),
)
const overview = ref<Overview>(),
  thread = ref<string>(uid()),
  turns = ref<Turn[]>([]),
  question = ref(''),
  historyOpen = ref(false),
  error = ref(''),
  busy = ref(false),
  model = ref(false)
const sidebar = ref(matchMedia('(min-width: 1060px)').matches)
const trip = ref(String(q.trip || s.own[0]?.id || '')),
  team = ref(String(q.team || teams.value[0]?.id || '')),
  place = ref(String(q.place || 'sea')),
  mode = ref(q.team ? '群聊摘要' : q.trip ? '预算分析' : '攻略总结')
const modes = computed(() => [
  '攻略总结',
  '评价总结',
  '出行清单',
  '笔记文案',
  '预算分析',
  '旅行回顾',
  '多人偏好',
  '群聊摘要',
  ...(overview.value?.configured ? ['自由提问'] : []),
])
const group = computed(() => ['群聊摘要', '多人偏好'].includes(mode.value)),
  journey = computed(() => ['预算分析', '旅行回顾'].includes(mode.value))
const allowed = computed(
  () => !group.value && !journey.value && mode.value !== '评价总结' && overview.value?.configured,
)
const prompt = computed(() =>
  mode.value === '自由提问'
    ? ''
    : group.value
      ? '整理这个小组的' + mode.value
      : journey.value
        ? '生成这次出行的' + mode.value
        : '整理' + s.place(place.value)?.name + '的' + mode.value,
)
const missing = computed(() => (group.value ? !team.value : journey.value ? !trip.value : !place.value))
let abort: AbortController | undefined
watch(mode, () => {
  question.value = ''
  model.value = mode.value === '自由提问'
})
async function load() {
  if (!s.online) return
  try {
    overview.value = await request('/me/assistant')
  } catch (e) {
    error.value = (e as Error).message
  }
}
onMounted(load)
onBeforeUnmount(() => abort?.abort())
async function open(id = '') {
  if (busy.value) return
  busy.value = true
  try {
    turns.value = id ? await request<Turn[]>('/me/assistant/' + id) : []
    thread.value = id || uid()
    question.value = ''
    error.value = ''
    historyOpen.value = false
    const last = turns.value.at(-1)
    if (last?.place) place.value = last.place
    if (last && modes.value.includes(last.mode)) mode.value = last.mode
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
async function remove(id: string) {
  if (!(await ask('删除这段对话和其中的提问、回答？', '删除'))) return
  try {
    await request('/me/assistant/' + id, 'DELETE')
    if (thread.value === id) await open()
    await load()
  } catch (e) {
    s.writeError = (e as Error).message
  }
}
async function send() {
  const text = question.value.trim() || prompt.value
  if (!text || busy.value || missing.value) return
  const external = !!(allowed.value && model.value)
  if (
    external &&
    !(await ask(
      '将本次提问、选定景点的公开资料，以及本对话最近四轮模型问答发给已配置的模型服务。每次成功回答使用 1 次额度。请勿输入个人信息。',
      '同意发送',
    ))
  )
    return
  const data = {
    question: text,
    mode: mode.value,
    place: place.value,
    team: team.value,
    trip: trip.value,
    version: turns.value.length,
    model: external,
    consent: external,
  }
  busy.value = true
  error.value = ''
  abort = new AbortController()
  turns.value.push({
    question: text,
    answer: '',
    mode: data.mode,
    model: external,
    sources: [],
    at: Date.now(),
  })
  const turn = turns.value.at(-1)!
  await nextTick()
  document.querySelector('.talk:last-child')?.scrollIntoView({ block: 'nearest' })
  try {
    await assistantStream(thread.value, data, abort.signal, (kind, part) => {
      if (kind === 'start') {
        Object.assign(turn, JSON.parse(part))
        if (turn.place) place.value = turn.place
      }
      if (kind === 'delta') turn.answer += part
    })
    question.value = ''
  } catch (e) {
    turns.value.pop()
    error.value = abort.signal.aborted ? '已停止。重新打开对话可确认保存状态。' : (e as Error).message
  } finally {
    abort = undefined
    busy.value = false
    await load()
  }
}
</script>
<template>
  <div class="chatShell" :class="{ opened: sidebar && s.online }">
    <aside v-if="sidebar && s.online" class="historyPane">
      <h2>最近对话</h2>
      <VButton v-for="t in overview?.threads" :key="t.thread" class="line" @click="open(t.thread)">{{
        t.prompt.slice(0, 36)
      }}</VButton>
      <p v-if="!overview?.threads.length">新对话会保存在这里</p>
    </aside>
    <section class="conversation">
      <div class="row between">
        <Back to="/assistant" /><VButton
          v-if="s.online"
          class="text sideToggle"
          @click="sidebar = !sidebar"
          >{{ sidebar ? '收起' : '展开' }}</VButton
        >
        <h1 class="grow">旅行对话</h1>
        <div v-if="s.online" class="row">
          <VButton
            aria-label="历史对话"
            title="历史对话"
            class="icon"
            :disabled="busy"
            @click="historyOpen = true"
            ><History
          /></VButton>
          <VButton class="outline" :disabled="busy" @click="open()"><Plus />新对话</VButton>
        </div>
      </div>
      <QuietState v-if="!s.online" title="登录后可保存对话"
        ><RouterLink to="/settings/account" class="text">前往登录</RouterLink></QuietState
      >
      <template v-else>
        <div v-if="!turns.length" class="intro">
          <Photo name="white" alt="" />
          <h2>从哪里开始？</h2>
          <p>选一处目的地整理攻略，或带上已有的行程，看看预算花在哪里。</p>
        </div>
        <div v-else>
          <article v-for="(t, i) in turns" :key="i" class="talk">
            <p class="query">{{ t.question }}</p>
            <small
              ><NotebookTabs /> {{ t.model ? '模型回答，需核实' : '站内整理' }} · {{ t.mode }} ·
              {{ fmt(t.at, 'M/d HH:mm') }}</small
            >
            <p>{{ t.answer || '正在整理…' }}</p>
            <div class="row flow">
              <RouterLink class="text" v-for="(src, j) in t.sources" :key="src.url" :to="src.url"
                >[{{ j + 1 }}] {{ src.name }} <ArrowUpRight
              /></RouterLink>
            </div>
          </article>
        </div>
        <form class="composer stack" @submit.prevent="send">
          <details :open="!turns.length || group || journey">
            <summary>
              {{ mode }} · {{ group ? '小组' : journey ? '行程' : s.place(place)?.name }}
            </summary>
            <div class="inputs">
              <VSelect v-model="mode" ariaLabel="整理方式" :choices="modes" />
              <VSelect
                v-if="group"
                v-model="team"
                ariaLabel="选择小组"
                :choices="teams"
                empty="尚未加入小组"
              />
              <VSelect
                v-else-if="journey"
                v-model="trip"
                ariaLabel="选择行程"
                :choices="s.own"
                empty="还没有行程"
              />
              <VSelect v-else v-model="place" ariaLabel="选择景点" :choices="s.db.places" />
            </div>
            <small v-if="missing">{{ group ? '请先加入旅行小组' : '请先创建自己的行程' }}</small>
            <label v-if="allowed && mode !== '自由提问'" class="row"
              ><VCheck v-model="model" binary />使用模型 · 今日已用 {{ overview?.used }} /
              {{ overview?.daily }}</label
            >
            <small v-if="!(model && allowed)"
              >{{
                group
                  ? '小组信息只在站内整理。'
                  : journey
                    ? '按本人行程统计，不调用外部模型。'
                    : '按所选主题和景点检索，不调用外部模型。'
              }}{{ !overview?.configured ? '当前未配置模型。' : '' }}</small
            >
          </details>
          <VText
            v-if="!group && !journey"
            v-model="question"
            aria-label="旅行问题"
            :disabled="busy"
            maxlength="1000"
            rows="1"
            @keydown.enter.exact="
              (e) => {
                if (!e.isComposing) {
                  e.preventDefault()
                  send()
                }
              }
            "
            :placeholder="model ? '写下旅行问题…' : '可输入站内景点名切换目的地'"
          />
          <p v-if="error" role="alert" class="warning">{{ error }}</p>
          <div class="row between">
            <RouterLink class="text" to="/assistant">规划行程 <ArrowUpRight /></RouterLink>
            <VButton v-if="busy" type="button" class="outline" @click="abort?.abort()"
              ><Square />停止</VButton
            >
            <VButton v-else class="primary" :disabled="missing || (!question.trim() && !prompt)"
              >{{ model ? '发送' : '开始整理' }}<ArrowUp
            /></VButton>
          </div>
        </form>
      </template>
      <Sheet v-if="historyOpen" title="历史对话" @close="historyOpen = false">
        <QuietState v-if="!overview?.threads.length" title="还没有保存的对话" />
        <div class="row line" v-for="t in overview?.threads" :key="t.thread">
          <VButton class="text grow" @click="open(t.thread)">{{ t.prompt.slice(0, 40) }}</VButton>
          <small>{{ fmt(t.updated, 'M/d') }}</small>
          <VButton aria-label="删除对话" class="icon" @click="remove(t.thread)"><Trash2 /></VButton>
        </div>
      </Sheet>
    </section>
  </div>
</template>
<style scoped>
.conversation {
  max-width: 740px;
  margin: auto;
  display: grid;
  gap: 24px;
  grid-template-columns: minmax(0, 1fr);
  overflow-wrap: anywhere;
}
.intro img {
  width: 100%;
  height: clamp(116px, 18vw, 195px);
  border-radius: 16px;
  object-position: 50% 41%;
  object-fit: cover;
}
.intro h2 {
  margin: 18px 0 6px;
}
.intro p {
  color: #606872;
  line-height: 1.8;
}
.inputs {
  display: grid;
  grid-template-columns: 2fr 3fr;
  gap: 12px;
}
.inputs > * {
  min-width: 0;
}
.composer {
  border-top: 1px solid #e2e7ed;
  padding-top: 22px;
}
.talk {
  margin: 12px 0 30px;
}
.talk p {
  white-space: pre-line;
  line-height: 1.9;
  margin: 12px 0;
}
.talk .query {
  width: fit-content;
  max-width: 85%;
  margin: 0 0 20px auto;
  padding: 10px 18px;
  background: #edf4fa;
  border-radius: 18px 18px 3px 18px;
}
.talk .text {
  font-size: 13px;
  color: #385d7f;
}
@media (max-width: 480px) {
  .inputs {
    grid-template-columns: 1fr 1fr;
  }
  .conversation h1 {
    font-size: 22px;
  }
}

.chatShell {
  display: flex;
  height: 100dvh;
  gap: 28px;
  padding: 0 18px;
}
.historyPane {
  flex: 0 0 250px;
  background: #f4f7fa;
  padding: 24px 14px;
  overflow: auto;
}
.historyPane .line {
  text-align: left;
}
.conversation {
  width: 100%;
  align-self: stretch;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  padding-block: 12px;
  gap: 12px;
}
.conversation > div:nth-child(2) {
  overflow: auto;
  flex: 1;
}
.intro {
  display: grid;
  align-content: center;
}
.composer {
  flex: none;
  max-height: 55dvh;
  overflow-y: auto;
  border: 1px solid #e2e7ed;
  border-radius: 24px;
  padding: 4px 16px 12px;
  gap: 6px;
}
.composer textarea {
  field-sizing: content;
  resize: none;
  max-height: 16dvh;
  min-height: 44px;
}
.composer small {
  font-size: 13px;
}
.conversation h1 {
  font-size: 20px;
}
@media (max-width: 1059px) {
  .historyPane,
  .sideToggle {
    display: none;
  }
  .chatShell {
    padding-inline: 12px;
  }
}
</style>
