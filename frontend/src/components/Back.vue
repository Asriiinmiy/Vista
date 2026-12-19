<script setup lang="ts">
import { ChevronLeft } from 'lucide-vue-next'
import { onBeforeUnmount, ref } from 'vue'
import { useRouter, useRoute } from 'vue-router'
defineProps<{ to: string; mobileOnly?: boolean }>()
const router = useRouter(),
  route = useRoute()
const screen = matchMedia('(max-width: 860px)')
const mobile = ref(screen.matches)
const resize = () => (mobile.value = screen.matches)
screen.addEventListener('change', resize)
onBeforeUnmount(() => screen.removeEventListener('change', resize))
</script>
<template>
  <Teleport
    to="#mobileBack"
    :disabled="!mobile || route.path.startsWith('/assistant') || route.path.startsWith('/trips/')"
  >
    <VButton
      v-if="mobile || !mobileOnly"
      class="back"
      aria-label="返回"
      @click="router.options.history.state.back ? router.back() : router.replace(to)"
    >
      <ChevronLeft aria-hidden="true" /><span>返回</span>
    </VButton>
  </Teleport>
</template>
