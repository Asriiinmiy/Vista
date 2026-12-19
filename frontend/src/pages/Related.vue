<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Search, X } from 'lucide-vue-next'
import PostGrid from '../components/PostGrid.vue'
import QuietState from '../components/QuietState.vue'
import { useRelated } from '../related'
import { useStore } from '../store'
import { tagsOf } from '../stories'
const route = useRoute(),
  router = useRouter(),
  s = useStore()
const id = String(route.params.id)
const p = computed(() => s.place(id))
const { groups } = useRelated(() => id)
const group = computed(() => groups.value.find((g) => g.kind === route.query.kind) || groups.value[0])
const sorts = ['热门', '最新', '评论最多']
const sort = computed(() => sorts.find((v) => v === route.query.sort) || sorts[0])
const text = ref(typeof route.query.q === 'string' ? route.query.q : '')
const limit = computed(() => Math.max(12, Math.floor(Number(route.query.limit) || 12)))
const posts = computed(() => {
  const query = text.value.trim().toLowerCase().replace(/^#/, '')
  const rows =
    group.value?.items.filter((n) =>
      [n.title, n.body, ...tagsOf(n), s.user(n.author)?.name].join(' ').toLowerCase().includes(query),
    ) || []
  if (sort.value === '最新') rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
  if (sort.value === '评论最多') rows.sort((a, b) => b.comments.length - a.comments.length)
  return rows
})
function change(key: string, value: string) {
  const query = { ...route.query, [key]: value || undefined }
  if (key !== 'limit') delete query.limit
  router.replace({ query })
}
watch(text, (q) => change('q', q))
</script>
<template>
  <Back :to="p ? '/places/' + id : '/places'" />
  <section v-if="p" class="relatedPage">
    <div class="row relatedHead">
      <Photo :name="p.photo" :alt="p.name" />
      <div>
        <small>{{ p.city }} · 旅行分享</small>
        <h1>{{ p.name }}</h1>
      </div>
    </div>
    <div class="row between groupBar">
      <div class="chips" aria-label="作品类型">
        <VButton
          v-for="g in groups"
          :key="g.kind"
          :aria-pressed="group === g"
          :class="{ on: group === g }"
          @click="change('kind', g.kind)"
          >{{ g.kind }} {{ g.items.length }}</VButton
        >
      </div>
      <VSelect
        :model-value="sort"
        ariaLabel="作品排序"
        :choices="sorts"
        @update:model-value="change('sort', String($event))"
      />
    </div>
    <label class="row find"
      ><Search /><VInput
        unstyled
        v-model="text"
        maxlength="60"
        placeholder="搜索标题、正文、作者或标签"
        aria-label="搜索相关分享" /><VButton
        v-if="text"
        class="icon"
        aria-label="清空搜索"
        @click="text = ''"
        ><X /></VButton
    ></label>
    <PostGrid v-if="posts.length" :posts="posts.slice(0, limit)" />
    <QuietState v-else :title="text ? '没有找到相关分享' : '这里还没有公开分享'"
      ><VButton v-if="text" class="text" @click="text = ''">清空搜索</VButton></QuietState
    >
    <VButton
      v-if="posts.length > limit"
      class="soft showMore"
      @click="change('limit', String(limit + 12))"
      >再看 {{ Math.min(12, posts.length - limit) }} 篇</VButton
    >
  </section>
  <QuietState v-else title="未找到景点" />
</template>
<style scoped>
.relatedPage {
  max-width: 1120px;
  margin: 22px auto 54px;
}
.relatedHead {
  gap: 16px;
  margin: 12px 0 22px;
}
.relatedHead img {
  width: 78px;
  height: 78px;
  object-fit: cover;
  border-radius: 20px;
}
.relatedHead h1 {
  margin: 3px 0 0;
}
.groupBar {
  gap: 12px;
}
.groupBar .vistaSelect {
  flex: none;
  width: 118px;
}
.groupBar .chips button {
  padding: 0 10px;
}
.groupBar .chips button.on {
  background: #eaf3fa;
  color: #163853;
  font-weight: 650;
  border-radius: 14px;
}
.find {
  background: #f3f6f8;
  border-radius: 14px;
  gap: 8px;
  padding: 0 12px;
  margin: 12px 0 24px;
}
.find input {
  min-width: 0;
  flex: 1;
  background: none;
  border: none;
  padding: 0;
  min-height: 46px;
}
.find input:focus,
.find input:focus-visible {
  box-shadow: none;
  outline: none;
}
.find:focus-within {
  outline: 2px solid var(--action);
}
.find svg {
  width: 18px;
  color: var(--dim);
}
.showMore {
  display: flex;
  margin: 24px auto;
}
@media (max-width: 540px) {
  .groupBar .vistaSelect {
    width: 104px;
  }
  .groupBar .chips {
    gap: 2px;
  }
  .relatedHead img {
    width: 60px;
    height: 60px;
  }
  .groupBar .chips button {
    padding-inline: 8px;
    font-size: 14px;
  }
}
</style>
