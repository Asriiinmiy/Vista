<script setup lang="ts">
import { computed, ref, onBeforeUnmount, watch } from 'vue'
import PlaceField from './PlaceField.vue'
import { useRouter } from 'vue-router'
import { BookOpen, Map as RouteMap, Circle, CircleCheck } from 'lucide-vue-next'
import { useStore } from '../store'
import { useJournal } from '../journal'
import { journalBlob, upload } from '../repository'
import { parseTags, publicStages, tagError, themes } from '../stories'
import { uid } from '../clock'
import { ask } from '../confirm'
import { audiences, audienceName } from '../library'
import TagEditor from './TagEditor.vue'
import JournalPhoto from './JournalPhoto.vue'
const s = useStore(),
  j = useJournal(),
  router = useRouter()
const book = s.panel === '分享手帐',
  owner = s.me.id
const sources = book
  ? [...new Set(j.entries.map((e) => e.tripId || 'loose'))].map((id) => ({ id, name: j.title(id) }))
  : s.trips.filter((t) => t.owner === owner)
const source = ref(s.context || sources[0]?.id || '')
const trip = computed(() => s.trips.find((t) => t.owner === owner && t.id === source.value))
const days = computed(() => (!book && trip.value ? publicStages(trip.value, s.db.places) : []))
const pieces = computed(() =>
  j.list(source.value).flatMap((e) => e.blocks.filter((b) => b.kind === 'photo' || b.text.trim())),
)
const selected = ref<string[]>([])
const stages = computed(() =>
  days.value.filter((d) => selected.value.includes(String(d.day))).map((d) => d.stops),
)
const excerpts = ref<string[]>([]),
  photos = ref<string[]>([])
const audience = ref('community')
const title = ref(''),
  body = ref(''),
  place = ref(''),
  theme = ref(book ? '人文' : '攻略'),
  tags = ref('')
const step = ref(0),
  error = ref(''),
  busy = ref(false)
const panel = ref<HTMLElement>()
watch(step, () => panel.value?.closest('dialog')?.scrollTo({ top: 0 }), { flush: 'post' })
const mainPlace = computed(() => (book ? place.value : stages.value[0]?.[0]))
const images = computed(() =>
  photos.value.length ? photos.value : [s.place(mainPlace.value)?.photo].filter(Boolean),
)
const topics = computed(() => parseTags(tags.value))
function resetSelection() {
  selected.value = []
  error.value = ''
  title.value = body.value = place.value = tags.value = ''
}
function backTo(n: number) {
  step.value = n
  error.value = ''
}
function select(id: string) {
  const i = selected.value.indexOf(id)
  if (i < 0) selected.value.push(id)
  else selected.value.splice(i, 1)
  error.value = ''
}
function compose() {
  error.value = ''
  if (!selected.value.length) {
    error.value = book ? '请先选择要公开的片段。' : '请先选择要公开的路线。'
    return
  }
  if (book) {
    const chosen = pieces.value.filter((b) => selected.value.includes(b.id))
    const pictures = chosen.flatMap((b) => (b.kind === 'photo' ? [b.src] : []))
    if (pictures.length > 9) {
      error.value = '一次最多选 9 张照片'
      return
    }
    photos.value = pictures
    excerpts.value = chosen.flatMap((b) => (b.kind === 'photo' ? [] : [b.text]))
  }
  step.value = 1
}
function preview() {
  error.value = tagError(topics.value)
  if (!title.value.trim() || !mainPlace.value) error.value = '请填写标题并选择公开地点。'
  if (book && !photos.value.length && !excerpts.value.some((t) => t.trim()))
    error.value = '请至少保留一段文字或一张照片。'
  if (!error.value) step.value = 2
}
// A public copy is re-encoded from pixels and never retains a private key or EXIF fields.
async function duplicate(name: string) {
  if (!name.startsWith('private:')) return name
  const bitmap = await createImageBitmap(await journalBlob(owner, name))
  const canvas = document.createElement('canvas')
  const ratio = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height))
  canvas.width = Math.max(1, Math.round(bitmap.width * ratio))
  canvas.height = Math.max(1, Math.round(bitmap.height * ratio))
  try {
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  } finally {
    bitmap.close()
  }
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9))
  if (!blob) throw Error()
  return upload(new File([blob], 'photo.jpg', { type: 'image/jpeg' }))
}
async function publish() {
  if (busy.value || step.value !== 2) return
  busy.value = true
  try {
    if (
      !(await ask(
        s.online
          ? '仅发布预览中的内容。可见范围为「' + audienceName(audience.value) + '」。'
          : '将预览中的内容公开到本机演示社区，其他演示账号也能看到。',
        '确认发布',
      ))
    )
      return
    const copies: string[] = []
    for (const image of images.value) copies.push(await duplicate(image))
    if (s.me.id !== owner || s.panel !== (book ? '分享手帐' : '分享行程') || !alive) return
    const id = uid()
    const post: import('../model').Post = {
      id,
      author: owner,
      audience: audience.value,
      kind: book ? '手帐' : '行程',
      place: mainPlace.value,
      title: title.value.trim(),
      body: body.value.trim(),
      tags: topics.value,
      theme: theme.value,
      images: copies,
      likes: 0,
      comments: [],
      route: book ? [mainPlace.value] : stages.value.flat(),
      ...(book
        ? { excerpts: excerpts.value.map((t) => t.trim()).filter(Boolean) }
        : { stages: stages.value.map((stops) => [...stops]) }),
    }
    if (s.online) {
      if (!(await s.write('/posts', post))) return
    } else s.db.posts.unshift(post)
    s.panel = ''
    Object.assign(s.filters, { following: false, kind: '全部' })
    router.push('/notes/' + id)
    s.say('已发布到发现')
  } catch {
    error.value = '照片复制失败，未公开这篇分享。请检查照片和本机空间。'
  } finally {
    busy.value = false
  }
}
let alive = true
onBeforeUnmount(() => {
  alive = false
})
</script>
<template>
  <div ref="panel" class="stack shareStory">
    <template v-if="step === 0">
      <p class="meta">
        {{
          book
            ? '只公开你选中的片段。原手帐、日期和私人地点保持私密。'
            : '仅列出你允许分享地点的景点。行程日期、票据、住宿和费用均不会公开。'
        }}
      </p>
      <template v-if="sources.length">
        <label
          >{{ book ? '选择手帐' : '选择行程'
          }}<VSelect
            v-model="source"
            :ariaLabel="book ? '选择手帐' : '选择行程'"
            :choices="sources"
            @change="resetSelection"
        /></label>
        <template v-if="book">
          <VButton
            v-for="b in pieces"
            :key="b.id"
            class="pickPart"
            :aria-pressed="selected.includes(b.id)"
            @click="select(b.id)"
          >
            <JournalPhoto v-if="b.kind === 'photo'" :name="b.src" alt="手帐照片" class="thumb" />
            <span class="grow">{{ b.kind === 'photo' ? '照片' : b.text }}</span><component
              :is="selected.includes(b.id) ? CircleCheck : Circle"
              aria-hidden="true"
            />
          </VButton>
        </template>
        <template v-else>
          <VButton
            v-for="d in days"
            :key="d.day"
            class="pickPart"
            :aria-pressed="selected.includes(String(d.day))"
            @click="select(String(d.day))"
          >
            <small>第 {{ d.day }} 天</small
            ><span class="grow">{{ d.stops.map((id) => s.place(id).name).join(' · ') }}</span
            ><component
              :is="selected.includes(String(d.day)) ? CircleCheck : Circle"
              aria-hidden="true"
            />
          </VButton>
          <p v-if="!days.length">这趟行程还没有可分享的景点。请先在景点安排里勾选「公开地点」。</p>
        </template>
        <div v-if="book || days.length" class="pickNext">
          <VButton class="primary" :disabled="!selected.length" @click="compose"
            >下一步 · 已选 {{ selected.length }} 项</VButton
          >
        </div>
      </template>
      <RouterLink v-else class="text" :to="book ? '/journals' : '/trips'">{{
        book ? '先去手帐记一笔' : '先创建一趟行程'
      }}</RouterLink>
    </template>
    <template v-else-if="step === 1">
      <label
        >分享标题<VInput unstyled v-model="title" maxlength="44" placeholder="为这次分享起个标题"
      /></label>
      <PlaceField v-if="book" v-model="place" label="公开地点" />
      <label>主题<VSelect ariaLabel="主题" v-model="theme" :choices="themes" /></label>
      <label
        >分享感受<VText unstyled v-model="body" maxlength="1500" placeholder="还有什么想告诉大家？"
      /></label>
      <label v-for="(_, i) in excerpts" :key="i"
        >片段 {{ i + 1 }}<VText unstyled v-model="excerpts[i]"
      /></label>
      <TagEditor v-model="tags" />
      <label v-if="s.online"
        >谁可以看<VSelect v-model="audience" ariaLabel="谁可以看" :choices="audiences"
      /></label>
      <div class="row">
        <VButton class="text" @click="backTo(0)">重新选择</VButton
        ><VButton class="primary grow" @click="preview">预览分享</VButton>
      </div>
    </template>
    <template v-else>
      <b class="row"
        ><component :is="book ? BookOpen : RouteMap" />发布预览 · {{ s.me.name }} ·
        {{ s.place(mainPlace).name }}</b
      >
      <div class="previewPhotos">
        <JournalPhoto v-for="(image, i) in images" :key="i" :name="image" alt="分享图片" />
      </div>
      <small v-if="!photos.length">配图为公开景点示意图</small>
      <h3>{{ title }}</h3>
      <p v-if="body">{{ body }}</p>
      <p v-for="(line, i) in excerpts" :key="i">{{ line }}</p>
      <p v-for="(stops, i) in stages" :key="i">
        第 {{ i + 1 }} 天 · {{ stops.map((id) => s.place(id).name).join(' → ') }}
      </p>
      <div class="meta">{{ [...new Set([...topics, theme])].map((t) => '#' + t).join(' ') }}</div>
      <small>请检查文字和照片中的个人信息。公开副本独立保存，原记录的修改不会同步。</small>
      <div class="row">
        <VButton :disabled="busy" class="text" @click="backTo(1)">返回编辑</VButton
        ><VButton :disabled="busy" class="primary grow" @click="publish">{{
          busy ? '正在处理…' : '发布' + (book ? '手帐' : '行程')
        }}</VButton>
      </div>
    </template>
    <p v-if="error" role="alert" class="warning">{{ error }}</p>
  </div>
</template>
<style scoped>
.shareStory {
  gap: 12px;
  overflow-wrap: anywhere;
}
.shareStory p {
  white-space: pre-line;
}
.pickNext {
  position: sticky;
  bottom: 0;
  background: var(--paper);
  padding-block: 10px;
}
.pickNext button {
  width: 100%;
}
.pickPart svg {
  color: #89949e;
  stroke-width: 1.4;
  flex: none;
}
.pickPart[aria-pressed='true'] svg {
  color: var(--glacier);
  stroke-width: 2;
  fill: none;
}
.pickPart {
  text-align: left;
  justify-content: start;
  border-bottom: 1px solid var(--line);
  padding: 10px 8px;
  gap: 14px;
}
.pickPart[aria-pressed='true'] {
  background: var(--mist);
  color: var(--glacier);
  border-radius: 10px;
}
.previewPhotos {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
}
.previewPhotos img {
  aspect-ratio: 1.2;
}
.previewPhotos img:only-child {
  grid-column: 1/-1;
  aspect-ratio: 2;
}
</style>
