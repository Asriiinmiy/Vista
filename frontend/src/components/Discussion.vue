<script lang="ts">
import type { Remark } from '../model'
type Draft = {
  text: string
  mention: string
  parent: string
  file?: Blob
  medium?: Remark['medium']
  id: string
}
const drafts = new Map<string, Draft>()
</script>
<script setup lang="ts">
import { computed, ref, onUnmounted, nextTick, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import { AtSign, Send, ImagePlus, Video, X, Flag, Trash2 } from 'lucide-vue-next'
import { useStore } from '../store'
import { uid, ago } from '../clock'
import { normalizePhoto, sendComment } from '../api'
import { blobOp } from '../repository'
import { ask } from '../confirm'
import CommentMedia from './CommentMedia.vue'
const props = defineProps<{
  type: 'post' | 'place' | 'moment'
  target: string
  author?: string
  compact?: boolean
}>()
const s = useStore(),
  route = useRoute()
const path = props.type + '/' + props.target,
  scope = s.me.id + '/' + path
const blank = (): Draft => ({ text: '', mention: '', parent: '', id: uid() })
const draft = ref<Draft>(drafts.get(scope) || blank())
const transferKey = 'Vista:convert:' + s.me.id + ':' + props.target
if (props.type === 'place' && sessionStorage.getItem(transferKey)) {
  draft.value.text = [draft.value.text, sessionStorage.getItem(transferKey)].filter(Boolean).join('\n')
  sessionStorage.removeItem(transferKey)
}
const mentioning = ref(!!draft.value.mention),
  busy = ref(false),
  progress = ref(0),
  error = ref('')
const photo = ref<HTMLInputElement>(),
  clip = ref<HTMLInputElement>(),
  input = ref<{ $el: HTMLInputElement }>()
const preview = ref(draft.value.file ? URL.createObjectURL(draft.value.file) : '')
let abort: AbortController | undefined
function list(): Remark[] {
  if (props.type === 'place') return s.db.discussions?.[props.target] || []
  if (props.type === 'post') return s.db.posts.find((p) => p.id === props.target)?.comments || []
  const o = s.db.observations.find((o) => o.id === props.target)
  return o?.comments || []
}
const rows = computed(() => list().filter((r) => !s.me.blocked?.includes(r.user)))
const byId = computed(() => new Map(rows.value.map((r) => [r.id, r])))
const threads = computed(() => {
  const groups = new Map<string, Remark[]>()
  for (const r of rows.value) {
    let root = r
    const visited = new Set<string>()
    while (root.parent && byId.value.has(root.parent) && !visited.has(root.parent)) {
      visited.add(root.parent)
      root = byId.value.get(root.parent)!
    }
    if (!groups.has(root.id)) groups.set(root.id, [])
    groups.get(root.id)!.push(r)
  }
  return Array.from(groups).reverse()
})
const limit = ref(12),
  reverse = ref(false)
const visible = computed(() =>
  (reverse.value ? [...threads.value].reverse() : threads.value).slice(
    0,
    props.compact ? 3 : limit.value,
  ),
)
const collapsed = ref<string[]>([])
const candidates = computed(() =>
  s.db.users.filter(
    (u) =>
      u.id !== s.me.id &&
      !s.me.blocked?.includes(u.id) &&
      (props.author === u.id || s.me.follows.includes(u.id) || rows.value.some((c) => c.user === u.id)),
  ),
)
function focus() {
  input.value?.$el.focus()
}
defineExpose({ focus })
function reply(r: Remark) {
  draft.value.parent = r.id
  nextTick(() => {
    focus()
    input.value?.$el.scrollIntoView({ block: 'nearest' })
  })
}
function quote(id: string) {
  const c = byId.value.get(id)
  return c
    ? s.user(c.user).name + ' · ' + (c.text.slice(0, 45) || (c.medium === 'video' ? '视频' : '图片'))
    : '原评论已不可见'
}
function clear() {
  URL.revokeObjectURL(preview.value)
  preview.value = ''
  draft.value.file = undefined
  draft.value.medium = undefined
  error.value = ''
}
async function pick(event: Event, kind: Remark['medium']) {
  const el = event.target as HTMLInputElement,
    file = el.files?.[0]
  el.value = ''
  if (!file) return
  if (file.size > 10485760 || (kind === 'video' && !['video/mp4', 'video/webm'].includes(file.type))) {
    error.value = '请选 10 MB 内的图片或 MP4、WebM 视频'
    return
  }
  busy.value = true
  try {
    const blob = kind === 'image' ? await normalizePhoto(file) : file
    clear()
    draft.value.id = uid()
    draft.value.file = blob
    draft.value.medium = kind
    preview.value = URL.createObjectURL(blob)
  } catch {
    error.value = '无法读取附件，请重新选择'
  } finally {
    busy.value = false
  }
}
watch(
  () => [draft.value.text, draft.value.file, draft.value.parent, draft.value.mention],
  () => {
    if (!busy.value) draft.value.id = uid()
  },
  { deep: true, flush: 'sync' },
)
async function send() {
  const d = draft.value
  if (busy.value || (!d.text.trim() && !d.file)) return
  busy.value = true
  progress.value = 0
  error.value = ''
  const { id, text, parent, medium, mention, file } = d
  const data: Remark = {
    id,
    text: text.trim(),
    user: s.me.id,
    mention,
    parent,
    medium,
    reply: byId.value.get(parent)?.user,
    at: s.now,
  }
  try {
    if (s.online) {
      abort = new AbortController()
      await sendComment(path, data, file, abort.signal, (n) => (progress.value = n))
      await s.refresh()
    } else {
      if (file) {
        data.local = 'discussion-' + id
        await blobOp(data.local, file)
      }
      if (props.type === 'place') ((s.db.discussions ??= {})[props.target] ??= []).push(data)
      else if (props.type === 'moment') {
        const o = s.db.observations.find((o) => o.id === props.target)
        if (o) (o.comments ??= []).push(data)
      } else list().push(data)
    }
    collapsed.value = []
    clear()
    draft.value = blank()
    drafts.delete(scope)
    mentioning.value = false
    await nextTick()
    locate(id)
  } catch (e) {
    error.value = (e as Error)?.message || '附件保存失败，请重试'
  } finally {
    busy.value = false
    abort = undefined
  }
}
function locate(id: string) {
  if (id) document.getElementById('remark-' + id)?.scrollIntoView({ block: 'nearest' })
}
onMounted(() => {
  if (route.query.comment) locate(String(route.query.comment))
})
onUnmounted(() => {
  abort?.abort()
  URL.revokeObjectURL(preview.value)
  const d = draft.value
  if (d.text || d.file || d.parent) drafts.set(scope, d)
  else drafts.delete(scope)
})
async function remove(c: Remark) {
  if (!(await ask('删除这条评论和附件？其他人的回复会保留。', '删除评论'))) return
  if (await s.write('/comments/' + c.id, undefined, 'DELETE')) {
    if (!s.online) {
      const all = list()
      all.splice(all.indexOf(c), 1)
      if (c.local) await blobOp(c.local, undefined, undefined, true)
    }
    if (draft.value.parent === c.id) draft.value.parent = ''
  }
}
async function flag(c: Remark) {
  if (
    (await ask('提交这条评论和附件给审核员核实？', '举报评论')) &&
    (await s.write('/comments/' + c.id + '/report'))
  ) {
    c.reported = true
    s.say(s.online ? '已提交审核' : '已记录到本机演示')
  }
}
</script>
<template>
  <section class="discussion">
    <h2 v-if="type !== 'place'">
      {{ rows.length ? '评论 · ' + rows.length : '来聊聊这趟旅行' }}
    </h2>
    <small v-if="type === 'place'">这里的讨论长期保留，现场变化请发到「此刻」。</small>
    <Teleport
      :disabled="!draft.parent || !rows.some((v) => v.id === draft.parent)"
      :to="'#reply-' + draft.parent"
      defer
      ><form class="composer" @submit.prevent="send">
        <VButton
          v-if="draft.parent"
          type="button"
          class="text"
          aria-label="取消回复"
          @click="draft.parent = ''"
          >回复 {{ quote(draft.parent) }} <X
        /></VButton>
        <VSelect
          v-if="mentioning"
          v-model="draft.mention"
          ariaLabel="提到谁"
          :choices="[{ id: '', name: '不提及' }, ...candidates]"
        />
        <div v-if="preview" class="row flow attachment">
          <img v-if="draft.medium === 'image'" :src="preview" alt="图片预览" />
          <video v-else :src="preview" controls playsinline />
          <VButton class="icon" type="button" :disabled="busy" aria-label="移除附件" @click="clear"
            ><X
          /></VButton>
          <small v-if="draft.medium === 'video'">{{
            s.online ? '视频最多保留前 60 秒' : '本机演示保留原视频'
          }}</small>
        </div>
        <VInput
          unstyled
          ref="input"
          v-model="draft.text"
          :disabled="busy"
          aria-label="写下评论"
          maxlength="1000"
          placeholder="写下评论"
        />
        <div class="row">
          <input
            hidden
            ref="photo"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            @change="pick($event, 'image')"
          />
          <input
            hidden
            ref="clip"
            type="file"
            accept="video/mp4,video/webm"
            @change="pick($event, 'video')"
          />
          <VButton
            class="icon"
            type="button"
            :disabled="busy"
            aria-label="添加评论图片"
            @click="photo?.click()"
            ><ImagePlus
          /></VButton>
          <VButton
            class="icon"
            type="button"
            :disabled="busy"
            aria-label="添加评论视频"
            @click="clip?.click()"
            ><Video
          /></VButton>
          <VButton
            v-if="s.online && candidates.length"
            type="button"
            class="icon"
            aria-label="提及"
            :aria-pressed="mentioning"
            @click="
              () => {
                mentioning = !mentioning
                draft.mention = ''
              }
            "
            ><AtSign
          /></VButton>
          <VButton v-if="busy && progress < 100" class="text" type="button" @click="abort?.abort()"
            >取消</VButton
          >
          <VButton class="primary" :disabled="busy || (!draft.file && !draft.text.trim())"
            ><Send />{{ busy ? (progress === 100 ? '处理中' : progress + '%') : '发送' }}</VButton
          >
        </div>
        <small role="alert" v-if="error">{{ error }}</small>
      </form></Teleport
    >
    <VButton v-if="threads.length > 1 && !compact" class="text" @click="reverse = !reverse">{{
      reverse ? '最早优先' : '最新优先'
    }}</VButton>
    <VButton v-if="!compact && limit < threads.length" class="text" @click="limit += 12"
      >再看 12 条</VButton
    >
    <div v-for="[id, items] in visible" :key="id" class="thread">
      <div
        v-for="c in compact || collapsed.includes(id) ? items.slice(0, 1) : items"
        :key="c.id"
        :id="'remark-' + c.id"
        class="remark"
        :class="{ nested: c.id !== id, selected: c.id === route.query.comment }"
      >
        <Photo :name="s.user(c.user).avatar" class="avatar" />
        <div>
          <div class="row between">
            <b>{{ s.user(c.user).name }}</b><small v-if="c.at">{{ ago(c.at, s.now) }}</small>
          </div>
          <VButton v-if="c.parent" class="quote" @click="locate(c.parent)"
            >回复 {{ quote(c.parent) }}</VButton
          >
          <small v-else-if="c.reply">回复 {{ s.user(c.reply).name }}</small>
          <p v-if="c.text">
            <b v-if="c.mention">@{{ c.mention }} </b><span>{{ c.text }}</span>
          </p>
          <CommentMedia v-if="c.medium" :item="c" />
          <div :id="'reply-' + c.id"></div>
          <div class="row">
            <VButton class="text" @click="reply(c)">回复</VButton>
            <VButton v-if="c.user === s.me.id" class="icon" aria-label="删除评论" @click="remove(c)"
              ><Trash2
            /></VButton>
            <VButton
              v-else
              class="icon"
              :disabled="c.reported"
              :aria-label="c.reported ? '已举报评论' : '举报评论'"
              @click="flag(c)"
              ><Flag
            /></VButton>
          </div>
        </div>
      </div>
      <VButton
        v-if="!compact && items.length > 1"
        class="text"
        @click="
          collapsed = collapsed.includes(id) ? collapsed.filter((k) => k !== id) : [...collapsed, id]
        "
        >{{ collapsed.includes(id) ? '展开 ' + (items.length - 1) + ' 条回复' : '收起回复' }}</VButton
      >
    </div>
  </section>
</template>
<style scoped>
.discussion {
  min-width: 0;
  overflow-wrap: anywhere;
}
.discussion h2 {
  margin: 8px 0;
  font-size: 19px;
}
.composer {
  margin: 16px 0;
  padding: 6px 10px 8px;
  border: 1px solid var(--line);
  border-radius: 18px;
  background: white;
}
.composer:focus-within {
  border-color: var(--action);
}
.composer input:not([hidden]) {
  border: 0;
  box-shadow: none;
  width: 100%;
  padding: 12px 8px;
  background: transparent;
  font-size: 16px;
}
.composer [hidden] {
  display: none;
}
.composer .primary {
  margin-left: auto;
  min-height: 38px;
  padding: 0 16px;
}
.composer .row {
  gap: 2px;
}
.attachment img,
.attachment video {
  width: min(72%, 240px);
  max-height: 180px;
  object-fit: contain;
}
.thread {
  border-bottom: 1px solid var(--line);
  padding: 8px 0;
}
.remark {
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr);
  gap: 12px;
  padding-top: 12px;
  scroll-margin-block: 100px;
}
.remark .avatar {
  width: 34px;
  height: 34px;
}
.remark b {
  font-size: 14px;
}
.remark p {
  margin-top: 4px;
  white-space: pre-wrap;
  line-height: 1.75;
}
.remark .icon {
  margin-left: auto;
  color: var(--dim);
}
.remark .icon svg {
  width: 16px;
}
.nested,
.thread > .text {
  margin-left: clamp(12px, 6vw, 46px);
}
.selected {
  background: var(--mist);
}
.quote {
  display: block;
  max-width: 100%;
  text-align: left;
  color: var(--dim);
  font-size: 13px;
  line-height: 1.55;
  padding: 6px 0;
}
</style>
