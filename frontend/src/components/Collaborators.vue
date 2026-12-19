<script setup lang="ts">
import { ref } from 'vue'
import { useStore } from '../store'
import { request } from '../api'
import { ask } from '../confirm'
import type { Trip } from '../model'
const props = defineProps<{ trip: Trip }>()
const s = useStore(),
  q = ref(''),
  role = ref('edit'),
  error = ref(''),
  busy = ref(false)
const matches = ref<{ name: string; avatar: string; id: string }[]>([])
async function search() {
  if (!q.value.trim()) return
  busy.value = true
  try {
    matches.value = await request('/me/companions?q=' + encodeURIComponent(q.value.trim()))
    error.value = matches.value.length ? '' : '未找到用户，试试完整账号'
  } catch {
    error.value = '搜索失败，请重试'
  } finally {
    busy.value = false
  }
}
async function act(action: string, actor: string, name: string, next = role.value) {
  const prompt =
    action === 'invite'
      ? '邀请 ' + name + ' 以' + (next === 'edit' ? '共创' : '只读') + '身份参与？邀请 7 天有效。'
      : action === 'role'
        ? '更改 ' + name + ' 的权限？'
        : '解除与 ' + name + ' 的行程共享？'
  if (!(await ask(prompt, '确认'))) return
  busy.value = true
  if (await s.write('/trips/' + props.trip.id + '/members', { actor, action, role: next })) {
    matches.value = []
    s.say(action === 'invite' ? '已发送邀请' : '成员已更新')
  }
  busy.value = false
}
</script>
<template>
  <div v-if="!s.online" class="stack">
    <p>登录后可私下邀请朋友一起规划。</p>
    <RouterLink class="soft" to="/settings/account">登录 Vista</RouterLink>
  </div>
  <template v-else>
    <template v-if="trip.owner === s.me.id"
      ><h3>邀请朋友</h3>
      <form class="row" @submit.prevent="search">
        <VInput
          unstyled
          v-model="q"
          maxlength="32"
          placeholder="搜索账号或昵称"
          aria-label="搜索朋友"
        /><VButton class="primary" :disabled="busy">搜索</VButton>
      </form>
      <small
        >只共享勾选的内容。共创者可增删改同时共享时间和地点的未锁定景点。私人备注、手帐和凭证始终保密。</small
      >
      <VSelect
        v-if="matches.length"
        v-model="role"
        ariaLabel="邀请权限"
        :choices="[
          { id: 'edit', name: '一起规划' },
          { id: 'view', name: '仅查看' },
        ]"
      />
      <div class="row" v-for="u in matches" :key="u.id">
        <Photo class="avatar" :name="u.avatar" /><b class="grow">{{ u.name }}</b
        ><VButton
          :disabled="busy || trip.participants?.some((v) => v.id === u.id)"
          class="soft"
          @click="act('invite', u.id, u.name)"
          >邀请</VButton
        >
      </div>
      <small v-if="error">{{ error }}</small></template
    >
    <div v-for="u in trip.participants" :key="u.id" class="row flow">
      <Photo class="avatar" :name="u.avatar" /><b class="grow">{{ u.name }}</b
      ><small>{{ u.state === 'pending' ? '待接受' : u.role === 'edit' ? '共创' : '只读' }}</small>
      <VButton
        v-if="trip.owner === s.me.id && u.state === 'accepted'"
        class="text"
        @click="act('role', u.id, u.name, u.role === 'edit' ? 'view' : 'edit')"
        >设为{{ u.role === 'edit' ? '只读' : '共创' }}</VButton
      >
      <VButton
        v-if="trip.owner === s.me.id || u.id === s.me.id"
        class="danger"
        @click="act('remove', u.id, u.name)"
        >{{ u.id === s.me.id ? '退出' : u.state === 'pending' ? '撤回' : '移除' }}</VButton
      >
    </div>
    <details v-if="trip.changes?.length">
      <summary>最近变更</summary>
      <p v-for="c in trip.changes" :key="c">{{ c }}</p>
    </details>
  </template>
</template>
