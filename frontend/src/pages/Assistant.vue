<script setup lang="ts">
import { computed, ref, watch, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Sparkles, ArrowRight, Plus } from 'lucide-vue-next'
import { useStore } from '../store'
import { makeTrip, item, clone } from '../travel'
import { example, parse, generate, adjust, propose, commitChange } from '../planning'
import { useLibrary } from '../library'
import { ask } from '../confirm'
import { request } from '../api'
import { simulate } from '../repository'
import { fmt, plus, instant } from '../clock'
import type { PlanDraft, TripItem } from '../model'
import PlaceField from '../components/PlaceField.vue'
import ChangeReview from '../components/ChangeReview.vue'
const s = useStore(),
  route = useRoute(),
  router = useRouter(),
  q = route.query
const library = useLibrary()
const note = s.db.posts.find((n) => n.id === q.note),
  focus = String(q.place || ''),
  target = ref(focus),
  alternative = ref<Pick<TripItem, 'name' | 'place' | 'start' | 'zone'>>()
const id = ref(
  String(q.trip || s.own.find((t) => t.items.some((i) => i.place === focus))?.id || s.own[0]?.id || ''),
)
const available = computed(() => s.trips.filter((t) => t.owner === s.me.id || t.role === 'edit'))
const trip = computed(() => available.value.find((t) => t.id === id.value)),
  day = ref(
    String(
      q.day || trip.value?.items.find((i) => i.place === focus)?.date || trip.value?.days[0].date || '',
    ),
  )
const adjusting = ref(!!(q.trip || focus) && !!trip.value)
const text = ref(
  q.folder
    ? '从我的收藏提取地点'
    : adjusting.value
      ? adjust
      : note
        ? '从「' + note.title + '」提取景点'
        : example,
)
const config = ref(parse(text.value, s.db.places)),
  start = ref(plus(s.today, 1)),
  draft = ref<PlanDraft>(),
  change = ref<{ old?: TripItem; replacement: TripItem }>(),
  error = ref(''),
  loading = ref(false),
  show = ref(false)
const configured = ref(false),
  modelPlan = ref(false)
if (s.online && !note && !q.folder)
  void request<{ configured: boolean }>('/me/assistant')
    .then((x) => (configured.value = x.configured))
    .catch(() => {})
watch(modelPlan, () => clear())
let version = 0,
  ticket = 0
watch(text, (v) => {
  if (v) config.value = parse(v, s.db.places)
})
function clear() {
  ticket++
  draft.value = undefined
  change.value = undefined
  error.value = ''
  alternative.value = undefined
  show.value = loading.value = false
}
watch([id, day, start, config], clear, { deep: true })
const details = ref(false),
  sent = ref(''),
  scope = ref(false),
  previous = ref<import('../model').Trip>(),
  applied = ref(false),
  saving = ref(false)
const prompts = computed(() =>
  adjusting.value
    ? ['下午下雨，换个室内地点，保留 17:30 的火车', '保留车次，换一个室内景点']
    : ['云南六日摄影', '深圳两天，海边看展'],
)
async function suggest(v: string) {
  text.value = v
  await nextTick()
  await run()
}
async function undo() {
  const t = previous.value
  if (!t || !trip.value || trip.value.id !== t.id || trip.value.version !== t.version + 1)
    return s.say('行程有新修改，无法直接撤销')
  const copy = clone(t)
  copy.version += 2
  if (await s.commitTrip(copy, copy.version - 1)) {
    previous.value = undefined
    applied.value = false
    s.say('已撤销本次调整')
  }
}
watch(id, () => {
  previous.value = undefined
  applied.value = false
  sent.value = ''
  target.value = ''
})
async function run() {
  if (!text.value) text.value = sent.value
  sent.value = text.value
  details.value = false
  if (adjusting.value && trip.value) {
    const candidates = trip.value.items.filter(
      (i) =>
        i.kind === '景点' &&
        i.status === '计划中' &&
        !i.locked &&
        (scope.value || i.date === day.value) &&
        (!trip.value?.role || (i.shareTime && i.sharePlace)),
    )
    const hit =
      candidates.find((i) =>
        focus
          ? i.place === focus
          : text.value.includes('下午') && i.start && Number(fmt(i.start, 'HH', i.zone)) >= 12,
      ) || candidates[0]
    if (!focus && hit) {
      target.value = hit.place || ''
      day.value = hit.date
      await nextTick()
    }
  }
  clear()
  loading.value = true
  const current = ticket,
    fail = s.failNext
  s.failNext = false
  try {
    if (!s.online) await simulate(fail)
    if (current !== ticket) return
    if (adjusting.value && trip.value) {
      version = trip.value.version
      const requested = s.db.places.find((p) => text.value.includes(p.name) && p.id !== target.value)
      const result = propose(trip.value, day.value, s.db.places, target.value, requested?.id, s.now)
      if (!result.replacement) {
        error.value = result.reason
        alternative.value = result.next
        return
      }
      if (s.online && result.old && !trip.value.role) {
        const preview = await request<{ after: { name: string } }>(
          '/me/trips/' + trip.value.id + '/proposal',
          'POST',
          { version, item: result.old.id, place: result.replacement.place },
        )
        if (current !== ticket) return
        result.replacement.name = preview.after.name
      }
      if (result.old) {
        const old = clone(result.old)
        result.replacement = {
          ...old,
          place: result.replacement.place,
          name: result.replacement.name,
          price: 0,
          costType: '预计',
          transfer: undefined,
        }
      }
      change.value = result
    } else if (q.folder && s.online) {
      await library.load()
      if (current !== ticket) return
      const ids =
        q.folder === 'all' ? s.me.favorites : library.folders.find((f) => f.id === q.folder)?.posts || []
      const stops = [
        ...new Set(s.db.posts.filter((n) => ids.includes(n.id)).flatMap((n) => n.route)),
      ].filter((id) => s.place(id))
      if (!stops.length) {
        error.value = '收藏里还没有可用的地点'
        return
      }
      const t = makeTrip(s.me.id, '从收藏出发', start.value, Math.ceil(stops.length / 2), stops[0])
      t.items = stops.map((p, i) =>
        item(t.days[Math.floor(i / 2)].date, '景点', s.place(p).name, { place: p }),
      )
      draft.value = { trip: t, source: '收藏夹 · 相同地点合并，每天最多两站，请核对跨城交通' }
    } else if (note) {
      const days = note.stages || [note.route]
      const t = makeTrip(s.me.id, note.title, start.value, days.length, note.place)
      t.items = days.flatMap((stops, index) =>
        stops.map((p) => item(t.days[index].date, '景点', s.place(p).name, { place: p })),
      )
      draft.value = { trip: t, source: note.stages ? '行程分享' : '笔记提取' }
    } else if (modelPlan.value && configured.value) {
      if (
        !(await ask(
          '将当前旅行需求、日期、人数、预算、偏好及站内景点目录发送至已配置的模型服务。请勿输入个人信息。成功生成使用 1 次额度。',
          '同意发送',
        ))
      )
        return
      const result = await request<{ stops: { date: string; place: string; time: string }[] }>(
        '/me/assistant/plan',
        'POST',
        {
          text: text.value,
          start: start.value,
          ...config.value,
          budget: config.value.budget || 0,
          consent: true,
        },
      )
      if (current !== ticket) return
      const first = result.stops[0].place
      const t = makeTrip(
        s.me.id,
        s.place(first).city + ' · ' + config.value.days + ' 日计划',
        start.value,
        config.value.days,
        first,
      )
      t.items = result.stops.map((stop) =>
        item(stop.date, '景点', s.place(stop.place).name, {
          place: stop.place,
          start: instant(stop.date, stop.time),
        }),
      )
      draft.value = { trip: t, source: '模型方案 · 请核对开放时间与交通' }
    } else
      draft.value = {
        trip: generate(text.value, config.value, s.me.id, start.value, s.db.places),
        source: '规则模板',
      }
    show.value = true
    if (!note) text.value = ''
  } catch (e) {
    if (current === ticket)
      error.value =
        modelPlan.value && !adjusting.value
          ? (e as Error).message
          : s.online
            ? '未能生成方案，请检查时间冲突、行程版本或网络连接。原计划未变。'
            : '演示请求失败，原计划未变'
  } finally {
    if (current === ticket) loading.value = false
  }
}
if (note || focus || q.folder) run()
else text.value = ''
function adjustInstead(place: string) {
  target.value = place
  run()
}
async function save() {
  if (saving.value) return
  saving.value = true
  try {
    await apply()
  } finally {
    saving.value = false
  }
}
async function apply() {
  if (change.value && trip.value) {
    const next = clone(trip.value)
    if (
      propose(trip.value, day.value, s.db.places, target.value, change.value.replacement.place, s.now)
        .old?.id !== change.value.old?.id ||
      !commitChange(next, change.value.old, clone(change.value.replacement), version)
    ) {
      show.value = false
      change.value = undefined
      error.value = '行程有变化，请重新生成'
      return
    }
    previous.value = clone(trip.value)
    if (s.online && !trip.value.role) {
      if (
        !(await s.write('/trips/' + next.id + '/proposal', {
          version,
          item: change.value.old?.id,
          place: change.value.replacement.place,
          apply: true,
        }))
      )
        return
    } else if (!(await s.commitTrip(next, version))) return
    applied.value = true
    clear()
    text.value = ''
  } else if (draft.value) {
    const t = clone(draft.value.trip)
    if (!t.items.length) return s.say('请先添加一个地点')
    if (!(await s.commitTrip(t))) return
    router.replace('/trips/' + t.id)
  }
  s.say('行程已保存')
}
function cancel() {
  clear()
  text.value = sent.value
  sent.value = ''
  if (q.note || focus) {
    if (router.options.history.state.back) router.back()
    else router.push('/trips')
  }
}
</script>

<template>
  <section class="dialogue">
    <header class="row">
      <Back to="/trips" /><b class="grow">旅行助手</b
      ><RouterLink
        v-if="s.online"
        class="text"
        :to="{ path: '/assistant/chat', query: { place: focus, trip: id } }"
        >历史与对话</RouterLink
      >
    </header>
    <div class="chatBody" :class="{ withResult: show }">
      <div class="stack">
        <template v-if="!sent"
          ><Sparkles />
          <h1>{{ adjusting ? '这趟旅行，想怎么改？' : '想去哪儿走走？' }}</h1>
          <div class="row flow">
            <VButton v-for="v in prompts" :key="v" class="soft" @click="suggest(v)">{{ v }}</VButton>
          </div></template
        >
        <p v-else class="bubble">{{ sent }}</p>
        <p v-if="loading">正在整理可用地点…</p>
        <p class="warning" role="alert" v-if="error">{{ error }}</p>
        <VButton v-if="alternative?.place" class="soft" @click="adjustInstead(alternative.place)"
          >改为调整 {{ alternative.name }}</VButton
        >
        <p v-if="show">
          {{ change ? '这是建议的调整，确认前行程不变。' : '先看看每天的安排，可以再换地点和时间。' }}
        </p>
        <div class="row flow" v-if="applied && trip">
          <RouterLink class="soft" :to="'/trips/' + trip.id + '?day=' + day">查看已更新的行程</RouterLink
          ><VButton class="text" @click="undo">撤销这次调整</VButton>
        </div>
      </div>
      <div v-if="show" class="stack review">
        <ChangeReview
          v-if="change && trip"
          :trip="trip"
          :old="change.old"
          v-model="change.replacement"
          @cancel="cancel"
          @confirm="save"
        />
        <div v-else-if="draft" class="paper stack">
          <h2>{{ draft.trip.name }}</h2>
          <small>{{ s.online ? '预览' : '模拟生成' }} · {{ draft.source }} · 费用待补充</small>
          <p v-if="!draft.trip.items.length">暂不支持该路线，请在下方手动添加景点。</p>
          <div v-for="(d, j) in draft.trip.days" :key="d.id" class="stack">
            <b>Day {{ j + 1 }} · {{ d.date }}</b>
            <div v-for="i in draft.trip.items.filter((i) => i.date === d.date)" :key="i.id" class="row">
              <PlaceField
                label="调整地点"
                v-model="i.place"
                @change="i.name = s.place($event).name"
              /><VDate
                type="time"
                aria-label="时间待定"
                :value="i.start ? fmt(i.start) : ''"
                @change="
                  (e) => {
                    const v = e
                    i.start = v ? instant(i.date, v) : undefined
                  }
                "
              />
            </div>
            <VButton
              class="text"
              @click="draft.trip.items.push(item(d.date, '景点', '雾岚湖', { place: 'lake' }))"
            >
              <Plus />添加地点
            </VButton>
          </div>
          <div class="row">
            <VButton class="outline" @click="cancel">取消</VButton
            ><VButton class="primary grow" @click="save">保存草稿</VButton>
          </div>
        </div>
      </div>
    </div>
    <form class="askBox stack" @submit.prevent="run">
      <div class="row flow">
        <VButton type="button" class="text" @click="details = !details"
          >{{
            adjusting && trip ? trip.name + ' · ' + (scope ? '全程' : day) : '出发日期与偏好'
          }}⌄</VButton
        >
        <VButton
          v-if="adjusting"
          class="soft"
          type="button"
          @click="
            ($event) => {
              scope = !scope
              clear()
            }
          "
          >{{ scope ? '选中日' : '全程' }}</VButton
        >
        <small>{{ modelPlan && !adjusting ? '外部模型' : s.online ? '站内规则' : '本机模拟' }}</small>
      </div>
      <div v-if="details" class="stack specs">
        <div v-if="!note" class="chips">
          <VButton
            type="button"
            :class="{ on: !adjusting }"
            @click="
              () => {
                adjusting = false
                text = example
                clear()
              }
            "
          >
            规划旅行</VButton
          ><VButton
            type="button"
            :disabled="!trip"
            :class="{ on: adjusting }"
            @click="
              () => {
                adjusting = true
                text = adjust
                clear()
              }
            "
          >
            调整一天
          </VButton>
        </div>
        <template v-if="adjusting && trip"
          ><label
            >我的行程<VSelect
              v-model="id"
              @change="day = trip!.days[0].date"
              ariaLabel="我的行程"
              :choices="available"
          /></label>
          <label
            >调整日期<VSelect
              v-model="day"
              ariaLabel="调整日期"
              :choices="trip.days.map((d) => d.date)" /></label
        ></template>
        <label v-else>出发日期<VDate v-model="start" type="date" required /></label>

        <template v-if="!note && !adjusting">
          <div class="row flow">
            <VButton type="button" class="soft" @click="text = example">云南六日摄影</VButton
            ><VButton type="button" class="soft" @click="text = '深圳两天，海边看展'"
              >深圳两天看展</VButton
            >
          </div>
          <div class="fields">
            <label>天数<VNumber v-model="config.days" required min="1" max="30" /></label
            ><label>人数<VNumber v-model="config.people" min="1" required /></label>
            <label>预算（元）<VNumber v-model="config.budget" min="0" /></label
            ><label
              >预算口径<VSelect v-model="config.unit" ariaLabel="预算口径" :choices="['人均', '总计']"
            /></label>
            <label>偏好<VInput unstyled v-model="config.preference" /></label
            ><PlaceField label="必去地点" clearable v-model="config.must" /></div
        ></template>
        <label class="row" v-if="configured && !adjusting"
          ><VCheck binary v-model="modelPlan" />使用模型规划 · 仅支持真实地点</label
        >
      </div>
      <div class="row">
        <VText
          unstyled
          v-model="text"
          aria-label="旅行需求"
          placeholder="说说目的地，或想调整的安排…"
          rows="2"
          required
          :readonly="!!note"
          @keydown.enter.exact="
            (e) => {
              if (!e.isComposing && text.trim() && !loading) {
                e.preventDefault()
                run()
              }
            }
          "
        />
        <VButton type="button" class="outline" v-if="loading" @click="clear">停止</VButton>
        <VButton
          v-else
          class="primary"
          :disabled="!text.trim() || saving"
          :aria-label="error ? '重试' : '发送'"
          ><ArrowRight
        /></VButton>
      </div>
    </form>
  </section>
</template>
<style scoped>
.dialogue {
  height: 100dvh;
  display: flex;
  flex-direction: column;
  max-width: 1280px;
  margin: auto;
  padding: 0 22px max(18px, env(safe-area-inset-bottom));
}
header {
  min-height: 66px;
}
.chatBody {
  flex: 1;
  overflow: auto;
  display: grid;
  align-content: center;
  width: min(100%, 760px);
  margin: auto;
  padding: 20px 0;
  gap: 30px;
}
.chatBody.withResult {
  align-content: start;
  grid-template-columns: 1fr 1.2fr;
  width: 100%;
}
.chatBody > div {
  align-self: start;
  min-width: 0;
}
.chatBody h1 {
  font-size: clamp(26px, 3vw, 38px);
  margin: 8px 0 16px;
}
.bubble {
  justify-self: end;
  background: #eef4f9;
  padding: 16px 22px;
  border-radius: 22px 22px 4px 22px;
  white-space: pre-wrap;
}
.askBox {
  width: min(100%, 760px);
  margin: 0 auto;
  gap: 4px;
  box-shadow: 0 8px 36px #1734590f;
  border: 1px solid #dbe3e9;
  border-radius: 26px;
  padding: 6px 16px 12px;
}
.askBox textarea {
  field-sizing: content;
  min-height: 44px;
  max-height: 16vh;
  border: 0;
  resize: none;
  flex: 1;
  min-width: 0;
}
.askBox .primary {
  border-radius: 50%;
  width: 46px;
  height: 46px;
  padding: 0;
  background: #15191e;
}
.specs {
  max-height: 32dvh;
  overflow: auto;
}
@media (max-width: 800px) {
  .chatBody.withResult {
    grid-template-columns: minmax(0, 1fr);
  }
  .dialogue {
    padding-inline: 14px;
  }
  .askBox {
    padding: 4px 12px 10px;
  }
  .askBox .text {
    max-width: 100%;
    font-size: 13px;
  }
  .chatBody {
    gap: 12px;
  }
  .chatBody.withResult {
    padding: 8px 0;
  }
  .review :deep(.change) {
    padding: 14px;
    gap: 8px;
  }
  .review :deep(.change .thumb) {
    height: 46px;
  }
}
</style>
