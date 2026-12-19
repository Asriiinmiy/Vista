<script setup lang="ts">
import { ref, watch } from 'vue'
import { journalBlob } from '../repository'
import { useStore } from '../store'
const emit = defineEmits<{ unavailable: [] }>()

const props = defineProps<{ name: string; alt?: string }>()
const s = useStore(),
  path = ref(''),
  failed = ref(false)
watch(failed, (v) => {
  if (v) emit('unavailable')
})
watch(
  () => [s.me.id, props.name],
  async ([owner, name], _, cleanup) => {
    let object = '',
      stale = false
    cleanup(() => {
      stale = true
      if (object) URL.revokeObjectURL(object)
    })
    path.value = ''
    failed.value = false
    if (!name) return
    if (!name.startsWith('private:')) {
      if (/^[a-z]+$/.test(name)) path.value = '/p/' + name + '.webp'
      return
    }
    try {
      const blob = await journalBlob(owner, name)
      if (!stale) path.value = object = URL.createObjectURL(blob)
    } catch {
      if (!stale) failed.value = true
    }
  },
  { immediate: true },
)
</script>
<template>
  <span v-if="failed" class="warning">照片无法读取</span
  ><img v-else :src="path || undefined" :alt="alt || '手帐照片'" @error="failed = true" />
</template>
