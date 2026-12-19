<script setup lang="ts">
import { computed, reactive } from 'vue'
import { metroMinutes } from '../routing'
const emit = defineEmits<{ apply: [minutes: number] }>()
const labels = { walk: '两端步行', wait: '候车', ride: '乘车', transfer: '换乘' }
const times = reactive<Record<keyof typeof labels, number | ''>>({
  walk: '',
  wait: '',
  ride: '',
  transfer: 0,
})
const minutes = computed(() => {
  const t = times
  if (t.walk === '' || t.wait === '' || t.ride === '' || t.transfer === '') return
  return metroMinutes({ walk: t.walk, wait: t.wait, ride: t.ride, transfer: t.transfer })
})
</script>
<template>
  <details class="metroTiming">
    <summary>分项估算地铁用时</summary>
    <small>按自己查到的时间填写，单位为分钟。应用后保存总用时。</small>
    <div>
      <label v-for="(label, key) in labels" :key="key"
        >{{ label }}<VNumber v-model="times[key]" min="0" max="4320" placeholder="—"
      /></label>
    </div>
    <VButton
      class="soft"
      :disabled="!minutes || minutes > 4320"
      @click="minutes && emit('apply', minutes)"
      >{{
        minutes ? (minutes > 4320 ? '总用时超出范围' : '使用 ' + minutes + ' 分钟') : '补全四项用时'
      }}</VButton
    >
  </details>
</template>
<style scoped>
.metroTiming {
  font-size: 14px;
  color: var(--dim);
}
summary {
  cursor: pointer;
  padding-block: 12px;
  color: var(--ink);
}
.metroTiming div {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(92px, 1fr));
  gap: 8px;
  margin: 10px 0;
}
label {
  display: grid;
  gap: 5px;
  min-width: 0;
  font-size: 13px;
}
input {
  width: 100%;
  min-width: 0;
}
</style>
