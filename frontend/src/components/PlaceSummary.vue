<script setup lang="ts">
import { computed } from 'vue'
import { useStore } from '../store'
import { ago } from '../clock'
import { ChevronRight } from 'lucide-vue-next'
const props = defineProps<{ id: string }>(),
  s = useStore()
const p = computed(() => s.place(props.id)),
  o = computed(() => s.feed(props.id)[0])
</script>
<template>
  <RouterLink class="line" :to="'/places/' + id"
    ><Photo class="thumb" :name="p.photo" />
    <div class="grow">
      <b>{{ p.name }}</b>
      <template v-if="o">
        <small>{{ s.spot(id, o.spot) }} · {{ ago(o.observedAt, s.now) }}</small>
        <span class="excerpt"
          ><span
            v-for="(part, i) in (o.text || Object.values(o.fields).join('，')).split(/(?<=[，。！？])/u)"
            :key="i"
            :class="{ phrase: part.length <= 9 }"
            >{{ part }}</span
          ></span
        >
      </template>
      <template v-else>
        <span class="excerpt">风景还在路上～</span>
        <small>近 3 小时还没有新的现场分享</small>
      </template>
    </div>
    <ChevronRight
  /></RouterLink>
</template>
<style scoped>
small {
  display: block;
}
.phrase {
  white-space: nowrap;
}
.excerpt {
  margin-top: 3px;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
  text-wrap: balance;
  font-size: 14px;
  line-height: 1.6;
}
</style>
