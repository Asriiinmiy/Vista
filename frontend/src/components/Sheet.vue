<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { useStore } from '../store'
import { X } from 'lucide-vue-next'
const s = useStore()
defineProps<{ title: string }>()
defineEmits(['close'])
const modal = ref<HTMLDialogElement>()
onMounted(() => {
  s.writeError = ''
  modal.value?.showModal()
})
onBeforeUnmount(() => modal.value?.close())
</script>
<template>
  <dialog
    :class="{ brief: title === '请确认', mapSheet: title === '查看位置', adding: title === '添加安排' }"
    ref="modal"
    :aria-label="title"
    @cancel.prevent="$emit('close')"
    @click.self="$emit('close')"
  >
    <div class="sheet">
      <div class="row between sheetHead">
        <h2>{{ title }}</h2>
        <VButton class="icon" aria-label="关闭" @click="$emit('close')"><X /></VButton>
      </div>
      <p v-if="s.writeError" class="warning" role="alert">{{ s.writeError }}</p>
      <slot />
    </div>
  </dialog>
</template>
<style scoped>
dialog.brief {
  width: min(400px, 96vw);
  height: max-content;
  max-height: 90dvh;
  margin: auto;
  border-radius: 24px;
}
.sheetHead {
  position: sticky;
  top: 0;
  background: #fffffff5;
  backdrop-filter: blur(16px);
  z-index: 5;
  min-height: 52px;
}
dialog.mapSheet {
  width: min(1200px, 100vw);
  max-width: none;
}
@media (min-width: 801px) {
  dialog.adding {
    margin: 0 auto 0 0;
    width: clamp(370px, 32vw, 460px);
    height: 100dvh;
    max-height: none;
    border-radius: 0;
  }
}
</style>
