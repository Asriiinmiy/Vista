<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { ChevronLeft, ChevronRight, X } from 'lucide-vue-next'
import JournalPhoto from './JournalPhoto.vue'
import { useSwipe } from '../swipe'

const props = defineProps<{
  images: string[]
  alt: string
  viewer?: boolean
  journal?: boolean
  captions?: string[]
  observation?: boolean
  hintKey?: string
}>()
const position = defineModel<number>({ default: 0 })
const emit = defineEmits<{ expand: []; close: [] }>()
const root = ref<HTMLElement>()
const total = computed(() => props.images.length)
const multiple = computed(() => total.value > 1)
const illustrative = (i: number) => props.observation && !props.images[i].includes(':')
function description(i: number) {
  const label = illustrative(i) ? '景点示意图' : props.captions?.[i] || props.alt
  return multiple.value ? label + '，第 ' + (i + 1) + ' 张，共 ' + total.value + ' 张' : label
}
const wrap = (i: number) => (i + total.value) % total.value
// Keep the current frame in place until the incoming file is ready.
const shown = ref(position.value),
  ready = ref(new Set<number>()),
  counting = ref(false)
const frames = computed(() =>
  [...new Set([shown.value, position.value, wrap(shown.value + 1), wrap(shown.value - 1)])].sort(
    (a, b) => a - b,
  ),
)
let timer = 0
function indicate() {
  if (!multiple.value) return
  counting.value = true
  clearTimeout(timer)
  timer = window.setTimeout(() => (counting.value = false), 1300)
}
function loaded(i: number) {
  if (i === 0 && !ready.value.has(i) && props.hintKey && multiple.value && !props.viewer) {
    const key = 'Vista:gallery:' + props.hintKey
    try {
      if (!sessionStorage.getItem(key)) {
        indicate()
        sessionStorage.setItem(key, '1')
      }
    } catch {
      indicate()
    }
  }
  ready.value.add(i)
  if (i === position.value) shown.value = i
}
watch(position, (i) => {
  if (ready.value.has(i)) shown.value = i
  indicate()
})
watch(shown, indicate)
watch(frames, (ids) => {
  for (const i of ready.value) if (!ids.includes(i)) ready.value.delete(i)
})
function step(delta: number) {
  if (multiple.value) position.value = wrap(position.value + delta)
}
const swipe = useSwipe(step)
function tap(event: MouseEvent) {
  if (swipe.draggedClick(event)) return
  if (!props.viewer) emit('expand')
  else if (!multiple.value) emit('close')
  else if (counting.value) {
    clearTimeout(timer)
    counting.value = false
  } else indicate()
}
onMounted(() => {
  if (root.value instanceof HTMLDialogElement) {
    root.value.showModal()
    if (!props.hintKey) indicate()
  }
})
onBeforeUnmount(() => {
  clearTimeout(timer)
  if (root.value instanceof HTMLDialogElement) root.value.close()
})
</script>
<template>
  <component
    :is="viewer ? 'dialog' : 'section'"
    ref="root"
    :class="['gallery', { zoomView: viewer, controlsVisible: counting }]"
    :aria-label="description(shown)"
    @cancel.prevent="emit('close')"
    @keydown.left.prevent="step(-1)"
    @keydown.right.prevent="step(1)"
  >
    <VButton
      type="button"
      class="canvas"
      :aria-label="viewer ? (multiple ? '显示或隐藏切换控件' : '收起图片') : '放大图片'"
      @pointerdown="swipe.down"
      @pointerup="swipe.up"
      @pointercancel="swipe.cancel"
      @lostpointercapture="swipe.cancel"
      @click="tap"
    >
      <span
        v-for="i in frames"
        :key="images[i] + i"
        class="frame"
        :class="{ current: i === shown }"
        :aria-hidden="i !== shown"
      >
        <JournalPhoto
          v-if="journal"
          @unavailable="loaded(i)"
          :name="images[i]"
          :alt="description(i)"
          @load="loaded(i)"
          @error="loaded(i)"
        />
        <Photo
          v-else
          :name="images[i]"
          :alt="description(i)"
          hero
          @load="loaded(i)"
          @error="loaded(i)"
        />
      </span>
    </VButton>
    <template v-if="multiple">
      <span data-kind="dark" data-pill class="glass counter" :class="{ counting }" aria-hidden="true"
        >{{ shown + 1 }} / {{ total }}</span
      >
      <span class="visuallyHidden" aria-live="polite" aria-atomic="true"
        >第 {{ shown + 1 }} 张，共 {{ total }} 张</span
      >
      <VButton data-kind="dark" data-pill class="glass turn prev" aria-label="上一张" @click="step(-1)"
        ><ChevronLeft
      /></VButton>
      <VButton
        data-kind="dark"
        data-pill
        class="glass turn nextImage"
        aria-label="下一张"
        @click="step(1)"
        ><ChevronRight
      /></VButton>
    </template>
    <template v-if="viewer">
      <VButton
        data-kind="dark"
        data-pill
        class="glass closeGallery"
        aria-label="关闭图片"
        @click="emit('close')"
        ><X
      /></VButton>
      <p v-if="illustrative(shown)" class="pictureCaption">景点示意图</p>
      <p v-else-if="captions?.[shown]" class="pictureCaption">{{ captions[shown] }}</p>
    </template>
  </component>
</template>
<style scoped>
.gallery {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  border-radius: var(--radius);
  aspect-ratio: 1.25;
  background: var(--mist);
  width: 100%;
  align-self: start;
}
.gallery.zoomView {
  position: fixed;
  inset: 0;
  margin: 0;
  width: 100%;
  height: 100dvh;
  max-height: 100dvh;
  max-width: 100%;
  border-radius: 0;
  background: #0e1821;
  color: white;
  aspect-ratio: auto;
}
.zoomView::backdrop {
  background: #0e1821;
}
.gallery .canvas,
.frame,
.frame :deep(img) {
  display: block;
  width: 100%;
  height: 100%;
  padding: 0;
  border-radius: 0;
}
.gallery .canvas {
  cursor: zoom-in;
  position: relative;
  touch-action: pan-y pinch-zoom;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}
.gallery .canvas:active {
  transform: none;
}
.gallery .canvas:focus-visible {
  outline-offset: -5px;
  outline-color: white;
}
.zoomView .canvas {
  cursor: default;
}
.frame {
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: 0;
  filter: blur(7px);
}
.frame.current {
  opacity: 1;
  z-index: 1;
  filter: none;
  transition:
    opacity 0.4s ease-out,
    filter 0.52s cubic-bezier(0.16, 0.64, 0.31, 1);
}
.frame:not(.current) {
  visibility: hidden;
  transition:
    opacity 0.42s,
    filter 0.36s,
    visibility 0s 0.42s;
}
.frame :deep(img) {
  object-fit: cover;
}
.zoomView .frame :deep(img) {
  background: none;
  object-fit: contain;
}
.zoomView .frame {
  display: grid;
  place-items: center;
}
.counter,
.gallery .turn,
.closeGallery {
  position: absolute;
  z-index: 2;
}
.counter {
  right: 14px;
  top: 14px;
  padding: 3px 10px;
  font: 500 13px/1.55 system-ui;
  font-variant-numeric: tabular-nums;
  border-radius: 20px;
  pointer-events: none;
  transition: opacity 0.22s;
  opacity: 0;
}
.counter.counting {
  opacity: 1;
}
.turn,
.closeGallery {
  width: 44px;
  height: 44px;
  border-radius: 50%;
}
.turn {
  top: calc(50% - 22px);
  opacity: 0;
  transition:
    opacity 0.2s,
    background 0.2s;
}
.turn.prev {
  left: 10px;
}
.turn.nextImage {
  right: 10px;
}
.gallery.zoomView .turn,
.gallery:focus-within .turn {
  opacity: 1;
}
.closeGallery {
  left: 12px;
  top: max(12px, env(safe-area-inset-top));
}
.zoomView .counter {
  top: max(20px, calc(env(safe-area-inset-top) + 8px));
}
.pictureCaption {
  position: absolute;
  bottom: 0;
  width: 100%;
  max-height: 24%;
  overflow: auto;
  z-index: 2;
  text-align: center;
  color: white;
  background: #0e1821bd;
  padding: 14px 18px max(18px, env(safe-area-inset-bottom));
}
@media (hover: hover) {
  .gallery:hover .turn {
    opacity: 1;
  }
}
@media (hover: none) {
  .gallery:not(.zoomView) .turn:not(:focus-visible),
  .gallery.zoomView:not(.controlsVisible) .turn:not(:focus-visible) {
    opacity: 0;
    pointer-events: none;
  }
}
@media (max-width: 860px) {
  .gallery:not(.zoomView) {
    aspect-ratio: 1.32;
  }
}
@media (prefers-reduced-motion: reduce) {
  .frame:not(.current) {
    filter: none;
  }
}
</style>
