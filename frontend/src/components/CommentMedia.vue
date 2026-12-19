<script setup lang="ts">
import { ref, onUnmounted, onMounted } from 'vue'
import { commentBlob } from '../api'
import { blobOp } from '../repository'
import Sheet from './Sheet.vue'
const props = defineProps<{ item: { id: string; medium?: string; local?: string }; review?: boolean }>()
const url = ref(''),
  error = ref(false),
  open = ref(false),
  box = ref<HTMLElement>()
let active = true,
  observer: IntersectionObserver | undefined
async function read() {
  error.value = false
  try {
    const blob = props.item.local
      ? await blobOp(props.item.local)
      : await commentBlob(props.item.id, props.review)
    if (active) url.value = URL.createObjectURL(blob)
  } catch {
    error.value = true
  }
}
onMounted(() => {
  observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        observer?.disconnect()
        void read()
      }
    },
    { rootMargin: '160px' },
  )
  observer.observe(box.value!)
})
onUnmounted(() => {
  active = false
  observer?.disconnect()
  URL.revokeObjectURL(url.value)
})
</script>
<template>
  <div ref="box" class="remarkFile">
    <VButton v-if="error" class="text" @click="read">附件无法显示，重试</VButton>
    <small v-else-if="!url">读取附件中…</small>
    <video
      v-else-if="item.medium === 'video'"
      :src="url"
      controls
      playsinline
      preload="metadata"
      aria-label="评论视频"
    />
    <VButton v-else aria-label="放大评论图片" @click="open = true"
      ><img :src="url" alt="评论图片"
    /></VButton>
    <Sheet v-if="open" title="评论图片" @close="open = false"
      ><img
        :src="url"
        alt="放大后的评论图片"
        style="max-height: 72dvh; width: 100%; object-fit: contain"
    /></Sheet>
  </div>
</template>
<style scoped>
.remarkFile {
  margin-top: 8px;
  min-height: 40px;
}
.remarkFile video,
.remarkFile img {
  display: block;
  max-width: 100%;
  max-height: 270px;
  border-radius: 12px;
}
.remarkFile video {
  width: min(100%, 380px);
  background: #171b21;
}
.remarkFile button {
  max-width: 100%;
  padding: 0;
}
.remarkFile img {
  width: 170px;
  object-fit: cover;
}
</style>
