<script setup lang="ts">
import { ref, computed } from 'vue'
import { ChevronLeft, ChevronRight } from 'lucide-vue-next'
import { distance, plus, instant, fmt } from '../clock'
import { useStore } from '../store'
const props = defineProps<{ start?: string; end?: string }>()
const emit = defineEmits<{ range: [start: string, end: string, count: number] }>()
const first = ref(props.start || ''),
  last = ref(props.end || '')
const month = ref((first.value || useStore().today).slice(0, 7) + '-01')
const count = computed(() => (first.value ? distance(first.value, last.value || first.value) + 1 : 0))
const dates = computed(() =>
  Array.from({ length: 42 }, (_, i) =>
    plus(month.value, i - ((new Date(month.value).getUTCDay() + 6) % 7)),
  ),
)
function turn(n: number) {
  month.value = plus(month.value, n < 0 ? -1 : 32).slice(0, 7) + '-01'
}
function pick(d: string) {
  if (!first.value || last.value) {
    first.value = d
    last.value = ''
  } else if (d < first.value) {
    last.value = first.value
    first.value = d
  } else last.value = d
  emit('range', first.value, last.value || first.value, count.value)
}
</script>
<template>
  <div class="range">
    <div class="row between">
      <VButton type="button" class="icon" aria-label="上月" @click="turn(-1)"><ChevronLeft /></VButton
      ><b>{{ fmt(instant(month), 'yyyy 年 M 月') }}</b
      ><VButton type="button" class="icon" aria-label="下月" @click="turn(1)"><ChevronRight /></VButton>
    </div>
    <div class="calendar">
      <small v-for="w in '一二三四五六日'" :key="w">{{ w }}</small>
      <VButton
        v-for="d in dates"
        :key="d"
        type="button"
        :aria-label="d"
        :aria-pressed="d === first || d === last"
        :class="{ dim: d.slice(0, 7) !== month.slice(0, 7), within: d > first && d < last }"
        @click="pick(d)"
        >{{ Number(d.slice(-2)) }}</VButton
      >
    </div>
    <p aria-live="polite">
      {{ first || '选择出发日期' }}{{ last && last !== first ? ' 至 ' + last : '' }}
      {{
        count > 180
          ? '最多 180 天'
          : count > 1
            ? count + ' 天 ' + (count - 1) + ' 夜'
            : first
              ? '当天往返'
              : ''
      }}
    </p>
    <small v-if="first && !last">再点一天选择返程，或直接确认当天往返</small>
  </div>
</template>
<style scoped>
.calendar {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  text-align: center;
  row-gap: 3px;
  margin: 15px 0;
}
.calendar button {
  height: 44px;
  font-weight: 550;
  border-radius: 14px;
  min-width: 0;
  padding: 0;
  font-variant-numeric: tabular-nums;
}
.dim {
  color: #778290;
}
.calendar .within {
  background: #e6f3fc;
  border-radius: 0;
  color: #17456b;
}
.calendar button[aria-pressed='true'] {
  background: #1b3347;
  color: white;
}
.range p {
  font-weight: 600;
  font-size: 14px;
}
</style>
