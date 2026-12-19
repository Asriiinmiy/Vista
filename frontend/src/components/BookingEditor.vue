<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useStore } from '../store'
import type { Trip, TripItem } from '../model'
import { date, fmt, instant, plus, distance, stamp } from '../clock'
import { ride, hotel, kinds, clone, booked, validate, item, conflicts, triggers } from '../travel'
import PlaceField from './PlaceField.vue'
import ReminderPreview from './ReminderPreview.vue'
const zones = [
  'Asia/Shanghai',
  'Asia/Tokyo',
  'Asia/Seoul',
  'Europe/Paris',
  'America/New_York',
  'America/Los_Angeles',
  'UTC',
]
const props = defineProps<{
  kind?: string
  trip: Trip
  original?: TripItem
  day: string
  readonly?: boolean
}>()
const emit = defineEmits<{ save: [value: TripItem]; remove: []; close: [] }>()
const s = useStore()
const x = ref(clone(props.original || item(props.day, props.kind)))
const start = ref(x.value.start ? fmt(x.value.start, 'HH:mm', x.value.zone) : ''),
  end = ref(x.value.end ? fmt(x.value.end, 'HH:mm', x.value.toZone) : ''),
  until = ref(x.value.end ? date(x.value.end, x.value.toZone) : x.value.date),
  cost = ref(x.value.price / 100),
  err = ref('')
const air = computed(() => x.value.kind === '飞机'),
  train = computed(() => x.value.kind === '火车'),
  pass = computed(() => x.value.kind === '门票预约')
if (!props.original && props.kind) setKind()
function setKind() {
  const k = x.value.kind,
    d = x.value.date
  x.value = item(d, k, '', { id: x.value.id })
  start.value = k === '住宿' ? '14:00' : ''
  end.value = k === '住宿' ? '12:00' : ''
  until.value = k === '住宿' ? plus(d, 1) : d
  cost.value = 0
}
watch(
  () => x.value.date,
  (d, old) => {
    if (d !== old) until.value = plus(d, Math.max(0, distance(old, until.value)))
  },
)
watch(
  () => [start.value, end.value, until.value, x.value.date, x.value.zone, x.value.toZone],
  () => {
    const i = x.value
    i.start = start.value ? instant(i.date, start.value, i.zone) : undefined
    i.end = end.value ? instant(until.value, end.value, i.toZone) : undefined
  },
)
const problem = computed(() => validate(x.value))
function save() {
  const i = x.value
  if (!props.readonly) {
    i.price = Math.round(cost.value * 100)
    if (problem.value) return (err.value = problem.value)
    if (!props.trip.days.some((d) => d.date === i.date)) return (err.value = '开始日期超出行程范围')
    if (hotel(i) && distance(i.date, until.value) > 60) return (err.value = '住宿最长 60 晚')
  }
  for (const r of i.reminders) {
    const was = props.original?.reminders.find((a) => a.user === r.user && a.event === r.event)
    const same =
      was &&
      JSON.stringify(was) === JSON.stringify(r) &&
      JSON.stringify(triggers(props.original!, was)) === JSON.stringify(triggers(i, r))
    if (same) continue
    if (
      r.user === s.me.id &&
      i.status !== '已取消' &&
      (!triggers(i, r).length || triggers(i, r).some((at) => at <= s.now || !Number.isFinite(at)))
    )
      return (err.value = '提醒时间已过或信息不完整，请调整或关闭')
    r.since = s.now
    r.version = props.trip.version + 1
  }
  emit('save', clone(i))
}
</script>
<template>
  <form class="stack editor" @submit.prevent="save">
    <template v-if="!readonly">
      <label v-if="!trip.role"
        >安排类型<VSelect v-model="x.kind" @change="setKind" ariaLabel="安排类型" :choices="kinds"
      /></label>
      <PlaceField
        v-if="x.kind === '景点' || pass"
        v-model="x.place"
        clearable
        label="关联景点"
        @change="x.name = s.place($event)?.name || ''"
      />
      <label
        >{{ hotel(x) ? '酒店或民宿名称' : ride(x) ? '行程名称' : '名称'
        }}<VInput
          unstyled
          v-model.trim="x.name"
          required
          maxlength="60"
          :placeholder="ride(x) ? '例如 云岭南 → 丽江' : '输入名称'"
      /></label>
      <template v-if="ride(x)">
        <label
          >{{ air ? '航班号' : train ? '车次' : '班次（选填）'
          }}<VInput unstyled v-model="x.code" :required="air || train"
        /></label>
        <div class="fields">
          <label
            >出发{{ air ? '机场' : train ? '车站' : '地'
            }}<VInput unstyled v-model="x.from" required /></label
          ><label
            >抵达{{ air ? '机场' : train ? '车站' : '地' }}<VInput unstyled v-model="x.to" required
          /></label>
        </div>
        <template v-if="air || train"
          ><div class="fields">
            <label>{{ air ? '两地航站楼' : '候车区' }}<VInput unstyled v-model="x.terminal" /></label
            ><label>{{ air ? '登机口' : '检票口' }}<VInput unstyled v-model="x.gate" /></label>
          </div>
          <label v-if="air">登机时间<VDate v-model="x.boarding" type="time" /></label
          ><label v-else>车厢座位 · 私密<VInput unstyled v-model="x.seat" /></label></template
      ></template>
      <label v-if="hotel(x)">住宿地址 · 私密<VInput unstyled v-model="x.address" /></label>
      <template v-if="pass"
        ><label>集合点<VInput unstyled v-model="x.meeting" /></label
        ><label
          >集合时间<VDate
            :value="x.meetAt ? stamp(x.meetAt, x.zone) : ''"
            type="datetime-local"
            @change="
              (e) => {
                const v = e
                x.meetAt = v ? instant(v.slice(0, 10), v.slice(11), x.zone) : undefined
              }
            " /></label
      ></template>
      <div class="fields">
        <label
          >{{ hotel(x) ? '入住' : ride(x) ? '出发' : '开始' }}日期<VDate
            v-model="x.date"
            type="date"
            required /></label
        ><label
          >{{ hotel(x) ? '最早入住' : ride(x) ? '出发时间' : pass ? '入场时间' : '开始时间'
          }}<VDate v-model="start" type="time" :required="booked(x)"
        /></label>
        <label
          >{{ hotel(x) ? '退房' : ride(x) ? '抵达' : '结束' }}日期<VDate
            v-model="until"
            type="date"
            :required="!!end" /></label
        ><label
          >{{ hotel(x) ? '最晚退房' : ride(x) ? '抵达时间' : '结束时间'
          }}<VDate v-model="end" type="time" :required="booked(x)"
        /></label>
      </div>
      <small v-if="hotel(x)"
        >共 {{ Math.max(0, distance(x.date, until)) }} 晚 · 按整笔费用计入预算</small
      >
      <template v-if="ride(x)"
        ><label
          >出发时区<VSelect ariaLabel="出发时区" v-model="x.zone" :choices="zones" editable /></label
        ><label
          >抵达时区<VSelect ariaLabel="抵达时区" v-model="x.toZone" :choices="zones" editable /></label
      ></template>
      <details v-if="!trip.role">
        <summary>花费与预订状态 · {{ x.status }}</summary>
        <div class="fields">
          <label>费用<VNumber v-model="cost" min="0" step="0.01" required /></label
          ><label
            >币种<VSelect
              v-model="x.currency"
              ariaLabel="币种"
              :choices="['CNY', 'USD', 'EUR', 'JPY', 'KRW']"
          /></label>
          <label
            >费用类型<VSelect
              v-model="x.costType"
              ariaLabel="费用类型"
              :choices="['预计', '实际']" /></label
          ><label
            >状态<VSelect v-model="x.status" ariaLabel="状态" :choices="['计划中', '已订', '已取消']"
          /></label>
        </div>
      </details>
      <details v-if="!trip.role">
        <summary>私人备注、锁定与分享</summary>
        <label>私人备注<VInput unstyled v-model="x.note" placeholder="请勿填写证件或订单凭证" /></label>
        <label><VCheck binary v-model="x.locked" />锁定时间 · 助手将保留此安排</label>
        <div>
          <b>分享范围</b>
          <div class="row flow">
            <label><VCheck binary v-model="x.shareTime" />公开时间</label
            ><label><VCheck binary v-model="x.sharePlace" />公开地点</label
            ><small v-if="!x.sharePlace && !x.shareTime">仅自己可见</small>
          </div>
        </div>
      </details>
      <p v-if="problem && x.name" class="warning">{{ problem }}</p>
      <p v-if="conflicts(x, trip.items)" class="warning">与现有安排时段重叠，请核对时间</p></template
    >
    <details
      v-if="x.status !== '已取消' && (!trip.role || readonly)"
      :open="readonly || !!x.reminders.length"
    >
      <summary>提醒设置</summary>
      <ReminderPreview v-model="x" />
    </details>

    <div class="saveBar">
      <p class="warning" role="alert" v-if="err">{{ err }}</p>
      <VButton class="primary">{{ readonly ? '保存个人提醒' : '保存安排' }}</VButton>
    </div>
    <div class="row between">
      <VButton type="button" class="text" @click="emit('close')">取消</VButton
      ><VButton v-if="original && !readonly" type="button" class="danger" @click="emit('remove')">
        删除安排
      </VButton>
    </div>
  </form>
</template>
