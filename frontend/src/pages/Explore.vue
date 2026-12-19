<script setup lang="ts">
import { fields, matching, relevance } from '../lookup'
import { tagsOf } from '../stories'
import { computed, ref, onMounted } from 'vue'
import { Search, MapPin, ArrowUpRight } from 'lucide-vue-next'
import { request, account } from '../api'
import { useStore } from '../store'
import type { Post } from '../model'
import QuietState from '../components/QuietState.vue'
import PhotoGallery from '../components/PhotoGallery.vue'
import Sheet from '../components/Sheet.vue'
type PublicPost = Post & { name: string; avatar: string; createdAt: number }
const s = useStore(),
  posts = ref<PublicPost[]>([]),
  query = ref(''),
  selected = ref<PublicPost>(),
  busy = ref(false),
  error = ref(''),
  more = ref(true)
const filtered = computed(() =>
  matching(posts.value, (p) =>
    relevance(
      query.value,
      [
        p.title,
        p.body || '',
        p.name,
        p.kind || '笔记',
        ...fields(s.place(p.place)),
        ...tagsOf(p),
        ...(p.excerpts || []),
      ],
      tagsOf(p),
    ),
  ),
)
const places = computed(() => matching(s.db.places, (p) => relevance(query.value, fields(p))))
async function load() {
  busy.value = true
  error.value = ''
  try {
    const list = await request<PublicPost[]>('/explore?before=' + (posts.value.at(-1)?.createdAt || 0))
    posts.value.push(...list)
    more.value = list.length === 48
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
onMounted(load)
</script>
<template>
  <section class="guest">
    <div class="row between">
      <h1>公开旅行志</h1>
      <RouterLink class="text" :to="account ? '/discover' : '/settings/account'"
        >{{ account ? '返回发现' : '登录 Vista' }}<ArrowUpRight
      /></RouterLink>
    </div>
    <label class="row find"
      ><Search /><VInput
        v-model="query"
        type="search"
        placeholder="搜索已加载的分享与目的地"
        aria-label="搜索公开旅行志"
    /></label>
    <p v-if="error" class="warning" role="alert">
      {{ error }} <VButton class="text" @click="load">重试</VButton>
    </p>
    <div v-if="filtered.length" class="postGrid">
      <VButton v-for="p in filtered" :key="p.id" class="entry" @click="selected = p">
        <Photo class="portrait" :name="p.images[0]" :alt="p.title" />
        <h3>{{ p.title }}</h3>
        <small>{{ p.name }} · {{ s.place(p.place)?.name }}</small></VButton
      >
    </div>
    <QuietState
      v-else-if="!busy && !error && (query || !places.length)"
      :title="query ? '没有匹配的公开作品' : '第一篇公开旅行志，还在路上'"
      detail="作者选择向游客公开的作品会出现在这里。"
    />
    <VButton v-if="more && !error" class="text" :disabled="busy" @click="load">{{
      busy ? '正在加载…' : '继续浏览'
    }}</VButton>
    <h2 v-if="places.length">目的地</h2>
    <div class="places">
      <RouterLink
        v-for="p in places.slice(0, 12)"
        :key="p.id"
        :to="'/places/' + p.id"
        style="display: block"
      >
        <Photo class="landscape" :name="p.photo" :alt="p.name" />
        <h3>{{ p.name }}</h3>
        <small class="row"><MapPin />{{ p.city }} · {{ p.theme }}</small>
      </RouterLink>
    </div>
    <RouterLink v-if="places.length > 12" class="text" :to="{ path: '/places', query: { q: query } }"
      >查看全部 {{ places.length }} 个地点</RouterLink
    >
    <Sheet v-if="selected" :title="selected.title" @close="selected = undefined">
      <div class="stack">
        <PhotoGallery :images="selected.images" :alt="selected.title" />
        <small>{{ selected.name }} · {{ s.place(selected.place)?.name }}</small>
        <p>{{ selected.body }}</p>
        <p v-for="(line, i) in selected.excerpts" :key="i">{{ line }}</p>
        <p v-for="(stage, i) in selected.stages" :key="i">
          第 {{ i + 1 }} 天 · {{ stage.map((id) => s.place(id)?.name).join(' → ') }}
        </p>
        <RouterLink class="primary" :to="account ? '/notes/' + selected.id : '/settings/account'">{{
          account ? '查看评论' : '登录后参与讨论'
        }}</RouterLink>
      </div>
    </Sheet>
  </section>
</template>
<style scoped>
.guest {
  max-width: 1120px;
  margin: auto;
}
h1 {
  font-size: clamp(24px, 3vw, 36px);
}
h2 {
  margin: 32px 0 18px;
}
h3 {
  font-size: 17px;
  margin: 12px 0 4px;
  overflow-wrap: anywhere;
}
.find {
  margin: 24px 0 30px;
  max-width: 520px;
}
.places {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(230px, 100%), 1fr));
  gap: 24px;
}
.landscape {
  width: 100%;
  aspect-ratio: 1.7;
  object-fit: cover;
  border-radius: 14px;
}
.entry {
  display: block;
  text-align: left;
  min-width: 0;
}
.entry img {
  width: 100%;
  aspect-ratio: 4/5;
  object-fit: cover;
  border-radius: 14px;
}
.postGrid .entry:only-child {
  grid-column: 1/-1;
}
.postGrid .entry:only-child img {
  aspect-ratio: 2.15;
  max-height: 400px;
}
small svg {
  width: 15px;
}
</style>
