<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { ExternalLink } from 'lucide-vue-next'
import { useStore } from '../store'
import { request } from '../api'
import { fmt } from '../clock'
import Sheet from './Sheet.vue'
const props = defineProps<{ place?: string }>()
type Notice = {
  id: string
  place?: string
  message: string
  source: string
  expires: number
  created: number
}
type Case = { id: string; title: string; explanation: string; appeal?: string; decision?: string }
const s = useStore(),
  notices = ref<Notice[]>([]),
  cases = ref<Case[]>([]),
  id = ref(''),
  text = ref(''),
  error = ref('')
async function load() {
  if (!s.online) return
  try {
    notices.value = await request('/me/bulletins')
    if (!props.place) cases.value = await request('/me/cases')
  } catch (e) {
    error.value = (e as Error).message
  }
}
async function send() {
  try {
    await request('/me/cases/' + id.value, 'POST', { text: text.value })
    id.value = ''
    text.value = ''
    await load()
  } catch (e) {
    s.writeError = (e as Error).message
  }
}
onMounted(load)
</script>
<template>
  <p v-if="error" role="alert">{{ error }}</p>
  <aside
    v-for="b in notices.filter((n) => (n.place || '') === (place || '') && n.expires > s.now)"
    :key="b.id"
  >
    <small
      >{{ place ? '景区公告' : '望野公告' }} · {{ fmt(b.created, 'MM/dd HH:mm') }} 发布 ·
      {{ fmt(b.expires, 'MM/dd HH:mm') }} 截止</small
    >
    <p>{{ b.message }}</p>
    <a v-if="b.source" :href="b.source" target="_blank" rel="noopener noreferrer" class="text"
      >查看来源 <ExternalLink
    /></a>
  </aside>
  <aside v-for="c in cases" :key="c.id">
    <small>内容已下架 · {{ c.title }}</small>
    <p>{{ c.explanation }}</p>
    <VButton v-if="!c.appeal" class="text" @click="id = c.id">提交申诉</VButton>
    <small v-else>{{ c.decision ? '复核结果 · ' + c.decision : '等待复核' }}</small>
  </aside>
  <Sheet v-if="id" title="提交申诉" @close="id = ''">
    <form class="stack" @submit.prevent="send">
      <label>需要复核的情况<VText v-model.trim="text" required maxlength="300" /></label
      ><VButton class="primary" :disabled="!text">发送申诉</VButton>
    </form>
  </Sheet>
</template>
<style scoped>
aside {
  margin: 14px 0;
  background: #f3f7fb;
  padding: 16px 18px;
  border-radius: 14px;
  overflow-wrap: anywhere;
}
p {
  margin: 6px 0;
  white-space: pre-line;
}
</style>
