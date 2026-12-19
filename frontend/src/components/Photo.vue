<script setup lang="ts">
import { ref, watch } from 'vue'
import { src } from '../repository'
const props = defineProps<{ name: string; alt?: string; hero?: boolean }>()
const url = ref('')
watch(
  () => props.name,
  async (n) => {
    const path = await src(n === 'girl' ? 'guide' : n)
    if (props.name === n) url.value = path
  },
  { immediate: true },
)
</script>
<template>
  <img
    :src="url || undefined"
    :alt="alt || ''"
    :fetchpriority="hero ? 'high' : 'auto'"
    :loading="hero ? 'eager' : 'lazy'"
    @error="url = '/fallback.svg'"
  />
</template>
