<script setup lang="ts">
import { computed } from 'vue'
import { parseTags, tagError } from '../stories'
const text = defineModel<string>({ required: true })
const tags = computed(() => parseTags(text.value))
const suggestions = ['攻略', '安利', '避雷', '周末出逃', '旅行碎片']
function toggle(t: string) {
  const next = tags.value.includes(t) ? tags.value.filter((x) => x !== t) : [...tags.value, t]
  text.value = next.map((x) => '#' + x).join(' ')
}
</script>
<template>
  <div class="tagEditor">
    <label
      >话题标签<VInput
        unstyled
        v-model="text"
        maxlength="150"
        placeholder="#日照金山 #云南自驾"
        @keydown.enter.prevent
    /></label>
    <small :class="{ warning: tagError(tags) }">{{
      tagError(tags) || '用空格或 # 分隔，最多 5 个'
    }}</small>
    <div class="tagSuggestions">
      <VButton
        v-for="t in suggestions"
        :key="t"
        type="button"
        :aria-pressed="tags.includes(t)"
        :disabled="tags.length >= 5 && !tags.includes(t)"
        @click="toggle(t)"
        >#{{ t }}</VButton
      >
    </div>
  </div>
</template>
<style scoped>
.tagSuggestions {
  display: flex;
  flex-wrap: wrap;
  gap: 0 14px;
}
.tagSuggestions button {
  font-size: 14px;
  color: var(--dim);
}
.tagSuggestions [aria-pressed='true'] {
  color: var(--glacier);
  font-weight: 700;
}
</style>
