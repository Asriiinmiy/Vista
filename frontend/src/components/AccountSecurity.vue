<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  Check,
  ChevronRight,
  Copy,
  History,
  KeyRound,
  LockKeyhole,
  MonitorSmartphone,
  UserRoundMinus,
} from 'lucide-vue-next'
import { account, request, clearSession } from '../api'
import { ask } from '../confirm'
import { useStore } from '../store'
import Sheet from './Sheet.vue'

interface Session {
  id: string
  started: number
  expires: number
  revoked?: number
  device: string
}
interface Overview {
  current: string
  sessions: Session[]
  failures: { device: string; attempted: number }[]
  recovery: boolean
}
const state = ref<Overview>()
const panel = ref('')
const actions = ['修改密码', '账号恢复码', '登录记录', '注销账号']
const icons = [LockKeyhole, KeyRound, History, UserRoundMinus]
const password = ref(''),
  next = ref(''),
  secret = ref(''),
  error = ref(''),
  busy = ref(false),
  copied = ref(false)
const s = useStore()
const active = computed(
  () => state.value?.sessions.filter((session) => !session.revoked && session.expires > s.now) || [],
)
const date = (t: number) =>
  new Date(t).toLocaleString('zh-CN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
const history = computed(() =>
  [
    ...(state.value?.sessions || []).map((row) => ({
      label: row.revoked ? '已退出' : row.expires <= s.now ? '已过期' : '登录成功',
      time: row.started,
      device: row.device,
    })),
    ...(state.value?.failures || []).map((row) => ({
      label: '验证未通过',
      time: row.attempted,
      device: row.device,
    })),
  ].sort((a, b) => b.time - a.time),
)
async function load() {
  error.value = ''
  try {
    state.value = await request<Overview>('/me/security')
  } catch (e) {
    error.value = (e as Error).message
  }
}
onMounted(load)
function show(name = '') {
  if (busy.value) return
  error.value = password.value = next.value = secret.value = ''
  copied.value = false
  panel.value = name
}
async function revoke(id: string) {
  if (!(await ask(id === 'others' ? '其他设备需要重新登录。' : '这台设备需要重新登录。', '确认退出')))
    return
  busy.value = true
  try {
    await request('/me/sessions/' + id, 'DELETE')
    await load()
    s.say('已退出所选会话')
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
async function submit() {
  if (busy.value) return
  const action = panel.value
  if (
    action === actions[0] &&
    (next.value.length < 8 ||
      new TextEncoder().encode(next.value).length > 72 ||
      next.value === password.value)
  ) {
    error.value = '请使用不同于当前密码的新密码，至少 8 个字符，最多 72 字节。'
    return
  }
  if (
    action === actions[3] &&
    !(await ask(
      '确认注销 @' + account?.username + '？个人行程和手帐将被删除，此操作无法撤销。',
      '永久注销',
    ))
  )
    return
  busy.value = true
  error.value = ''
  try {
    if (action === actions[1]) {
      const result = await request<{ code: string }>('/me/recovery', 'POST', { current: password.value })
      secret.value = result.code
      password.value = ''
      if (state.value) state.value.recovery = true
    } else {
      await request(action === actions[0] ? '/me/password' : '/me/close', 'POST', {
        current: password.value,
        ...(action === actions[0] ? { password: next.value } : {}),
      })
      clearSession(action === actions[0] ? '密码已修改，请重新登录。' : '账号已注销。')
    }
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
async function copy() {
  try {
    await navigator.clipboard.writeText(secret.value)
    copied.value = true
  } catch {
    error.value = '请选中恢复码后手动复制。'
  }
}
</script>
<template>
  <section class="security">
    <h2>账号安全</h2>
    <VButton
      v-for="(name, index) in actions"
      :key="name"
      :aria-label="name"
      class="securityRow row"
      @click="show(name)"
    >
      <component :is="icons[index]" aria-hidden="true" />
      <span class="grow">{{ name }}</span>
      <small v-if="index === 1 && state">{{ state.recovery ? '已生成' : '未设置' }}</small>
      <ChevronRight aria-hidden="true" />
    </VButton>
    <div class="row between devices">
      <h2>登录设备</h2>
      <VButton
        v-if="active.some((x) => x.id !== state?.current)"
        class="text"
        :disabled="busy"
        @click="revoke('others')"
        >退出其他设备</VButton
      >
    </div>
    <p v-if="!state && !error" class="meta" role="status">正在读取登录记录…</p>
    <div v-for="item in active" :key="item.id" class="securityRow row">
      <MonitorSmartphone aria-hidden="true" />
      <div class="grow">
        {{ item.device }}<small>{{ date(item.started) }} 登录</small>
      </div>
      <small v-if="item.id === state?.current">当前会话</small>
      <VButton v-else class="text" :disabled="busy" @click="revoke(item.id)">退出设备</VButton>
    </div>
    <p v-if="!panel && error" class="warning" role="alert">
      {{ error }} <VButton class="text" @click="load">重试</VButton>
    </p>
    <Sheet v-if="panel" :title="panel" @close="show()">
      <template v-if="panel === actions[2]">
        <p class="meta">按本地时间显示最近的登录和验证记录。</p>
        <div v-for="(item, i) in history" :key="i" class="securityRow row">
          <span class="grow"
            >{{ item.device }}<small>{{ date(item.time) }}</small></span
          ><small>{{ item.label }}</small>
        </div>
      </template>
      <div v-else-if="secret" class="stack">
        <p>恢复码只显示一次。请保存在自己的密码管理器里，避免与他人分享。</p>
        <output class="code">{{ secret }}</output>
        <VButton class="outline" @click="copy"
          ><Check v-if="copied" /><Copy v-else />{{ copied ? '已复制' : '复制恢复码' }}</VButton
        >
        <VButton class="primary" @click="show()">我已保存</VButton>
      </div>
      <form v-else class="stack" @submit.prevent="submit">
        <p v-if="panel === actions[0]" class="meta">
          修改后，所有设备都需要重新登录。原恢复码同时失效。
        </p>
        <p v-else-if="panel === actions[1]" class="meta">
          忘记密码时，用用户名和一次性恢复码重新设置密码。生成新码会立即替换原码。
        </p>
        <p v-else class="warning">
          注销将撤回作品、退出小组，删除私人手帐、照片、行程和消息。曾发送的评论和群聊记录保留为「已注销」，用户名不能再次使用。
        </p>
        <input type="text" hidden readonly autocomplete="username" :value="account?.username" />
        <label
          >当前密码<VInput type="password" autocomplete="current-password" required v-model="password"
        /></label>
        <label v-if="panel === actions[0]"
          >新密码<VInput
            type="password"
            autocomplete="new-password"
            required
            minlength="8"
            v-model="next"
            placeholder="至少 8 个字符"
        /></label>
        <VButton :class="panel === actions[3] ? 'danger' : 'primary'" :disabled="busy">{{
          busy
            ? '处理中…'
            : panel === actions[1]
              ? '生成恢复码'
              : panel === actions[0]
                ? '保存新密码'
                : '注销账号'
        }}</VButton>
      </form>
      <p v-if="error" class="warning" role="alert">{{ error }}</p>
    </Sheet>
  </section>
</template>
<style scoped>
.security h2 {
  font-size: 19px;
  font-weight: 600;
}
.securityRow {
  width: 100%;
  min-height: 62px;
  gap: 14px;
  text-align: left;
  border-bottom: 1px solid var(--line);
  padding: 12px 0;
  overflow-wrap: anywhere;
}
.securityRow small {
  display: block;
  color: var(--dim);
  font-size: 13px;
  line-height: 1.65;
}
.securityRow svg {
  width: 19px;
  flex: none;
}
.securityRow .grow {
  min-width: 0;
}
.devices {
  margin-top: 32px;
}
.code {
  padding: 18px;
  background: var(--mist);
  font-size: 18px;
  letter-spacing: 0.04em;
  line-height: 1.7;
  overflow-wrap: anywhere;
  user-select: all;
  border-radius: 10px;
}
</style>
