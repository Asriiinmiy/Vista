<script setup lang="ts">
import { computed, ref } from 'vue'
import { Ellipsis, Check, FolderOpen, Plus } from 'lucide-vue-next'
import { useStore } from '../store'
import { audiences, useLibrary } from '../library'
import type { Post } from '../model'
import Sheet from './Sheet.vue'
const props = defineProps<{ post: Post }>()
const s = useStore(),
  library = useLibrary(),
  open = ref(false),
  name = ref(''),
  reason = ref(''),
  audience = ref('community')
const own = computed(() => props.post.author === s.me.id)
async function show() {
  reason.value = name.value = ''
  audience.value = props.post.audience || 'community'
  open.value = true
  await library.load()
}
async function create() {
  if (name.value.trim() && (await library.change('/folders', 'POST', { name: name.value.trim() })))
    name.value = ''
}
async function submit() {
  const path = '/posts/' + props.post.id
  if (own.value) {
    if (!(await s.write(path + '/visibility', { audience: audience.value }, 'PUT'))) return
    s.say('已更新可见范围')
  } else {
    if (!reason.value.trim() || !(await s.write(path + '/report', { reason: reason.value }))) return
    s.say('已收到举报，感谢反馈')
  }
  open.value = false
}
</script>
<template>
  <VButton class="icon" aria-label="作品选项" @click="show"><Ellipsis /></VButton>
  <Sheet v-if="open" title="作品选项" @close="open = false">
    <div class="stack">
      <h3>加入收藏夹</h3>
      <VButton
        v-for="f in library.folders"
        class="row line"
        :key="f.id"
        :aria-pressed="f.posts.includes(post.id)"
        @click="library.file(f, post.id)"
      >
        <FolderOpen /><span class="grow">{{ f.name }}</span
        ><Check v-if="f.posts.includes(post.id)" />
      </VButton>
      <form class="row" @submit.prevent="create">
        <VInput
          aria-label="收藏夹名称"
          v-model="name"
          maxlength="32"
          placeholder="新建收藏夹"
          required
        />
        <VButton class="outline" aria-label="创建收藏夹" :disabled="!name.trim()"><Plus /></VButton>
      </form>
      <p v-if="library.error" role="alert" class="warning">{{ library.error }}</p>
      <p class="meta">加入收藏夹也会收藏这篇作品。移出文件夹不会取消收藏。</p>
      <form class="stack" @submit.prevent="submit">
        <template v-if="own">
          <label>谁可以看<VSelect v-model="audience" ariaLabel="谁可以看" :choices="audiences" /></label>
          <small v-if="audience === 'public'"
            >文字、图片和昵称将出现在游客页。评论仅限登录后查看。</small
          >
          <VButton class="primary" :disabled="s.syncing || audience === post.audience"
            >保存可见范围</VButton
          >
        </template>
        <template v-else>
          <label
            >举报作品<VText
              v-model="reason"
              placeholder="说明具体问题，最多 300 字"
              maxlength="300"
              required
          /></label>
          <VButton class="outline" :disabled="s.syncing || !reason.trim()">提交举报</VButton>
        </template>
      </form>
    </div>
  </Sheet>
</template>
