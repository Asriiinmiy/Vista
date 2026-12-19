<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { Undo2, Stamp } from 'lucide-vue-next'
import Sheet from './Sheet.vue'
const emit = defineEmits<{ close: []; insert: [file: File] }>()
const canvas = ref<HTMLCanvasElement>(),
  ink = ref('#213951'),
  word = ref('在路上'),
  brush = ref('细线'),
  count = ref(0),
  error = ref('')
const palette = ['#213951', '#417daa', '#b66344', '#d0a14c', '#5c665c']
const snapshots: ImageData[] = []
let pointer = -1
const ctx = () => canvas.value!.getContext('2d', { willReadFrequently: true })!
function snapshot() {
  const c = ctx()
  snapshots.push(c.getImageData(0, 0, 900, 660))
  if (snapshots.length > 10) snapshots.shift()
  count.value++
}
function undo() {
  const image = snapshots.pop()
  if (image) {
    ctx().putImageData(image, 0, 0)
    count.value--
  }
}
onMounted(() => {
  const c = ctx()
  c.fillStyle = '#fcfaf3'
  c.fillRect(0, 0, 900, 660)
  c.fillStyle = '#dedbd3'
  for (let y = 24; y < 660; y += 30) for (let x = 15; x < 900; x += 30) c.fillRect(x, y, 2, 2)
})
function xy(e: PointerEvent) {
  const b = canvas.value!.getBoundingClientRect()
  return [((e.clientX - b.left) * 900) / b.width, ((e.clientY - b.top) * 660) / b.height] as const
}
function start(e: PointerEvent) {
  if (pointer !== -1 || e.button !== 0) return
  snapshot()
  pointer = e.pointerId
  canvas.value!.setPointerCapture(pointer)
  const c = ctx(),
    [x, y] = xy(e)
  c.beginPath()
  c.strokeStyle = ink.value
  c.lineCap = c.lineJoin = 'round'
  c.lineWidth = brush.value === '细线' ? 5 : 16
  c.moveTo(x, y)
  c.lineTo(x + 0.1, y + 0.1)
  c.stroke()
}
function move(e: PointerEvent) {
  if (pointer !== e.pointerId) return
  const c = ctx()
  c.lineTo(...xy(e))
  c.stroke()
}
function stamp() {
  if (!word.value) return
  snapshot()
  const c = ctx()
  c.save()
  c.translate(450, 330)
  c.rotate(-0.07)
  c.font = 'bold 56px sans-serif'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  const w = Math.min(c.measureText(word.value).width + 112, 800)
  c.lineWidth = 6
  c.strokeStyle = ink.value
  c.fillStyle = '#fffdf5'
  c.beginPath()
  c.roundRect(-w / 2, -73, w, 146, 26)
  c.fill()
  c.stroke()
  c.setLineDash([7, 7])
  c.lineWidth = 2
  c.beginPath()
  c.roundRect(-w / 2 + 14, -59, w - 28, 118, 18)
  c.stroke()
  c.fillStyle = ink.value
  c.fillText(word.value, 0, 2, w - 68)
  c.restore()
}
function save() {
  canvas.value!.toBlob((blob) => {
    if (blob) emit('insert', new File([blob], 'sketch.png', { type: 'image/png' }))
    else error.value = '未能生成手绘，请重试。'
  })
}
</script>
<template>
  <Sheet title="手绘贴纸" @close="emit('close')">
    <div class="stack">
      <canvas
        ref="canvas"
        width="900"
        height="660"
        aria-label="手绘画纸"
        @pointerdown="start"
        @pointermove="move"
        @lostpointercapture="pointer = -1"
      />
      <div class="row between">
        <VButton
          v-for="(color, i) in palette"
          :key="color"
          class="icon"
          :aria-label="['深蓝', '雾蓝', '陶红', '金黄', '橄榄'][i]"
          :aria-pressed="color === ink"
          @click="ink = color"
          ><span :style="{ background: color }"
        /></VButton>
        <VButton class="icon" :disabled="!count || !snapshots.length" aria-label="撤销一笔" @click="undo"
          ><Undo2
        /></VButton>
      </div>
      <div class="row">
        <div style="width: 108px">
          <VSelect v-model="brush" ariaLabel="画笔" :choices="['细线', '粗线']" />
        </div>
        <VInput class="grow" aria-label="贴纸文字" maxlength="12" v-model.trim="word" />
        <VButton :disabled="!word" class="outline" aria-label="盖章" @click="stamp"><Stamp /></VButton>
      </div>
      <small>在纸上手绘，或输入文字在中心盖章。插入后占用一个照片位置，仍为私密记录。</small>
      <p role="alert" v-if="error">{{ error }}</p>
      <VButton class="primary" :disabled="!count" @click="save">插入手帐</VButton>
    </div>
  </Sheet>
</template>
<style scoped>
canvas {
  display: block;
  width: 100%;
  aspect-ratio: 900/660;
  touch-action: none;
  cursor: crosshair;
  border-radius: 10px;
  border: 1px solid #e5e0d6;
}
span {
  width: 23px;
  height: 23px;
  border-radius: 50%;
}
[aria-pressed='true'] span {
  outline: 1px solid #253e59;
  outline-offset: 4px;
}
</style>
