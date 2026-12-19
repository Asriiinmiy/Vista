<script setup lang="ts">
import { ref } from 'vue'
import { MapPin, ChevronRight } from 'lucide-vue-next'
import { useStore } from '../store'
import PlacePicker from './PlacePicker.vue'
const id = defineModel<string | undefined>()
const props = defineProps<{ label?: string; clearable?: boolean }>()
const emit = defineEmits<{ change: [value: string] }>()
const open = ref(false),
  s = useStore()
function choose(v: string) {
  id.value = v
  open.value = false
  emit('change', v)
}
</script>
<template>
  <div>
    <VButton type="button" class="line" :aria-expanded="open" @click="open = !open"
      ><MapPin />{{ s.place(id || '')?.name || props.label || '选择地点' }}<ChevronRight
    /></VButton>
    <template v-if="open"
      ><VButton type="button" v-if="clearable" class="text" @click="choose('')">取消关联</VButton
      ><PlacePicker :value="id" @pick="choose($event.id)"
    /></template>
  </div>
</template>
