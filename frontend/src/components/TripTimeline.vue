<script setup lang="ts">
import { computed } from 'vue'
import {
  Radio,
  BookOpen,
  MapPin,
  TrainFront,
  Plane,
  BedDouble,
  LockKeyhole,
  ChevronDown,
  ChevronUp,
  Clock3,
  ChevronRight,
} from 'lucide-vue-next'
import { distance as routeDistance } from '../useRouteChoices'
import type { Stage } from '../routing'
import type { TripItem, Trip } from '../model'
import { useStore } from '../store'
import { ride, hotel, dayItems, conflicts } from '../travel'
import { ago, fmt, date, plus, distance } from '../clock'
const props = defineProps<{
  trip: Trip
  day: string
  selected?: string
  edit: boolean
  stages?: Stage[]
}>()
const emit = defineEmits<{
  focus: [id: string]
  route: [id: string]
  pick: [i: TripItem]
  move: [i: TripItem, other: TripItem]
  day: [d: string]
}>()
import { useJournal } from '../journal'
const j = useJournal()
const linked = (i: TripItem) =>
  j.entries.find((e) => e.tripId === props.trip.id && e.tripItemId === i.id)
const context = (id: string) => {
  const o = s.feed(id)[0]
  return o ? s.spot(id, o.spot) + ' · ' + ago(o.observedAt, s.now) + '　' + o.text : '查看景区近况'
}
const s = useStore(),
  list = computed(() =>
    dayItems(props.trip, props.day).sort((a, b) => (time(a) ?? Infinity) - (time(b) ?? Infinity)),
  )
const linkedRoute = computed(() => new Map(props.stages?.map((r) => [r.item.id, r])))
const checkout = (i: TripItem) => hotel(i) && i.date !== props.day
const time = (i: TripItem) => (checkout(i) ? i.end : i.start)
function adjacent(i: TripItem, n: number) {
  const items = list.value.filter((a) => !a.locked && !checkout(a) && !!a.start === !!i.start)
  return items[items.indexOf(i) + n]
}
</script>
<template>
  <div class="timeline">
    <template v-for="(i, index) in list" :key="i.id">
      <small v-if="!time(i) && (!index || time(list[index - 1]))" class="line">时间待定</small>
      <VButton
        v-if="linkedRoute.get(i.id)?.leg && !checkout(i)"
        class="segment"
        @click="emit('route', i.id)"
        >{{ linkedRoute.get(i.id)?.leg?.mode }} ·
        {{ linkedRoute.get(i.id)?.road ? routeDistance(linkedRoute.get(i.id)!.road!.meters) + ' · ' : ''
        }}{{
          linkedRoute.get(i.id)?.minutes != null ? linkedRoute.get(i.id)?.minutes + ' 分钟' : '设置用时'
        }}{{
          linkedRoute.get(i.id)?.road?.fare != null ? ' · 约 ¥' + linkedRoute.get(i.id)!.road!.fare : ''
        }}<ChevronRight
      /></VButton>
      <div
        class="stop"
        @click="emit('focus', i.id)"
        :id="'item-' + i.id"
        :class="{ picked: selected === i.id }"
      >
        <VButton class="time" :aria-label="'定位 ' + i.name" @click.stop="emit('focus', i.id)"
          ><Photo v-if="i.place" class="thumb" :name="s.place(i.place)?.photo" /><b>{{
            time(i) ? fmt(time(i)!, 'HH:mm', checkout(i) ? i.toZone : i.zone) : '待定'
          }}</b></VButton
        >
        <div class="stem">
          <component
            :is="
              hotel(i)
                ? BedDouble
                : i.kind === '飞机'
                  ? Plane
                  : ride(i)
                    ? TrainFront
                    : i.place
                      ? MapPin
                      : Clock3
            "
          />
        </div>
        <div class="node">
          <VButton class="nodeTitle" @click="emit('pick', i)">
            <strong
              >{{
                stages?.findIndex((v) => v.item.id === i.id)! >= 0
                  ? stages!.findIndex((v) => v.item.id === i.id) + 1 + '. '
                  : ''
              }}{{ checkout(i) ? '退房 · ' : hotel(i) ? '入住 · ' : ''
              }}{{ ride(i) && i.code ? i.code + ' ' : '' }}{{ i.name }}</strong
            ><LockKeyhole v-if="i.locked" /><ChevronRight />
          </VButton>
          <p v-if="i.note" class="truncate">{{ i.note }}</p>
          <small v-if="i.status === '已取消'" class="warning">已取消</small>
          <template v-else>
            <p
              v-if="
                ride(i) &&
                i.from &&
                !(i.name.includes(i.from) && i.to && i.name.includes(i.to.replace(/站$/, '')))
              "
            >
              {{ i.from }} → {{ i.to }}
            </p>
            <small v-if="i.end && !hotel(i)"
              >{{
                date(i.end, i.toZone) === plus(i.date, 1)
                  ? '次日 '
                  : date(i.end, i.toZone) !== i.date
                    ? fmt(i.end, 'M/d ', i.toZone)
                    : ''
              }}{{ fmt(i.end, 'HH:mm', i.toZone) }} {{ ride(i) ? '抵达' : '结束' }}
              {{ i.zone !== i.toZone ? i.zone + ' → ' + i.toZone : '' }}</small
            >
            <VButton
              v-if="hotel(i) && i.end"
              class="text"
              @click="emit('day', checkout(i) ? i.date : date(i.end, i.toZone))"
            >
              {{ distance(i.date, date(i.end, i.toZone)) }} 晚 ·
              {{ checkout(i) ? '查看入住' : fmt(i.end, 'M/d HH:mm', i.toZone) + ' 退房' }}
              <ChevronRight aria-hidden="true" />
            </VButton>
            <RouterLink v-if="i.place" class="truncate observationLink" :to="'/places/' + i.place"
              ><Radio aria-hidden="true" /> {{ context(i.place) }}</RouterLink
            >
            <template v-for="stage in [linkedRoute.get(i.id)]" :key="stage?.item.id">
              <small
                class="roadHint"
                v-if="stage?.leg && stage.minutes != null && !checkout(i)"
                :class="{ warning: (stage.slack ?? 0) < 0 }"
              >
                {{ stage.leg.mode }} {{ stage.minutes }} 分钟{{
                  stage.leg.buffer ? ' · 预留 ' + stage.leg.buffer + ' 分钟' : ''
                }}
                {{
                  stage.arrival
                    ? ' · 预计 ' +
                      fmt(
                        stage.arrival,
                        date(stage.arrival, i.zone) === day ? 'HH:mm' : 'M/d HH:mm',
                        i.zone,
                      ) +
                      ' 到'
                    : ' · 到达待定'
                }}
                {{ stage.slack != null && stage.slack < 0 ? ' · 晚 ' + -stage.slack + ' 分钟' : '' }}
              </small>
            </template>
            <p v-if="conflicts(i, trip.items)" class="warning">时间重叠</p></template
          >
          <RouterLink v-if="linked(i)" class="text memoryMark" :to="j.url(linked(i)!)"
            ><BookOpen />查看手帐</RouterLink
          >
          <div
            v-if="
              edit &&
              !checkout(i) &&
              !i.locked &&
              [-1, 1].some((n) => adjacent(i, n) && !adjacent(i, n).locked)
            "
            class="order"
          >
            <VButton
              v-for="n in [-1, 1]"
              :key="n"
              :disabled="!adjacent(i, n) || adjacent(i, n)?.locked"
              :aria-label="n === 1 ? '下移' : '上移'"
              @click="emit('move', i, adjacent(i, n))"
            >
              <component :is="n === 1 ? ChevronDown : ChevronUp" />
            </VButton>
          </div>
        </div></div
    ></template>
    <p v-if="!list.length" class="empty">
      {{ edit ? '这一天留白，想去哪儿就去哪儿。' : '这一天还没有共享的安排。' }}
    </p>
  </div>
</template>
