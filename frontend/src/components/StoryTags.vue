<script setup lang="ts">
import { tagsOf } from '../stories'
import { useStore } from '../store'
import type { Post } from '../model'
defineProps<{ post: Post; compact?: boolean }>()
const s = useStore()
function search(tag: string) {
  s.filters.q = '#' + tag
  s.open('搜索')
}
</script>
<template>
  <div class="storyTags" :class="{ compact }">
    <VButton
      type="button"
      v-for="tag in tagsOf(post).slice(0, compact ? 2 : undefined)"
      :key="tag"
      @click="search(tag)"
      ><span>#{{ tag }}</span></VButton
    >
  </div>
</template>
<style scoped>
.storyTags {
  display: flex;
  flex-wrap: wrap;
  gap: 0 12px;
  color: var(--glacier);
  font-size: 15px;
  line-height: 1.3;
}
.storyTags button {
  justify-content: start;
  max-width: 100%;
}
.storyTags span {
  overflow-wrap: anywhere;
}
.compact {
  flex-wrap: nowrap;
  gap: 8px;
  font-size: 13px;
  margin-block: -6px -5px;
}
.compact button {
  max-width: 100%;
  min-width: 44px;
}
.compact span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.storyTags button:hover {
  text-decoration: underline;
  text-underline-offset: 4px;
}
@media (max-width: 860px) {
  .compact {
    font-size: 12px;
    margin-block: -6px -5px;
  }
}
</style>
