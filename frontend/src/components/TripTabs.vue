<script setup lang="ts">
import { Map, BookOpen } from 'lucide-vue-next'
defineProps<{ trip: string; day: string; book?: boolean }>()
</script>
<template>
  <div class="tripTabs row">
    <RouterLink :class="{ active: !book }" :to="'/trips/' + trip + '?day=' + day"
      ><Map aria-hidden="true" />行程</RouterLink
    ><RouterLink :class="{ active: book }" :to="'/journals/' + trip + '?day=' + day"
      ><BookOpen aria-hidden="true" />手帐</RouterLink
    >
  </div>
</template>
<style scoped>
.tripTabs a {
  width: auto;
  min-width: 64px;
  gap: 6px;
}
.tripTabs svg {
  width: 18px;
}
@media (max-width: 480px) {
  .tripTabs a {
    min-width: 46px;
  }
  .tripTabs svg {
    display: none;
  }
}
</style>
