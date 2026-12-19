<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Heart, Bookmark, Sparkles, MessageCircle, UserPlus, UserCheck, Mail } from 'lucide-vue-next'
import { useStore } from '../store'
import Discussion from '../components/Discussion.vue'
import StoryOptions from '../components/StoryOptions.vue'
import { audienceName } from '../library'
import StoryTags from '../components/StoryTags.vue'
import { ask } from '../confirm'

import PhotoGallery from '../components/PhotoGallery.vue'
import PlaceSummary from '../components/PlaceSummary.vue'
const s = useStore(),
  route = useRoute(),
  n = computed(() => s.db.posts.find((a) => a.id === route.params.id)),
  i = ref(0),
  router = useRouter(),
  viewer = computed(() => route.query.view === 'photo'),
  input = ref<InstanceType<typeof Discussion>>()
async function withdraw() {
  const post = n.value
  if (
    !post ||
    post.author !== s.me.id ||
    !(await ask('将从发现、搜索和收藏中移除这篇分享及评论，原始行程和私人手帐会保留。', '撤回分享'))
  )
    return
  if (!(await s.write('/publications/' + post.id, undefined, 'DELETE'))) return
  s.db.posts = s.db.posts.filter((p) => p.id !== post.id)
  for (const user of s.db.users) {
    user.favorites = user.favorites.filter((id) => id !== post.id)
    user.likes = user.likes.filter((id) => id !== post.id)
  }
  router.replace({ path: '/me', query: { tab: '笔记' } })
  s.say('已撤回分享')
}
function expand() {
  router.push({ query: { ...route.query, view: 'photo' }, state: { fromNote: true } })
}
function closeViewer() {
  if (router.options.history.state.fromNote) router.back()
  else router.replace({ query: { ...route.query, view: undefined } })
}
</script>
<template>
  <Back to="/discover" />
  <div v-if="n" class="split storyPage">
    <div class="storyPhotos">
      <PhotoGallery
        v-if="n.images.length"
        :key="n.id"
        v-model="i"
        :images="n.images"
        :alt="n.title"
        :captions="n.captions"
        :hint-key="s.me.id + ':' + n.id"
        @expand="expand"
      />
      <PhotoGallery
        v-if="viewer"
        v-model="i"
        :images="n.images"
        :alt="n.title"
        viewer
        :hint-key="s.me.id + ':' + n.id"
        :captions="n.captions"
        @close="closeViewer"
      />
    </div>
    <div class="stack storyBody">
      <div class="row">
        <Photo class="avatar" :name="s.user(n.author).avatar" />
        <div class="grow">
          <b>{{ s.user(n.author).name }}</b><small
            >{{ s.place(n.place).name }} · {{ n.kind || '笔记'
            }}<template v-if="s.online && n.author === s.me.id">
              · {{ audienceName(n.audience) }}</template
            ></small
          >
        </div>
        <VButton v-if="n.author !== s.me.id" class="text" @click="s.react('follows', n.author)">
          <UserCheck v-if="s.me.follows.includes(n.author)" /><UserPlus v-else />{{
            s.me.follows.includes(n.author) ? '已关注' : '关注'
          }}
        </VButton>
        <RouterLink
          v-if="s.online && n.author !== s.me.id"
          class="icon"
          :to="'/conversations/' + n.author"
          aria-label="发私信"
          ><Mail
        /></RouterLink>
        <StoryOptions v-if="s.online" :post="n" />
      </div>
      <h1>
        <span v-for="(phrase, k) in n.title.split(/(?<=[，。！？：])/u)" :key="k">{{ phrase }}</span>
      </h1>
      <p class="storyText" v-if="n.body">{{ n.body }}</p>
      <div v-if="n.stages" class="publicRoute">
        <div v-for="(stops, i) in n.stages" :key="i">
          <b>第 {{ i + 1 }} 天</b>
          <div>
            <RouterLink v-for="(stop, k) in stops" :key="k" :to="'/places/' + stop">{{
              s.place(stop).name
            }}</RouterLink>
          </div>
        </div>
      </div>
      <div v-if="n.excerpts?.length" class="publicPaper">
        <p v-for="(excerpt, i) in n.excerpts" :key="i">{{ excerpt }}</p>
      </div>
      <StoryTags :post="n" />
      <PlaceSummary :id="n.place" />
      <div class="row reactions">
        <VButton
          class="like"
          :aria-label="'点赞 ' + (n.likes + s.likes(n.id))"
          :aria-pressed="s.me.likes.includes(n.id)"
          @click="s.react('likes', n.id)"
        >
          <Heart />{{ n.likes + s.likes(n.id) }}</VButton
        ><VButton
          class="text"
          :aria-pressed="s.me.favorites.includes(n.id)"
          @click="s.react('favorites', n.id)"
        >
          <Bookmark />{{ s.me.favorites.includes(n.id) ? '已收藏' : '收藏' }}
        </VButton>
        <VButton class="text" :aria-label="'评论，' + n.comments.length + ' 条'" @click="input?.focus()">
          <MessageCircle />{{ n.comments.length || '评论' }}
        </VButton>
      </div>
      <RouterLink class="soft" :to="'/assistant?note=' + n.id"
        ><Sparkles />{{
          n.stages ? '用这条路线规划行程' : n.excerpts ? '从手帐提取行程' : '从笔记提取行程'
        }}</RouterLink
      >
      <VButton v-if="s.me.id === n.author" class="text" @click="withdraw">撤回分享</VButton>
      <Discussion :key="n.id" ref="input" type="post" :target="n.id" :author="n.author" />
    </div>
  </div>
  <p v-else class="empty">笔记不存在</p>
</template>
<style scoped>
.mention {
  color: var(--action);
  margin-right: 0.4em;
}
.storyBody > .row:first-child {
  gap: 8px;
}
.storyBody > .row:first-child .grow {
  min-width: 0;
  overflow-wrap: anywhere;
}
.storyText,
.publicPaper p {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.publicRoute > div {
  display: grid;
  grid-template-columns: 72px 1fr;
  align-items: baseline;
  border-top: 1px solid var(--line);
}
.publicRoute b {
  font-size: 14px;
  color: var(--glacier);
}
.publicRoute a + a:before {
  content: '·';
  margin-inline: 6px;
  color: var(--dim);
}
.publicPaper {
  padding: 20px 24px;
  background: var(--parchment);
  border-radius: 3px 16px 3px 3px;
  line-height: 2;
  font-family: var(--serif);
  font-size: 17px;
}
.publicPaper p + p {
  margin-top: 16px;
  padding-top: 16px;
  border-top: 1px dashed #b5ab94;
}
.storyPage {
  margin-top: 8px;
}
.storyBody {
  gap: 14px;
}
.storyBody .grow small {
  display: block;
}
.storyBody h1 {
  font-size: clamp(24px, 2.1vw, 32px);
  margin-top: 8px;
  text-wrap: balance;
}
.storyBody h1 span {
  display: inline-block;
  max-width: 100%;
  vertical-align: top;
}
.storyText {
  line-height: 1.92;
  letter-spacing: 0.015em;
}
.storyBody .reactions {
  gap: 24px;
}
.reactions button {
  font-size: 15px;
  font-weight: 500;
}
.storyBody :deep(.line) {
  border-top: 1px solid var(--line);
  border-bottom: 0;
}
.storyBody h2 {
  font-size: 18px;
  margin-top: 18px;
}
@media (min-width: 861px) {
  .storyPhotos {
    position: sticky;
    top: 24px;
  }
  .storyBody {
    max-width: 570px;
  }
}
@media (max-width: 500px) {
  .storyPage {
    margin-top: 0;
    gap: 16px;
  }
  .storyBody {
    gap: 10px;
  }
  .storyBody h1 {
    font-size: 23px;
  }
  .storyBody input {
    scroll-margin-block: 110px;
  }
  .storyBody .avatar {
    width: 40px;
    height: 40px;
  }
  .storyBody .reactions {
    gap: 20px;
  }
}
</style>
