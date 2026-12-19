<script setup lang="ts">
import { ref, watch } from 'vue'
import { request } from '../api'
import { useStore } from '../store'
const s = useStore()
type Invite = {
  title: string
  nickname: string
  permission: string
  trip_id: string
  invitation: string
}
const invitations = ref<Invite[]>([]),
  error = ref(''),
  busy = ref(false)
async function load() {
  try {
    invitations.value = await request('/me/invitations')
    error.value = ''
  } catch {
    error.value = '邀请读取失败，点此重试'
  }
}
watch(() => s.messages.length, load, { immediate: true })
async function reply(v: Invite, action: string) {
  busy.value = true
  if (!(await s.write('/trips/' + v.trip_id + '/members', { action, invitation: v.invitation })))
    s.say('邀请已更新，请检查是否过期或撤回')
  await load()
  busy.value = false
}
</script>
<template>
  <VButton v-if="error" class="text" @click="load">{{ error }}</VButton>
  <div class="paper stack" v-for="v in invitations" :key="v.invitation">
    <b>{{ v.nickname }} 邀你同行 · {{ v.title }}</b
    ><small>{{ v.permission === 'edit' ? '可以增删修改共享景点' : '仅可查看共享安排' }}</small>
    <div class="row">
      <VButton :disabled="busy" class="primary" @click="reply(v, 'accept')">接受邀请</VButton
      ><VButton :disabled="busy" class="text" @click="reply(v, 'decline')">婉拒</VButton>
    </div>
  </div>
</template>
