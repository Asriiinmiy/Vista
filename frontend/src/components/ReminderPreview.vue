<script setup lang="ts">
import { computed } from 'vue'
import { AlarmClock } from 'lucide-vue-next'
import { useStore } from '../store'
import { date, fmt, instant, stamp, plus } from '../clock'
import { departure, ride, hotel, triggers, target } from '../travel'
import type { Reminder, TripItem } from '../model'
const i = defineModel<TripItem>({ required: true }),
  s = useStore()
const rules = computed(() => i.value.reminders.filter((r) => r.user === s.me.id))
const types = computed<Reminder['event'][]>(() =>
  ride(i.value)
    ? ['出门', '出发']
    : hotel(i.value)
      ? ['入住', '退房']
      : i.value.kind === '门票预约'
        ? ['入场', '集合']
        : ['开始'],
)
function add(event: Reminder['event']) {
  i.value.reminders.push({ user: s.me.id, event, minutes: 15, version: 0, since: s.now })
}
function change(r: Reminder, key: 'manual' | 'custom', v: string) {
  r[key] = v ? instant(v.slice(0, 10), v.slice(11), i.value.zone) : undefined
}
</script>
<template>
  <div class="stack reminders">
    <h3><AlarmClock /> 我的提醒</h3>
    <small v-if="ride(i) && !rules.some((r) => r.event === '出门')"
      >出门时间由发车时间减去到站路程及预留时间得出。未填写时可用出发前提醒。</small
    >
    <div v-for="r in rules" :key="r.event" class="stack">
      <div class="row between">
        <b>{{ r.event }}前提醒</b
        ><VButton class="text" type="button" @click="i.reminders.splice(i.reminders.indexOf(r), 1)">
          关闭
        </VButton>
      </div>
      <template v-if="r.event === '出门'">
        <div class="fields">
          <label>到站路程（分钟）<VNumber v-model="r.road" min="0" :disabled="r.manual != null" /></label
          ><label
            >提前到站（分钟）<VNumber v-model="r.buffer" min="0" :disabled="r.manual != null"
          /></label>
        </div>
        <label
          >手动出门时间（可选）<VDate
            type="datetime-local"
            :value="r.manual ? stamp(r.manual, i.zone) : ''"
            @change="change(r, 'manual', $event)"
        /></label>
        <small
          v-if="
            departure(i, r) != null &&
            [r.road, r.buffer].every((v) => v == null || typeof v === 'number')
          "
          >{{ r.manual ? '手动模式' : '发车 − 路程 − 余量' }} ·
          {{ fmt(departure(i, r)!, 'MM/dd HH:mm', i.zone) }} 出门</small
        >
        <small v-else>路程或余量不完整，请补全或关闭此项，改用出发前提醒。</small>
        <label><VCheck binary v-model="r.again" />出门时再提醒一次</label></template
      >
      <label
        >相对{{ r.event
        }}<VSelect
          :ariaLabel="'相对' + r.event"
          :model-value="r.custom != null ? -1 : r.minutes"
          :choices="[
            ...[0, 15, 30, 60, 120, 1440].map((id) => ({
              id,
              name: id === 0 ? '准时' : id === 1440 ? '前一天' : '提前 ' + id + ' 分钟',
            })),
            { id: -1, name: '自定义时刻' },
          ]"
          @change="
            (v) => {
              r.minutes = Math.max(0, Number(v))
              r.custom = v === -1 ? target(i, r) || s.now : undefined
            }
          "
      /></label>
      <VDate
        v-if="r.custom != null"
        aria-label="自定义时刻"
        type="datetime-local"
        required
        :value="stamp(r.custom, i.zone)"
        @change="change(r, 'custom', $event)"
      />
      <p v-for="at in triggers(i, r)" :key="at" :class="at <= s.now ? 'warning' : 'hint'">
        {{ date(at, i.zone) === plus(date(target(i, r)!, i.zone), -1) ? '前一天 ' : ''
        }}{{ fmt(at, 'MM/dd HH:mm', i.zone) }} 提醒{{ at <= s.now ? '已过期，请重新选择' : '' }}
      </p>
    </div>
    <div class="row flow">
      <template v-for="ev in types" :key="ev"
        ><VButton
          v-if="!rules.some((r) => r.event === ev)"
          type="button"
          class="outline"
          @click="add(ev)"
        >
          + {{ ev }}前提醒
        </VButton></template
      >
    </div>
    <small>{{
      s.online
        ? '服务运行时自动生成站内提醒，关页后可在消息中心查看。'
        : '演示版仅在页面运行时检查提醒，关页后不能保证送达。'
    }}</small>
  </div>
</template>
