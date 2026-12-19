<script setup lang="ts">
import RangeCalendar from './RangeCalendar.vue'
import PlaceField from './PlaceField.vue'
import { watch, reactive, ref, computed } from 'vue'
import { useRouter } from 'vue-router'
import { useStore } from '../store'
import { plus, uid } from '../clock'
const s = useStore(),
  router = useRouter(),
  error = ref('')
const f = reactive({
  name: '',
  place: s.context || 'sea',
  interest: '摄影',
  start: plus(s.today, 7),
  end: plus(s.today, 7),
  from: '各自',
  limit: 2,
  budget: 0,
  pace: '慢慢走',
  body: '',
  question: '',
  trip: '',
})
const calendar = ref(false)
const interests = ['旅行', '摄影', '徒步', '观星', '看展', '演唱会', '城市漫步']
const title = computed(
  () => f.name.trim() || (s.place(f.place).name + '，一起' + f.interest).slice(0, 40),
)
function setRange(start: string, end: string) {
  f.start = start
  f.end = end
}
const meeting = ref(''),
  custom = ref(''),
  preview = ref(false),
  busy = ref(false)
watch(
  () => f.trip,
  (id) => {
    const t = s.own.find((v) => v.id === id)
    if (!t) return
    f.place = t.items.find((i) => i.place)?.place || f.place
    f.start = t.days[0].date
    f.end = t.days.at(-1)!.date
    f.name = t.name
  },
)
watch(
  () => f.start,
  (d) => {
    if (d > f.end) f.end = d
  },
)
async function submit() {
  error.value = ''
  if (f.start < s.today) return void (error.value = '请选择今天或之后的出发日期')
  if (!f.from.trim() || f.start > f.end) return (error.value = '请填写完整，并检查日期顺序')
  if (!preview.value) {
    preview.value = true
    return
  }
  if (busy.value) return
  busy.value = true
  const id = uid(),
    owner = s.me.id
  const team = {
    ...f,
    name: title.value,
    body: [
      custom.value && '目的地补充 · ' + custom.value,
      meeting.value && '公共集合点 · ' + s.place(meeting.value).name,
      f.body.trim() || title.value,
    ]
      .filter(Boolean)
      .join('\n'),
    id,
    owner,
    budget: Math.round(f.budget * 100),
    apps: [],
    group: { members: [{ user: owner, edit: true }], chat: [], votes: {}, options: [] },
  }
  if (s.online) {
    if (!(await s.write('/teams', team))) {
      busy.value = false
      return
    }
  } else s.db.mates.unshift(team)
  router.push('/mates/' + id)
}
</script>
<template>
  <form class="stack" @submit.prevent="submit">
    <template v-if="!preview">
      <div class="coverPlace">
        <Photo :name="s.place(f.place).photo" class="scenery" />
        <div>
          <small>{{ s.place(f.place).city }}</small>
          <h2>{{ title }}</h2>
        </div>
      </div>
      <PlaceField v-model="f.place" label="目的地" />
      <VButton type="button" class="line" :aria-expanded="calendar" @click="calendar = !calendar">
        <span>同行日期</span><b>{{ f.start }}{{ f.start === f.end ? ' · 当天往返' : ' 至 ' + f.end }}</b>
      </VButton>
      <div v-if="calendar">
        <RangeCalendar :start="f.start" :end="f.end" @range="setRange" /><VButton
          class="soft"
          type="button"
          @click="calendar = false"
          >选好了</VButton
        >
      </div>
      <label v-if="s.own.length"
        >从已有行程带入日期和地点
        <VSelect
          v-model="f.trip"
          ariaLabel="关联行程"
          :choices="[{ id: '', name: '暂不关联' }, ...s.own]"
        />
        <small v-if="f.trip">只分享你勾选的时间和地点</small>
      </label>
      <div class="chips" aria-label="同行兴趣">
        <VButton
          type="button"
          v-for="interest in interests"
          :key="interest"
          :aria-pressed="f.interest === interest"
          :class="{ on: f.interest === interest }"
          @click="f.interest = interest"
          >{{ interest }}</VButton
        >
      </div>
      <div class="row between">
        <b>同行人数 · 含自己</b>
        <div class="row">
          <VButton
            type="button"
            class="icon"
            aria-label="减少人数"
            :disabled="f.limit <= 2"
            @click="f.limit--"
            >−</VButton
          >{{ f.limit
          }}<VButton
            type="button"
            class="icon"
            aria-label="增加人数"
            :disabled="f.limit >= 50"
            @click="f.limit++"
            >＋</VButton
          >
        </div>
      </div>
      <label
        >留给同行者的话<VText
          unstyled
          v-model="f.body"
          placeholder="想怎么玩？有没有特别在意的事？（选填）"
      /></label>
      <details class="stack">
        <summary>标题、集合点、节奏与预算</summary>
        <label>招募标题<VInput unstyled v-model="f.name" :placeholder="title" maxlength="40" /></label>
        <div class="fields">
          <label>出发地<VInput unstyled v-model="f.from" maxlength="60" required /></label>
          <label
            >节奏<VSelect v-model="f.pace" ariaLabel="节奏" :choices="['慢慢走', '紧凑', '随性']"
          /></label>
          <label>人均预算（元，0 表示待商量）<VNumber v-model="f.budget" min="0" required /></label>
        </div>
        <PlaceField v-model="meeting" clearable label="选择公开集合点" /><VInput
          v-model="custom"
          unstyled
          maxlength="60"
          placeholder="目的地补充（选填）"
        /><label v-if="s.online"
          >申请问题（选填）<VInput
            v-model.trim="f.question"
            maxlength="120"
            placeholder="例如，能接受几点集合？"
        /></label>
      </details> </template
    ><template v-else
      ><Photo class="snapshot" :name="s.place(f.place).photo" />
      <h2>{{ title }}</h2>
      <b>{{ s.place(f.place).name }} · {{ custom }} {{ f.start }} 至 {{ f.end }}</b>
      <p>
        {{ f.from }}出发 · {{ f.limit }}人 · {{ f.interest }} · {{ f.pace }} ·
        {{ f.budget ? '人均 ¥' + f.budget : '预算待商量' }}
      </p>
      <p v-if="meeting">公开集合点 {{ s.place(meeting).name }}</p>
      <p>{{ f.body }}</p>
      <p v-if="f.question">申请问题 · {{ f.question }}</p>
      <VButton type="button" class="text" @click="preview = false">返回修改</VButton></template
    >
    <p v-if="error" class="warning">{{ error }}</p>
    <VButton class="primary" :disabled="busy">{{ preview ? '发布招募' : '预览招募' }}</VButton>
  </form>
</template>

<style scoped>
.coverPlace {
  position: relative;
  isolation: isolate;
  min-height: 132px;
  display: flex;
  align-items: end;
  color: white;
  padding: 18px;
  border-radius: 16px;
  overflow: hidden;
}
.coverPlace .scenery,
.coverPlace:after {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  z-index: -2;
}
.coverPlace:after {
  content: '';
  background: linear-gradient(transparent, #091827ce);
  z-index: -1;
}
.coverPlace small,
.coverPlace h2 {
  color: white;
  margin: 0;
}
summary {
  padding-block: 12px;
}
</style>
