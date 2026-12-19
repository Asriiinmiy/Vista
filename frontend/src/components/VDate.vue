<script setup lang="ts">
import { computed } from 'vue'
import DatePicker from 'primevue/datepicker'
import { CalendarDays, Clock3 } from 'lucide-vue-next'
import { usePopup } from '../controls'
const props = defineProps<{
  type: 'date' | 'time' | 'datetime-local'
  modelValue?: string
  value?: string
  min?: string
  max?: string
  ariaLabel?: string
  required?: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [value: string]; change: [value: string] }>()
const { control, host, position } = usePopup()
const onlyTime = computed(() => props.type === 'time')
const withTime = computed(() => props.type !== 'date')
function parse(v?: string) {
  if (!v) return undefined
  const d = new Date(onlyTime.value ? '2000-01-01T' + v : v.length === 10 ? v + 'T00:00' : v)
  return Number.isFinite(d.valueOf()) ? d : undefined
}
// PrimeVue's time parser may ignore typed 24-hour values without an AM/PM suffix.
function typed(event: Event) {
  const input = event.target as HTMLInputElement
  const raw = input.value.trim().replace(' ', 'T')
  const value = parse(raw)
  const valid =
    value &&
    (onlyTime.value
      ? /^([01]\d|2[0-3]):[0-5]\d$/.test(raw)
      : value.getDate() === Number(raw.slice(8, 10)) && raw.length === (withTime.value ? 16 : 10))
  const inRange = (!props.min || raw >= props.min) && (!props.max || raw <= props.max)
  input.setCustomValidity(raw && (!valid || !inRange) ? '请填写有效的日期或时间' : '')
  if (valid && inRange && withTime.value) update(value)
}
const number = (n: number) => String(n).padStart(2, '0')
function update(val: Date | Array<Date | null> | null | undefined) {
  if (Array.isArray(val)) return
  control.value?.$el.querySelector('input')?.setCustomValidity('')
  let v = ''
  if (val) {
    const day = val.getFullYear() + '-' + number(val.getMonth() + 1) + '-' + number(val.getDate())
    const time = number(val.getHours()) + ':' + number(val.getMinutes())
    v = onlyTime.value ? time : withTime.value ? day + 'T' + time : day
  }
  emit('update:modelValue', v)
  emit('change', v)
}
</script>
<template>
  <DatePicker
    ref="control"
    class="vistaDate"
    :class="{ clockField: onlyTime }"
    :aria-label="ariaLabel"
    :model-value="parse(modelValue ?? value)"
    @input="typed"
    @update:model-value="update"
    :required="required"
    :min-date="parse(min)"
    :max-date="parse(max)"
    :time-only="onlyTime"
    :show-time="withTime"
    hour-format="24"
    date-format="yy-mm-dd"
    :placeholder="onlyTime ? '时:分' : withTime ? '选择日期和时间' : '选择日期'"
    show-icon
    icon-display="input"
    :append-to="host || 'body'"
    @show="position"
    panel-class="vistaCalendar"
    :show-button-bar="!onlyTime"
    :show-clear="!required && onlyTime"
  >
    <template #inputicon="{ clickCallback }"
      ><component :is="onlyTime ? Clock3 : CalendarDays" @click="clickCallback" aria-hidden="true"
    /></template>
  </DatePicker>
</template>
