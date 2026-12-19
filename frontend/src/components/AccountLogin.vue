<script setup lang="ts">
import { ref } from 'vue'
import AccountSecurity from './AccountSecurity.vue'
import { account, request, signIn, signOut, sessionMessage } from '../api'
import { LogOut } from 'lucide-vue-next'
const code = ref(''),
  notice = ref('')
const mode = ref<'login' | 'register' | 'recover'>('login')
const username = ref(''),
  password = ref(''),
  busy = ref(false),
  error = ref('')
function switchMode(recover = false) {
  mode.value = recover ? 'recover' : mode.value === 'login' ? 'register' : 'login'
  code.value = notice.value = ''
  error.value = ''
  password.value = ''
}
async function submit() {
  if (busy.value) return
  if (!/^[a-zA-Z0-9_]{3,32}$/.test(username.value.trim())) {
    error.value = '用户名需为 3–32 位字母、数字或下划线。'
    return
  }
  if (
    password.value.trim() === '' ||
    password.value.length < 8 ||
    new TextEncoder().encode(password.value).length > 72
  ) {
    error.value = '密码至少 8 个字符，最多 72 字节。'
    return
  }
  busy.value = true
  error.value = ''
  try {
    if (mode.value === 'recover') {
      await request('/auth/recover', 'POST', {
        username: username.value.trim(),
        code: code.value.trim(),
        password: password.value,
      })
      switchMode()
      busy.value = false
      notice.value = '密码已重置。请重新登录，并生成新的恢复码。'
      return
    }
    await signIn(mode.value, username.value.trim(), password.value)
  } catch (e) {
    error.value = (e as Error).message
    busy.value = false
  }
}
</script>
<template>
  <section class="loginArea">
    <template v-if="account">
      <div class="row between">
        <b>@{{ account.username }}</b
        ><VButton class="text" @click="signOut"><LogOut />退出登录</VButton>
      </div>
      <p class="meta">行程、手帐与社区已连接 Vista。手帐默认仅自己可见。</p>
    </template>
    <form v-else class="stack" @submit.prevent="submit">
      <div class="row between">
        <h2>{{ mode === 'login' ? '登录 Vista' : mode === 'recover' ? '找回密码' : '注册 Vista' }}</h2>
        <VButton class="text" type="button" :disabled="busy" @click="switchMode()">{{
          mode === 'login' ? '创建账号' : '已有账号，去登录'
        }}</VButton>
      </div>
      <p class="meta">
        {{
          mode === 'recover'
            ? '请输入之前在账号安全中保存的一次性恢复码。重置成功后，所有设备都会退出登录。'
            : notice || sessionMessage || '登录后同步行程、手帐与社区内容。本机演示数据单独保留。'
        }}
      </p>
      <label
        >用户名<VInput
          v-model="username"
          unstyled
          autocomplete="username"
          maxlength="32"
          placeholder="字母、数字或下划线"
          required
      /></label>
      <label v-if="mode === 'recover'"
        >恢复码<VInput
          v-model.trim="code"
          autocomplete="off"
          required
          maxlength="64"
          placeholder="粘贴一次性恢复码"
      /></label>
      <label
        >{{ mode === 'recover' ? '新密码' : '密码'
        }}<VInput
          v-model="password"
          unstyled
          type="password"
          :autocomplete="mode === 'login' ? 'current-password' : 'new-password'"
          placeholder="至少 8 个字符"
          required
      /></label>
      <p v-if="error" class="warning" role="alert">{{ error }}</p>
      <VButton class="primary" :disabled="busy">{{
        busy ? '请稍候…' : mode === 'login' ? '登录' : mode === 'recover' ? '重置密码' : '注册并登录'
      }}</VButton>
      <VButton type="button" v-if="mode === 'login'" class="text" @click="switchMode(true)"
        >忘记密码</VButton
      >
      <RouterLink v-if="mode === 'login'" class="text" to="/explore"
        >以游客身份浏览公开旅行志</RouterLink
      >
    </form>
  </section>
  <AccountSecurity v-if="account" />
</template>
<style scoped>
.loginArea {
  padding-bottom: 22px;
  border-bottom: 1px solid var(--line);
  margin-bottom: 25px;
}
.loginArea h2 {
  font-size: 20px;
}
.loginArea .stack {
  gap: 12px;
}
.loginArea .primary {
  background: var(--glacier);
}
</style>
