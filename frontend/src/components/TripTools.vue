<script setup lang="ts">
import { ref, computed } from 'vue'
import { Archive, MapPinned, CalendarPlus, Download, ArchiveRestore } from 'lucide-vue-next'
import { useStore } from '../store'
import { ask } from '../confirm'
import { request } from '../api'
import { fmt } from '../clock'
import { calendar, itinerary, download } from '../exports'
import { ordered } from '../travel'
import Sheet from './Sheet.vue'
import MapRoute from './MapRoute.vue'
import type { Trip } from '../model'
const props = defineProps<{ trip: Trip }>()
const s = useStore(),
  open = ref(false),
  alarms = ref(false),
  day = ref('')
const items = computed(() =>
  props.trip.days.flatMap((d) =>
    ordered(props.trip.items.filter((i) => i.date === d.date && i.status !== '已取消')),
  ),
)
const points = computed(() =>
  items.value
    .filter((i) => i.place && (!day.value || i.date === day.value))
    .map((i) => s.place(i.place!))
    .filter(Boolean),
)
const link = ref(''),
  busy = ref(false),
  copied = ref(false)
async function subscription(create: boolean) {
  if (
    !(await ask(
      create
        ? '任何持有链接的人都能读取本行程的日期、时间、景点和安排类型。链接有效期 90 天，重新生成会立即废止旧链接。'
        : '停用后无法再通过链接读取，已导入的副本由日历客户端管理。',
      create ? '生成私密链接' : '停用订阅',
    ))
  )
    return
  busy.value = true
  try {
    const endpoint = '/me/trips/' + props.trip.id + '/calendar'
    if (create) {
      const data = await request<{ token: string }>(endpoint + '?alarms=' + alarms.value, 'POST')
      link.value = location.origin + '/api/v1/calendar/' + data.token + '.ics'
      copied.value = false
    } else {
      await request(endpoint, 'DELETE')
      link.value = ''
    }
    await s.refresh()
  } catch (e) {
    s.writeError = (e as Error).message
  } finally {
    busy.value = false
  }
}
async function copy() {
  try {
    await navigator.clipboard.writeText(link.value)
    copied.value = true
  } catch {
    s.writeError = '请选中订阅地址手动复制。'
  }
}
function close() {
  open.value = false
  link.value = ''
}
async function archive() {
  const active = !props.trip.archived
  if (await s.markTrip(props.trip.id, '', active)) {
    close()
    s.say(active ? '已收进行程归档' : '已移回我的旅行')
  }
}
function save(ics: boolean) {
  const text = ics
    ? calendar(props.trip, items.value, s.me.id, alarms.value)
    : itinerary(props.trip, items.value)
  download(
    props.trip.name + (ics ? '.ics' : '.txt'),
    new Blob([text], { type: ics ? 'text/calendar;charset=utf-8' : 'text/plain;charset=utf-8' }),
  )
}
</script>
<template>
  <VButton class="icon" title="路线与导出" aria-label="路线与导出" @click="open = true"
    ><MapPinned
  /></VButton>
  <Sheet v-if="open" title="路线与导出" @close="close">
    <div class="stack">
      <VSelect
        ariaLabel="路线日期"
        v-model="day"
        :choices="[{ id: '', name: '整趟旅行' }, ...trip.days.map((d) => d.date)]"
      />
      <MapRoute :places="points" />
      <h3>导出整趟旅行</h3>
      <small
        >文件包含安排名称和时间，不含订单、座位和私人备注。日历中待定时间按全天显示，缺少结束时间时预留一小时。</small
      >
      <label class="row"><VCheck v-model="alarms" binary />日历包含我的提醒</label>
      <div class="row flow">
        <VButton class="soft" :disabled="!items.length" @click="save(true)"
          ><CalendarPlus />导出日历</VButton
        ><VButton class="outline" @click="save(false)"><Download />行程单</VButton>
      </div>
      <small>将 ICS 文件导入系统日历。后续变更需重新导入。</small>
      <template v-if="s.online && trip.owner === s.me.id">
        <h3>订阅行程更新</h3>
        <small
          >订阅仅包含类别、景点、时间及生成时选择的提醒。刷新频率由日历决定。本地地址仅限本机可访问的日历应用。</small
        >
        <small v-if="trip.subscription"
          >订阅有效至 {{ fmt(trip.subscription, 'yyyy/MM/dd HH:mm') }}</small
        >
        <div v-if="link" class="stack">
          <label>订阅地址 · 仅显示一次<VInput :model-value="link" readonly /></label
          ><VButton class="outline" @click="copy">{{ copied ? '已复制' : '复制链接' }}</VButton>
        </div>
        <div class="row flow">
          <VButton class="soft" :disabled="busy" @click="subscription(true)">{{
            trip.subscription ? '重置链接' : '创建订阅'
          }}</VButton><VButton
            class="text"
            v-if="trip.subscription"
            :disabled="busy"
            @click="subscription(false)"
            >停用订阅</VButton
          >
        </div>
      </template>
      <VButton class="line" @click="archive"
        ><ArchiveRestore v-if="trip.archived" /><Archive v-else />{{
          trip.archived ? '取消归档' : '归档行程'
        }}</VButton
      >
      <small>只更改你的行程列表，不影响提醒和组员。</small>
    </div>
  </Sheet>
</template>
