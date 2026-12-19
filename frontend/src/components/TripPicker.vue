<script setup lang="ts">
import RangeCalendar from './RangeCalendar.vue'
import { ref, computed } from 'vue'
import { useRouter } from 'vue-router'
import { useStore } from '../store'
import { item, makeTrip, clone } from '../travel'
const s = useStore(),
  router = useRouter()
const id = ref(s.context ? s.own.find((t) => !t.archived)?.id || '' : ''),
  trip = computed(() => s.own.find((t) => t.id === id.value)),
  day = ref('later'),
  name = ref(''),
  start = ref(s.today),
  count = ref(0),
  saving = ref(false)
async function go() {
  if (saving.value) return
  saving.value = true
  const t = trip.value
    ? clone(trip.value)
    : makeTrip(
        s.me.id,
        name.value.trim() ||
          (s.context
            ? s.place(s.context).city + '之旅'
            : start.value.slice(5).replace('-', '月') + '日出发'),
        start.value,
        count.value,
        s.place(s.context)?.photo || 'woods',
      )

  const d = trip.value ? day.value : t.days[0].date
  if (s.context) {
    const added = item(d === 'later' ? t.days[0].date : d, '景点', s.place(s.context).name, {
      place: s.context,
    })
    if (trip.value && d === 'later') (t.backlog ??= []).push(added)
    else t.items.push(added)
    t.version++
  }
  if (!(await s.commitTrip(t, trip.value?.version))) {
    saving.value = false
    return
  }
  s.panel = ''
  router.push('/trips/' + t.id + (d === 'later' ? '?later=1' : '?day=' + d))
  s.say(s.context ? '已加入行程' : '行程已创建')
}
</script>
<template>
  <form class="stack" @submit.prevent="go">
    <label v-if="s.context"
      >{{ s.place(s.context).name }} · 选择行程<VSelect
        v-model="id"
        @change="day = 'later'"
        ariaLabel="选择行程"
        :choices="[{ id: '', name: '新建行程' }, ...s.own]"
    /></label>
    <p v-if="trip?.items.some((i) => i.place === s.context)" class="meta">
      已经安排过这里，可再次加入。
    </p>
    <label v-if="trip"
      >选择日期<VSelect
        v-model="day"
        ariaLabel="选择日期"
        :choices="[{ id: 'later', name: '待计划' }, ...trip.days.map((d) => d.date)]"
    /></label>
    <template v-else
      ><RangeCalendar
        @range="
          (a, _b, n) => {
            start = a
            count = n
          }
        " />
      <details>
        <summary>给旅行起个名字（可选）</summary>
        <VInput aria-label="行程名称" unstyled v-model.trim="name" maxlength="40" /></details
    ></template>
    <VButton class="primary" :disabled="saving || (!trip && (!count || count > 180))">{{
      trip ? '加入行程' : '开始规划'
    }}</VButton>
  </form>
</template>
