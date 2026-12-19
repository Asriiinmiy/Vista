<script setup lang="ts">
import { vImpression } from '../discovery'
import Sheet from './Sheet.vue'
import { ref, nextTick } from 'vue'
import { saved } from '../api'
import { Ellipsis, Heart, MapPin, Bookmark, Images, Map, BookOpen } from 'lucide-vue-next'
import StoryTags from './StoryTags.vue'
import type { Post } from '../model'
import { useStore } from '../store'
import { vPhotoGlass } from '../glass'

const s = useStore()
defineProps<{ posts: Post[]; recommend?: boolean; record?: (id: string) => void }>()
const active = ref<Post>()
async function skip(n: Post) {
  s.me.skipped = [n.id, ...(s.me.skipped || []).filter((id) => id !== n.id)].slice(0, 500)
  active.value = undefined
  s.say('已减少类似推荐，可在兴趣偏好里恢复', '/settings/interests')
  await sync()
}
async function sync() {
  if (s.online) {
    await nextTick()
    if (await saved('settings')) await s.refresh()
  }
}
</script>
<template>
  <div v-if="posts.length" class="postGrid">
    <article
      v-for="n in posts"
      :key="n.id"
      class="post"
      :data-post-id="n.id"
      v-impression="record ? () => record?.(n.id) : undefined"
      v-photo-glass="n.images[0]"
    >
      <RouterLink :to="'/notes/' + n.id"
        ><div class="cover">
          <Photo :name="n.images[0]" :alt="n.title" /><span v-if="n.kind === '行程'"
            ><Map />行程 · {{ n.stages?.length }} 天</span
          ><span v-else-if="n.kind === '手帐'"><BookOpen />手帐</span
          ><span v-else><MapPin />{{ s.place(n.place).name }}</span
          ><Images v-if="n.images.length > 1" class="photoStack" aria-label="多张照片" />
        </div>
        <h3>{{ n.title }}</h3></RouterLink
      >
      <VButton
        class="save icon"
        :aria-label="'收藏 ' + n.title"
        :aria-pressed="s.me.favorites.includes(n.id)"
        @click="s.react('favorites', n.id)"
      >
        <span class="glass" data-pill><Bookmark /></span>
      </VButton>
      <StoryTags :post="n" compact />
      <div class="row between">
        <small class="row"
          ><Photo class="mini" :name="s.user(n.author).avatar" />{{ s.user(n.author).name }}</small
        ><VButton
          v-if="recommend && n.author !== s.me.id"
          aria-label="推荐选项"
          class="icon moreReason"
          @click="active = n"
          ><Ellipsis /></VButton
        ><VButton
          class="like"
          :aria-label="'点赞 ' + (n.likes + s.likes(n.id))"
          :aria-pressed="s.me.likes.includes(n.id)"
          @click="s.react('likes', n.id)"
        >
          <Heart />{{ n.likes + s.likes(n.id) }}
        </VButton>
      </div>
    </article>
  </div>
  <slot v-else name="empty" />
  <Sheet v-if="active" title="为什么推荐这篇" @close="active = undefined">
    <p>{{ active.reason || (s.me.noPersonal ? '近期作品' : '参考主题偏好和作品热度') }}</p>
    <VButton class="soft" @click="skip(active)">少看类似内容</VButton>
    <RouterLink class="text" to="/settings/interests">管理兴趣偏好</RouterLink>
  </Sheet>
</template>
<style scoped>
.post .moreReason {
  margin-left: auto;
  flex: none;
  width: 34px;
  min-height: 38px;
}
.post .row.between {
  gap: 4px;
}
.post small.row {
  overflow: hidden;
  white-space: nowrap;
  min-width: 0;
}
.post .like {
  flex: none;
}
.cover .photoStack {
  position: absolute;
  bottom: 14px;
  right: 16px;
  color: white;
  z-index: 1;
  height: 18px;
}
@media (max-width: 860px) {
  .cover .photoStack {
    right: 10px;
    bottom: 9px;
    height: 16px;
    width: 16px;
  }
}
</style>
