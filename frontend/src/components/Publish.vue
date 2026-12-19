<script setup lang="ts">
import { audiences, audienceName } from '../library'
import PlaceField from './PlaceField.vue'
import { request } from '../api'
import { useJournal } from '../journal'
import TagEditor from './TagEditor.vue'
import { themes, parseTags, tagError } from '../stories'
import { ask } from '../confirm'
import { computed, ref, reactive, watch } from 'vue'
import { useRouter } from 'vue-router'
import { X, ImagePlus } from 'lucide-vue-next'
import { stamp, minute, instant, uid } from '../clock'
import { upload } from '../repository'
import { useStore } from '../store'
const s = useStore(),
  router = useRouter(),
  live = s.panel === '发近况'
const place = ref(s.context || 'lake'),
  point = ref(s.point),
  when = ref(stamp(s.now)),
  text = ref(''),
  title = ref(''),
  audience = ref('community'),
  theme = ref('攻略'),
  tags = ref(''),
  images = ref<string[]>([]),
  error = ref(''),
  busy = ref(false)
const p = computed(() => s.place(place.value)),
  fields = reactive<Record<string, string>>({})
const draftKey = JSON.stringify([s.me.id, s.context])
const restored = ref(false)
if (!live) {
  const draft = s.db.noteDrafts?.[draftKey]
  if (draft) {
    title.value = draft.title
    text.value = draft.body
    audience.value = draft.audience || 'community'
    theme.value = draft.theme
    tags.value = draft.tags?.map((t) => '#' + t).join(' ') || ''
    place.value = draft.place
    images.value = [...draft.images]
    restored.value = true
  }
  watch(
    [title, text, theme, place, images, tags, audience],
    () => {
      if (!title.value && !text.value && !images.value.length && !tags.value.trim()) {
        delete s.db.noteDrafts?.[draftKey]
        return
      }
      s.db.noteDrafts ??= {}
      s.db.noteDrafts[draftKey] = {
        title: title.value,
        body: text.value,
        theme: theme.value,
        audience: audience.value,
        tags: parseTags(tags.value),
        place: place.value,
        images: [...images.value],
      }
    },
    { deep: true, flush: 'sync' },
  )
}
async function discardNote() {
  if (!(await ask('放弃这篇笔记的草稿？', '放弃草稿'))) return
  delete s.db.noteDrafts?.[draftKey]
  s.panel = ''
}
const journal = useJournal(),
  proof = ref(''),
  location = ref(''),
  checking = ref(false)
const storageKey = 'Vista:moment:' + draftKey
let revision = 0,
  expires = 0
if (live) {
  try {
    const v = JSON.parse(sessionStorage.getItem(storageKey) || 'null')
    if (v) {
      text.value = v.text
      images.value = v.images
      Object.assign(fields, v.fields)
      when.value = v.when
      if (!s.context) place.value = v.place
      if (!s.point && v.place === place.value) point.value = v.point
    }
  } catch {
    error.value = '本次无法读取草稿'
  }
  watch(
    [text, images, when, fields, place, point],
    () => {
      try {
        sessionStorage.setItem(
          storageKey,
          JSON.stringify({
            text: text.value,
            images: images.value,
            when: when.value,
            fields,
            place: place.value,
            point: point.value,
          }),
        )
      } catch {
        error.value = '无法暂存，请先复制正文'
      }
    },
    { deep: true, flush: 'sync' },
  )
  watch(
    [place, point],
    () => {
      revision++
      proof.value = location.value = ''
      checking.value = false
    },
    { flush: 'sync' },
  )
}
async function locate() {
  if (!s.online) {
    location.value = '请登录后核验。本机演示不会读取你的位置。'
    return
  }
  if (!navigator.geolocation || !isSecureContext) {
    location.value = '当前环境不支持定位，请使用安全连接'
    return
  }
  const ticket = ++revision
  checking.value = true
  proof.value = ''
  location.value = '正在获取位置…'
  try {
    const pos = await new Promise<GeolocationPosition>((resolve, reject) =>
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        timeout: 10000,
        enableHighAccuracy: true,
        maximumAge: 0,
      }),
    )
    if (ticket !== revision) return
    const { latitude: lat, longitude: lng, accuracy } = pos.coords

    const result = await request<{ proof?: string; reason?: string }>('/me/vicinity', 'POST', {
      place: place.value,
      spot: point.value,
      lat,
      lng,
      accuracy,
      taken: Math.floor(pos.timestamp),
    })
    if (ticket !== revision) return
    proof.value = result.proof || ''
    expires = pos.timestamp + 120000
    location.value = result.reason || '已在附近 · 请在两分钟内发布'
  } catch (e) {
    if (ticket === revision)
      location.value =
        (
          { 1: '未授权，允许定位后重试', 2: '暂时无法获取位置', 3: '定位超时，请重试' } as Record<
            number,
            string
          >
        )[(e as GeolocationPositionError).code] || '核验服务不可用，请重试'
  } finally {
    if (ticket === revision) checking.value = false
  }
}
function transfer(privateNote: boolean) {
  if (privateNote) {
    journal.begin({ place: p.value.name })
    const e = journal.editing
    if (e && text.value) e.blocks.push({ id: uid(), kind: 'body', text: text.value })
  } else {
    sessionStorage.setItem('Vista:convert:' + s.me.id + ':' + place.value, text.value)
    router.push('/places/' + place.value + '?tab=comments&compose=' + uid())
  }
  s.panel = ''
}
const opts = {
  能见度: ['清晰', '一般', '很低'],
  降雨雪: ['无', '雨', '雪'],
  拥挤: ['人少', '人多'],
  排队: ['无排队', '排队中'],
  停车: ['有空位', '已满'],
  路况: ['畅通', '拥堵'],
  设施: ['可使用', '维护中'],
}
async function add(e: Event) {
  const input = e.target as HTMLInputElement
  busy.value = true
  error.value = ''
  for (const f of Array.from(input.files || [])) {
    if (
      images.value.length >= 3 ||
      !/^image\/(jpeg|png|webp)$/.test(f.type) ||
      f.size > 10 * 1024 * 1024
    ) {
      error.value = '仅支持 3 张以内、每张不超过 10 MB 的 JPG、PNG 或 WebP'
      break
    }
    try {
      images.value.push(await upload(f))
    } catch {
      error.value = '图片上传失败，请重新选择。'
      break
    }
  }
  input.value = ''
  busy.value = false
}
async function submit() {
  if (busy.value || s.syncing) return
  const user = s.me.id,
    id = uid()
  const at = instant(when.value.slice(0, 10), when.value.slice(11))
  if (live) {
    if (!proof.value || Date.now() > expires) {
      proof.value = ''
      return void (error.value = '请重新核验本次位置')
    }
    if (!Number.isFinite(at) || at > s.now || s.now - at > 1440 * minute)
      return (error.value = '只能记录过去 24 小时内的观察')
    const valid = Object.fromEntries(Object.entries(fields).filter(([, v]) => v))
    if (!text.value.trim() && !Object.keys(valid).length)
      return (error.value = '请填写现场描述或选择至少一个维度')
    const observation = {
      id,
      user,
      place: place.value,
      spot: point.value,
      text: text.value,
      images: images.value,
      fields: valid,
      createdAt: s.now,
      observedAt: at,
      helpful: [],
      changed: [],
      reports: [],
    }
    if (s.online) {
      if (
        !(await s.write('/observations', {
          ...observation,
          proof: proof.value,
          responding: s.db.observations.some(
            (o) => o.id === s.responding && o.spot === point.value && o.place === place.value,
          )
            ? s.responding
            : '',
        }))
      )
        return
    } else return
    sessionStorage.removeItem(storageKey)
    const prev = s.db.observations.find(
      (o) => o.id === s.responding && o.place === place.value && o.spot === point.value,
    )
    if (!s.online && prev && !prev.changed.includes(user)) prev.changed.push(user)
    router.push('/places/' + place.value + '?posted=' + id)
  } else {
    if (!title.value.trim() || !text.value.trim() || !images.value.length)
      return (error.value = '请填写标题、正文并选择一张图片')
    const topics = parseTags(tags.value)
    if (tagError(topics)) return (error.value = tagError(topics))
    const post = {
      kind: '笔记' as const,
      tags: topics,
      id,
      author: user,
      place: place.value,
      title: title.value,
      body: text.value,
      images: images.value,
      theme: theme.value,
      audience: audience.value,
      likes: 0,
      comments: [],
      route: [place.value],
    }
    if (s.online) {
      if (!(await s.write('/posts', post))) return
    } else s.db.posts.unshift(post)
    delete s.db.noteDrafts?.[draftKey]
    Object.assign(s.filters, { kind: '全部', following: false })
    router.push('/notes/' + id)
  }
  s.panel = ''
  s.say('已发布')
}
</script>
<template>
  <form class="stack" @submit.prevent="submit">
    <small
      >{{ live ? '景区此刻' : '旅行社区' }} ·
      {{ s.online ? audienceName(live ? 'community' : audience) : '本机演示' }}可见</small
    >
    <div v-if="!live && s.db.noteDrafts?.[draftKey]" class="row between">
      <small>{{ restored ? '已恢复草稿' : '退出后可继续写' }} · 仅自己可见</small>
      <VButton type="button" class="text" :disabled="busy" @click="discardNote">放弃草稿</VButton>
    </div>
    <label
      >{{ live ? '现场描述 · ' + text.length + '/160' : '笔记正文'
      }}<VText
        unstyled
        v-model="text"
        :maxlength="live ? 160 : 2000"
        :placeholder="live ? '说说你刚才看到的情况…' : '哪些地方值得去？有哪些坑可以避开？'"
      />
    </label>
    <PlaceField v-model="place" @change="point = ''" />
    <template v-if="live">
      <label
        >具体点位<VSelect
          v-model="point"
          ariaLabel="具体点位"
          :choices="[{ id: '', name: '景区内' }, ...p.spots]"
      /></label>
      <small
        >只用本次位置判断是否在{{ p.name }} ·
        {{ s.spot(place, point) }}附近，精确坐标不会公开。关闭后草稿留在本标签页。</small
      >
      <VButton type="button" :disabled="checking" class="soft" @click="locate">{{
        location ? '重新核验' : '核验本次位置'
      }}</VButton>
      <p role="status">{{ location }}</p>
      <div class="row">
        <VButton type="button" class="text" @click="transfer(false)">正文转普通评论</VButton
        ><VButton type="button" class="text" @click="transfer(true)">正文转私密手帐</VButton>
      </div>
      <details>
        <summary>补记时间与现场细节</summary>
        <label
          >观察时间 · 北京时间<VDate
            v-model="when"
            type="datetime-local"
            required
            :max="stamp(s.now)"
            :min="stamp(s.now - 1440 * minute)"
        /></label>
        <div class="fields">
          <label v-for="(values, key) in opts" :key="key"
            >{{ key
            }}<VSelect
              v-model="fields[key]"
              :ariaLabel="key"
              :choices="[{ id: '', name: '未填写' }, ...values, '未知']"
          /></label>
        </div>
      </details>
    </template>
    <template v-else
      ><label>标题<VInput unstyled v-model="title" maxlength="44" required /></label
      ><label>主题<VSelect v-model="theme" ariaLabel="主题" :choices="themes" /></label
    ></template>
    <TagEditor v-if="!live" v-model="tags" />
    <label v-if="s.online && !live"
      >谁可以看<VSelect v-model="audience" ariaLabel="谁可以看" :choices="audiences"
    /></label>
    <label class="uploadField"
      ><ImagePlus />本地图片 · {{ live ? '0' : '1' }}–3 张<input
        type="file"
        class="visuallyHidden"
        multiple
        accept="image/jpeg,image/png,image/webp"
        @change="add"
    /></label>
    <div class="row">
      <VButton
        v-for="(im, i) in images"
        :key="im"
        type="button"
        aria-label="移除图片"
        @click="images.splice(i, 1)"
      >
        <Photo class="thumb" :name="im" /><X />
      </VButton>
    </div>
    <small
      >{{
        s.online ? '图片上传后将按可见范围展示。' : '演示数据仅保存在此浏览器。'
      }}请避免上传含定位或隐私信息的照片。</small
    >
    <p v-if="error" class="warning">{{ error }}</p>
    <VButton class="primary" :disabled="busy || (live && !proof)">{{
      live ? '发布近况' : '发布笔记'
    }}</VButton>
  </form>
</template>
