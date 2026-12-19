<script setup lang="ts">
import PlaceField from './PlaceField.vue'
import { computed } from 'vue'
import { LockKeyhole, ArrowDown } from 'lucide-vue-next'
import { fmt } from '../clock'
import { conflict } from '../planning'
import { useStore } from '../store'
import { departure, ride, totals } from '../travel'
import type { Trip, TripItem } from '../model'
const p = defineProps<{ trip: Trip; old?: TripItem }>()
defineEmits(['confirm', 'cancel'])
const next = defineModel<TripItem>({ required: true })
function interval(i: TripItem) {
  return i.start
    ? fmt(i.start, 'HH:mm', i.zone) + (i.end ? ' – ' + fmt(i.end, 'HH:mm', i.toZone) : '')
    : '时间待定'
}
const train = computed(
  () =>
    p.trip.items
      .filter((i) => i.date === next.value.date && ride(i) && i.status !== '已取消' && i.start! > s.now)
      .sort((a, b) => a.start! - b.start!)[0],
)
const leave = computed(
  () =>
    train.value &&
    departure(
      train.value,
      train.value.reminders.find((r) => r.user === s.me.id),
    ),
)
const duplicate = computed(() =>
  p.trip.items.some(
    (i) =>
      i.id !== p.old?.id &&
      i.place === next.value.place &&
      i.date === next.value.date &&
      i.status !== '已取消',
  ),
)
const s = useStore(),
  busy = computed(() => conflict(p.trip, p.old, next.value))
</script>
<template>
  <div class="paper stack change">
    <div class="row between">
      <h2>变更预览</h2>
      <small>{{ s.online ? '仅替换景点' : '模拟生成' }}</small>
    </div>
    <small>{{ trip.name }} · {{ next.date }}</small>
    <div v-if="old" class="row">
      <Photo v-if="old.place" class="thumb" :name="s.place(old.place).photo" />
      <div>
        <small>原安排 · {{ interval(old) }}</small>
        <h3>{{ old.name }}</h3>
      </div>
    </div>
    <ArrowDown v-if="old" />
    <div class="row">
      <Photo v-if="next.place" class="thumb" :name="s.place(next.place).photo" />
      <div>
        <small>{{ old ? '修改为' : '新增' }} · {{ interval(next) }}</small>
        <h3>{{ next.name }}</h3>
      </div>
    </div>
    <PlaceField label="调整备选地点" v-model="next.place" @change="next.name = s.place($event).name" />
    <small v-if="train"
      >{{ train.code }}　{{ leave ? fmt(leave, 'HH:mm', train.zone) + ' 出门 · ' : ''
      }}{{ fmt(train.start!, 'HH:mm', train.zone) }} 出发</small
    >
    <p v-if="duplicate" class="warning">这一天已有该地点，请换一个备选。</p>
    <p class="meta">
      路线 ·
      {{
        trip.items
          .filter((i) => i.date === next.date)
          .map((i) => (i.id === old?.id ? next.name : i.name))
          .join(' → ')
      }}
    </p>
    <p class="meta">预计费用 · {{ old?.price ? totals([old]) + ' → 待补充' : '待补充' }}，差额未知</p>
    <p class="hint">
      <LockKeyhole /> 已订交通、住宿、预约及锁定安排保持不变{{
        s.online ? '。保留原时间、备注、分享范围与提醒。' : ''
      }}
    </p>
    <p v-if="busy" class="warning">时间与现有安排冲突，请回到时间轴调整时段。</p>
    <div class="row">
      <VButton class="outline" @click="$emit('cancel')">取消</VButton
      ><VButton
        class="primary grow"
        :disabled="busy || duplicate || next.place === old?.place"
        @click="$emit('confirm')"
      >
        应用这次调整
      </VButton>
    </div>
  </div>
</template>
<style scoped>
@media (max-width: 600px) {
  .change {
    gap: 11px;
  }
  .change .hint {
    margin: 0;
    padding: 8px 10px;
  }
  .change > svg {
    margin: -5px 0 -5px 24px;
  }
  .change .thumb {
    width: 68px;
    height: 54px;
  }
}
</style>
