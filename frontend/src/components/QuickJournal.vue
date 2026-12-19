<script setup lang="ts">
import { saved } from '../api'
import { ask } from '../confirm'
import { computed, onMounted, onBeforeUnmount, ref, watch, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import {
  LockKeyhole,
  X,
  PenTool,
  ImagePlus,
  Camera,
  StickyNote,
  ArrowUp,
  ArrowDown,
  Trash2,
  MapPin,
  BookOpen,
} from 'lucide-vue-next'
import { useJournal, photos, content, memo, photo, type Block } from '../journal'
import { useStore } from '../store'
import { date, fmt, instant } from '../clock'
import JournalPhoto from './JournalPhoto.vue'
import Sheet from './Sheet.vue'
import Sketch from './Sketch.vue'
import PlacePicker from './PlacePicker.vue'
const photoMenu = ref(false),
  choosing = ref(false)
const sketch = ref(false)
const j = useJournal(),
  s = useStore(),
  router = useRouter(),
  e = j.editing!
const modal = ref<HTMLDialogElement>(),
  album = ref<HTMLInputElement>(),
  camera = ref<HTMLInputElement>(),
  zoom = ref('')
const busy = ref(false),
  issue = ref(''),
  dirty = ref(false),
  persisted = ref(j.restored)
const pictures = computed(() => photos(e))
const valid = computed(() => !!e.day && !!e.time && Number.isFinite(instant(e.day, e.time, e.zone)))
const num = (id: string) => pictures.value.findIndex((p) => p.id === id) + 1
let complete = false,
  timer = 0
const pending = new Set<string>()
function sync() {
  clearTimeout(timer)
  if (complete || !dirty.value) return true
  persisted.value = j.draft(e)
  if (persisted.value) {
    dirty.value = false
    pending.clear()
  }
  return persisted.value
}
watch(
  e,
  () => {
    dirty.value = true
    persisted.value = false
    clearTimeout(timer)
    timer = window.setTimeout(sync, 260)
  },
  { deep: true, flush: 'sync' },
)
function focus(id: string) {
  nextTick(() => document.getElementById('edit-' + id)?.focus())
}
function viewport() {
  const v = window.visualViewport
  if (v && modal.value) {
    modal.value.style.height = v.height + 'px'
    modal.value.style.top = v.offsetTop + 'px'
  }
}
function unload(ev: BeforeUnloadEvent) {
  if (busy.value || !sync()) {
    ev.preventDefault()
    ev.returnValue = true
  }
}
onMounted(() => {
  modal.value!.showModal()
  viewport()
  window.visualViewport?.addEventListener('resize', viewport)
  window.visualViewport?.addEventListener('scroll', viewport)
  window.addEventListener('beforeunload', unload)
  if (j.focusMemo) focus(j.focusMemo)
  else modal.value?.querySelector<HTMLTextAreaElement>('textarea[aria-label="手帐正文"]')?.focus()
})
onBeforeUnmount(() => {
  sync()
  clearTimeout(timer)
  modal.value?.close()
  window.removeEventListener('beforeunload', unload)
  window.visualViewport?.removeEventListener('resize', viewport)
  window.visualViewport?.removeEventListener('scroll', viewport)
})
async function close(discard = false) {
  if (busy.value) return
  if (discard) {
    if (!(await ask('放弃本次草稿？已保存的记录不受影响。', '放弃草稿')) || !j.draft(e, true)) return
    for (const id of pending) j.release(id)
  } else if (!sync()) return
  if (s.online) {
    busy.value = true
    const ok = await saved('journal')
    busy.value = false
    if (!ok) {
      dirty.value = true
      return
    }
  }
  complete = true
  j.editing = undefined
}
async function submit() {
  if (busy.value || issue.value || !valid.value || !content(e)) return
  clearTimeout(timer)
  busy.value = true
  const ok = await j.save(e)
  busy.value = false
  if (!ok) {
    dirty.value = true
    return
  }
  complete = true
  j.editing = undefined
  router.push(j.url(e))
  s.say('已保存到手帐')
}
function rezone() {
  const z = j.zoneFor(e.tripId, e.day)
  if (!e.createdAt && e.day === date(s.now, e.zone) && e.time === fmt(s.now, 'HH:mm', e.zone)) {
    e.day = date(s.now, z)
    e.time = fmt(s.now, 'HH:mm', z)
  }
  e.tripItemId = null
  e.zone = z
}
function move(i: number, delta: number) {
  const b = e.blocks[i]
  e.blocks.splice(i, 1)
  e.blocks.splice(i + delta, 0, b)
}
function remove(b: Block) {
  if (b.kind === 'photo') {
    for (const n of e.blocks) if (n.kind === 'memo' && n.photoId === b.id) n.photoId = ''
    if (pending.delete(b.src)) j.release(b.src)
  }
  e.blocks = e.blocks.filter((x) => x.id !== b.id)
}
function addMemo() {
  const n = memo()
  e.blocks.push(n)
  focus(n.id)
}
async function add(ev: Event) {
  const input = ev.target as HTMLInputElement
  const files = Array.from(input.files || [])
  input.value = ''
  await addFiles(files)
}
async function addFiles(files: File[]) {
  sketch.value = false
  issue.value = ''
  if (files.length + pictures.value.length > 9) {
    issue.value = '每笔最多 9 张照片，请减少选择。'
    return
  }
  busy.value = true
  try {
    for (const file of files) {
      const src = await j.upload(file)
      pending.add(src)
      const b = photo(src)
      if (pictures.value.length % 2) b.tape = 'right'
      const last = pictures.value.at(-1)
      const index = last
        ? e.blocks.indexOf(last) + 1
        : e.blocks.findIndex((b) => b.kind === 'body' && !b.text)
      e.blocks.splice(index < 0 ? e.blocks.length : index, 0, b)
      sync()
    }
  } catch (err) {
    issue.value = (err as Error).message
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <dialog
    ref="modal"
    class="quickJournal"
    aria-label="快记编辑器"
    @cancel.prevent="close()"
    @click.self="close()"
  >
    <form @submit.prevent="submit">
      <div class="editorTop row">
        <VButton
          type="button"
          class="icon"
          :disabled="busy"
          aria-label="关闭手帐编辑器"
          @click="close()"
        >
          <X />
        </VButton>
        <h2>{{ e.createdAt ? '编辑记录' : '记一笔' }}</h2>
        <VButton class="primary" :disabled="!valid || busy || !!issue || !content(e)">
          {{ busy ? '正在写入照片…' : '保存到手帐' }}
        </VButton>
      </div>
      <p v-if="issue || j.error || !valid" role="alert" class="warning">
        {{ issue || j.error || '请输入有效的当地日期和时间' }}
        <VButton v-if="issue" type="button" class="text" @click="issue = ''">跳过未添加的照片</VButton>
      </p>
      <div class="editScroll">
        <div class="row between privacy">
          <span><LockKeyhole /> 仅自己可见</span
          ><small aria-live="polite">{{
            busy
              ? '写入中…'
              : j.pending
                ? '同步中…'
                : j.error
                  ? '草稿待保存'
                  : persisted
                    ? j.restored
                      ? '已恢复私密草稿'
                      : s.online
                        ? '私密草稿已同步'
                        : '草稿已存本机'
                    : s.online
                      ? '仅保存到个人账号'
                      : '保存在此浏览器'
          }}</small>
        </div>
        <details class="journalContext">
          <summary>
            {{ s.trips.find((t) => t.id === e.tripId)?.name || '零散随记' }} · {{ e.day.slice(5) }}
            {{ e.time }} {{ e.place }}
          </summary>
          <label class="editMeta"
            ><BookOpen /><VSelect
              v-model="e.tripId"
              @change="rezone"
              ariaLabel="归入手帐"
              :choices="[{ id: null, name: '零散随记' }, ...s.trips]"
          /></label>
          <div class="row dateTime">
            <VDate type="date" v-model="e.day" required aria-label="发生日期" />
            <VDate type="time" v-model="e.time" required aria-label="发生时间" />
          </div>
          <label class="editMeta"
            ><MapPin /><VInput
              unstyled
              v-model="e.place"
              aria-label="记录地点"
              placeholder="在哪里？（选填）"
          /></label>
          <div class="row between flow">
            <label><VCheck binary v-model="e.stamp" />地点日期章</label>
            <VSelect
              v-model="e.zone"
              class="localTime"
              ariaLabel="当地时区"
              :choices="[
                ...new Set([
                  e.zone,
                  'Asia/Shanghai',
                  'Asia/Tokyo',
                  'Asia/Seoul',
                  'Europe/Paris',
                  'America/New_York',
                  'America/Los_Angeles',
                  'UTC',
                ]),
              ]"
            />
          </div>
        </details>
        <PlacePicker
          v-if="choosing"
          @pick="
            ($event) => {
              e.place = $event.name
              choosing = false
            }
          "
        /><input
          ref="album"
          hidden
          type="file"
          multiple
          aria-label="选择照片"
          accept="image/jpeg,image/png,image/webp"
          @change="add"
        />
        <input
          ref="camera"
          hidden
          type="file"
          capture="environment"
          aria-label="相机"
          accept="image/*"
          @change="add"
        />
        <section
          v-for="(b, i) in e.blocks"
          :key="b.id"
          class="editBlock"
          :class="b.kind === 'memo' ? [b.color, b.shape] : b.kind"
        >
          <div v-if="e.blocks.length > 1" class="row blockTools">
            <small>{{
              b.kind === 'photo' ? '照片 ' + num(b.id) : b.kind === 'memo' ? '便签' : '正文'
            }}</small>
            <VButton type="button" class="icon" :disabled="!i" aria-label="上移" @click="move(i, -1)">
              <ArrowUp />
            </VButton>
            <VButton
              type="button"
              class="icon"
              :disabled="i === e.blocks.length - 1"
              aria-label="下移"
              @click="move(i, 1)"
            >
              <ArrowDown />
            </VButton>
            <VButton
              v-if="b.kind !== 'body'"
              type="button"
              class="icon"
              :aria-label="b.kind === 'photo' ? '移除照片' : '删除便签'"
              @click="remove(b)"
            >
              <Trash2 />
            </VButton>
          </div>
          <VText
            unstyled
            v-if="b.kind === 'body'"
            v-model="b.text"
            autofocus
            aria-label="手帐正文"
            placeholder="写下这一刻…"
          />
          <template v-else-if="b.kind === 'photo'">
            <div class="row">
              <VButton type="button" @click="zoom = b.src">
                <JournalPhoto class="thumb" :name="b.src" alt="放大照片" />
              </VButton>
              <div class="grow stack">
                <VInput
                  unstyled
                  v-model="b.caption"
                  aria-label="图注"
                  placeholder="加一句图注"
                /><VSelect
                  v-model="b.tape"
                  ariaLabel="纸胶带"
                  :choices="[
                    { id: 'left', name: '胶带 · 左上' },
                    { id: 'right', name: '胶带 · 右上' },
                    { id: 'none', name: '不贴胶带' },
                  ]"
                />
              </div>
            </div>
          </template>
          <template v-else>
            <VText
              unstyled
              v-model="b.text"
              :id="'edit-' + b.id"
              aria-label="便签内容"
              placeholder="写在便签上…"
            />
            <div class="fields">
              <VSelect
                v-model="b.color"
                ariaLabel="便签颜色"
                :choices="[
                  { id: 'blue', name: '雾蓝' },
                  { id: 'cream', name: '奶油米白' },
                  { id: 'apricot', name: '淡杏' },
                ]"
              />
              <VSelect
                v-model="b.shape"
                ariaLabel="便签形状"
                :choices="[
                  { id: 'strip', name: '窄条' },
                  { id: 'square', name: '方形便利贴' },
                ]"
              />
            </div>
            <VSelect
              v-if="pictures.length"
              v-model="b.photoId"
              ariaLabel="关联照片"
              :choices="[
                { id: '', name: '独立便签' },
                ...pictures.map((pic, k) => ({
                  id: pic.id,
                  name: '附在照片 ' + (k + 1) + ' 下方　' + pic.caption,
                })),
              ]"
            />
          </template>
        </section>
        <details v-if="content(e) || j.restored" class="draftMenu">
          <summary>草稿选项</summary>
          <VButton type="button" class="text" :disabled="busy" @click="close(true)">放弃草稿</VButton>
        </details>
      </div>
      <div v-if="photoMenu" class="row flow mediaChoice">
        <VButton
          type="button"
          class="soft"
          @click="
            ($event) => {
              album?.click()
              photoMenu = false
            }
          "
          >从相册选 {{ pictures.length }}/9</VButton
        ><VButton
          type="button"
          class="soft"
          @click="
            ($event) => {
              camera?.click()
              photoMenu = false
            }
          "
          ><Camera />拍照</VButton
        >
      </div>
      <div class="row flow addTools">
        <VButton type="button" :disabled="busy || pictures.length >= 9" @click="photoMenu = !photoMenu">
          <ImagePlus />加图
        </VButton>
        <VButton type="button" @click="choosing = !choosing"><MapPin />地点</VButton>
        <VButton type="button" @click="addMemo"><StickyNote />贴便签</VButton
        ><VButton
          type="button"
          aria-label="手绘贴纸"
          title="手绘贴纸"
          :disabled="busy || pictures.length >= 9"
          @click="sketch = true"
          ><PenTool
        /></VButton>
      </div>
    </form>
    <Sheet v-if="zoom" title="查看照片" @close="zoom = ''"
      ><JournalPhoto class="fullphoto" :name="zoom"
    /></Sheet>
  </dialog>
  <Sketch v-if="sketch" @close="sketch = false" @insert="addFiles([$event])" />
</template>
<style>
.quickJournal form {
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.quickJournal .editScroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
}
.quickJournal .editBlock.body textarea {
  min-height: 28dvh;
  line-height: 1.9;
  background: none;
  border: none;
  font-size: 17px;
  padding: 12px 0;
}
.quickJournal .journalContext summary {
  color: #455e71;
  font-size: 14px;
}
.quickJournal .draftMenu summary {
  font-size: 13px;
  color: #586876;
}
.quickJournal .addTools,
.quickJournal .mediaChoice {
  flex: none;
  padding: 10px 18px;
  justify-content: space-around;
  border-top: 1px solid #dee6ed;
}
.quickJournal .addTools button {
  min-height: 44px;
}
.quickJournal .addTools {
  padding-bottom: max(10px, env(safe-area-inset-bottom));
}
</style>
