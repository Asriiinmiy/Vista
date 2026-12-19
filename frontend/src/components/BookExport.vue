<script setup lang="ts">
import { ref, onBeforeUnmount, computed } from 'vue'
import { Download, Printer } from 'lucide-vue-next'
import { caption, type Entry } from '../journal'
import { useStore } from '../store'
import Sheet from './Sheet.vue'
import { download } from '../exports'
import { composeBook } from '../book'
const props = defineProps<{ entries: Entry[]; day: string; title: string }>()
const s = useStore(),
  opened = ref(false),
  selected = ref<string[]>([]),
  stamp = ref(false),
  printing = ref(false),
  busy = ref(false),
  pages = ref<string[]>([]),
  ready = ref(0)
const chosen = computed(() => props.entries.filter((e) => selected.value.includes(e.id)))
let files: Blob[] = [],
  abort: AbortController | undefined
function clear() {
  abort?.abort()
  pages.value.forEach((url) => URL.revokeObjectURL(url))
  pages.value = []
  files = []
  ready.value = 0
}
function close() {
  clear()
  opened.value = false
}
function open() {
  selected.value = props.entries.filter((e) => e.day === props.day).map((e) => e.id)
  stamp.value = false
  opened.value = true
}
async function generate(print: boolean) {
  clear()
  s.writeError = ''
  printing.value = print
  busy.value = true
  abort = new AbortController()
  const signal = abort.signal
  try {
    const result = await composeBook(chosen.value, props.title, s.me.id, stamp.value, print, signal)
    if (!signal.aborted) {
      files = result
      pages.value = files.map((f) => URL.createObjectURL(f))
    }
  } catch {
    if (!signal.aborted) s.writeError = '未能读取全部内容，请检查照片或减少选择。'
  } finally {
    busy.value = false
  }
}
function save(index: number) {
  download(props.title + '-' + (index + 1) + '.png', files[index])
}
function print() {
  window.print()
}
onBeforeUnmount(clear)
</script>
<template>
  <VButton class="icon" title="导出手帐" aria-label="导出手帐" @click="open"><Download /></VButton>
  <Sheet v-if="opened" title="导出手帐" @close="close">
    <div class="stack" v-if="!pages.length">
      <small>仅在本机排版。文件会包含手帐标题、日期和选中记录的全部文字及照片。导出前请检查隐私。</small>
      <div class="row">
        <VButton class="text" @click="selected = entries.map((e) => e.id)">全选</VButton
        ><VButton class="text" @click="selected = []">清空</VButton>
      </div>
      <div class="selection">
        <label class="line" v-for="e in entries" :key="e.id"
          ><VCheck v-model="selected" :value="e.id" /><small>{{ e.day }}</small
          ><span class="truncate">{{ caption(e) }}</span></label
        >
      </div>
      <label class="row"><VCheck v-model="stamp" binary />包含手填地点</label>
      <div class="row flow">
        <VButton class="primary" :disabled="busy || !chosen.length" @click="generate(false)"
          >预览长图 · {{ chosen.length }} 笔</VButton
        >
        <VButton class="outline" :disabled="busy || !chosen.length" @click="generate(true)"
          >打印预览</VButton
        >
      </div>
      <p v-if="busy" aria-live="polite">正在排版…</p>
    </div>
    <div v-else class="stack">
      <div class="row between">
        <VButton class="text" @click="clear">重新选择</VButton
        ><VButton v-if="printing" class="primary" :disabled="ready < pages.length" @click="print"
          ><Printer />打印或存为 PDF</VButton
        >
      </div>
      <div class="stack" v-for="(url, i) in pages" :key="url">
        <img :src="url" :alt="'手帐预览 ' + (i + 1)" class="bookPreview" @load="ready++" />
        <VButton class="primary" v-if="!printing" @click="save(i)"
          ><Download />保存长图 {{ i + 1 }} / {{ pages.length }}</VButton
        >
      </div>
    </div>
  </Sheet>
  <teleport to="body"
    ><div v-if="pages.length && printing" class="vistaPrint">
      <img v-for="url in pages" :key="url" :src="url" alt="手帐打印页" /></div
  ></teleport>
</template>
<style>
.vistaPrint {
  display: none;
}
.bookPreview {
  display: block;
  width: 100%;
  height: auto;
}
.selection {
  max-height: 36vh;
  overflow: auto;
}
@media print {
  body:has(> .vistaPrint) > :not(.vistaPrint) {
    display: none !important;
  }
  body:has(> .vistaPrint) {
    overflow: visible !important;
    padding: 0 !important;
    margin: 0 !important;
    height: auto !important;
  }
  .vistaPrint {
    display: block;
  }
  .vistaPrint img {
    display: block;
    width: 100%;
    max-height: 96vh;
    object-fit: contain;
    break-after: page;
    break-inside: avoid;
  }
  .vistaPrint img:last-child {
    break-after: auto;
  }
}
</style>
