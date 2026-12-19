<script setup lang="ts">
import { ref, computed } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router'
import Slider from 'primevue/slider'
import ToggleSwitch from 'primevue/toggleswitch'
import {
  Blend,
  Check,
  ChevronRight,
  UsersRound,
  Compass,
  ShieldCheck,
  Bell,
  SlidersHorizontal,
  MonitorSmartphone,
  Plus,
  PencilLine,
} from 'lucide-vue-next'
import AccountLogin from '../components/AccountLogin.vue'
import StorageCare from '../components/StorageCare.vue'
import TopicPreferences from '../components/TopicPreferences.vue'
import { account, changeAccount } from '../api'
import DemoTools from '../components/DemoTools.vue'
import { useStore } from '../store'
import { uid } from '../clock'
import { toggle } from '../community'
import { ask } from '../confirm'
const s = useStore(),
  route = useRoute(),
  router = useRouter()
const menu = [
  { id: 'profile', title: '个人资料', icon: PencilLine },
  { id: 'account', title: '账号管理', icon: UsersRound },
  { id: 'interests', title: '兴趣偏好', icon: Compass },
  { id: 'privacy', title: '隐私与屏蔽', icon: ShieldCheck },
  { id: 'notifications', title: '通知设置', icon: Bell },
  { id: 'display', title: '界面外观', icon: Blend },
  ...(account ? [] : [{ id: 'demo', title: '演示设置', icon: SlidersHorizontal }]),
]
const tints = [
  { key: 'lightGlass', label: '浅色玻璃' },
  { key: 'darkGlass', label: '深色玻璃' },
] as const
const section = computed(() => menu.find((m) => m.id === route.params.section))
const person = ref('')
const avatar = ref(s.me.avatar),
  name = ref(s.me.name),
  bio = ref(s.me.bio || ''),
  error = ref('')
const creating = ref(false),
  newName = ref('')
const saving = ref(false)
function confirmLeave() {
  if (
    section.value?.id !== 'profile' ||
    (name.value === s.me.name && bio.value === (s.me.bio || '') && avatar.value === s.me.avatar)
  )
    return true
  return ask('个人资料还没有保存，离开会丢失这次修改。', '放弃修改')
}
onBeforeRouteLeave(confirmLeave)
onBeforeRouteUpdate(confirmLeave)
async function save(create = false) {
  if (saving.value) return
  const nick = (create ? newName.value : name.value).trim()
  if (!nick || nick.length > 16) {
    error.value = '昵称需要 1 至 16 个字'
    return
  }
  if (!account && s.db.users.some((u) => (create || u.id !== s.me.id) && u.name === nick)) {
    error.value = '已有同名账号，请换一个昵称'
    return
  }
  error.value = ''
  if (create) {
    const id = uid()
    s.db.users.push({ id, name: nick, avatar: 'woods', follows: [], likes: [], favorites: [] })
    s.switchAccount(id)
  } else {
    name.value = nick
    bio.value = bio.value.trim()
    if (account) {
      saving.value = true
      try {
        await changeAccount({ name: nick, bio: bio.value, avatar: avatar.value })
      } catch (e) {
        error.value = (e as Error).message
        return
      } finally {
        saving.value = false
      }
    }
    Object.assign(s.me, { name: nick, bio: bio.value, avatar: avatar.value })
    s.say('个人资料已保存')
    if (router.options.history.state.back) router.back()
    else router.replace('/settings')
  }
}
async function switchTo(id: string) {
  const user = s.user(id)
  if (
    user &&
    id !== s.me.id &&
    (await ask('切换到「' + user.name + '」？个人手帐、草稿和偏好会随账号切换。', '切换账号'))
  )
    s.switchAccount(id)
}
function modify(key: 'blocked', id: string) {
  s.me[key] ??= []
  toggle(s.me[key], id)
}
</script>
<template>
  <section class="preferences">
    <Back :to="section ? '/settings' : '/me'" />
    <h1>{{ section?.title || '设置' }}</h1>
    <nav v-if="section" class="settingNav desktop">
      <RouterLink v-for="m in menu" :key="m.id" :to="'/settings/' + m.id">{{ m.title }}</RouterLink>
    </nav>
    <template v-if="!section">
      <RouterLink class="identity row" to="/settings/profile" aria-label="编辑个人资料">
        <Photo class="scenery" name="glacier" alt="" />
        <Photo class="avatar" :name="s.me.avatar" />
        <div class="grow">
          <h2>{{ s.me.name }}</h2>
          <small>编辑个人资料</small>
        </div>
      </RouterLink>
      <div role="navigation" aria-label="设置选项" class="prefLinks">
        <RouterLink v-for="m in menu.slice(1)" :key="m.id" :to="'/settings/' + m.id" class="prefRow row">
          <component :is="m.icon" /><span class="grow">{{ m.title }}</span
          ><ChevronRight />
        </RouterLink>
      </div>
    </template>
    <form v-else-if="section.id === 'profile'" class="stack" @submit.prevent="save()">
      <div class="row">
        <Photo :name="avatar" class="avatar" /><b>{{ name || s.me.name }}</b>
      </div>
      <div class="row flow portraits">
        <VButton
          v-for="(pic, i) in ['girl', 'tour', 'man', 'alone', 'woods', 'sea']"
          :key="pic"
          type="button"
          :aria-label="'头像 ' + (i + 1)"
          :aria-pressed="avatar === pic"
          @click="avatar = pic"
          ><Photo :name="pic" class="avatar"
        /></VButton>
      </div>
      <label>昵称<VInput v-model="name" maxlength="16" required /></label>
      <label
        >个人简介<VText v-model="bio" rows="3" placeholder="喜欢去哪里，怎样旅行？" maxlength="80"
      /></label>
      <p class="warning" v-if="error" role="alert">{{ error }}</p>
      <VButton class="primary" :disabled="saving">保存资料</VButton>
    </form>
    <template v-else-if="section.id === 'account'">
      <AccountLogin />
      <template v-if="!account">
        <details>
          <summary>本机演示 · 切换角色</summary>
          <p class="meta">账号与数据保存在此浏览器。请使用虚构昵称。</p>
          <VButton
            v-for="u in s.db.users"
            :key="u.id"
            class="prefRow row"
            :disabled="u.id === s.me.id"
            @click="switchTo(u.id)"
          >
            <Photo class="avatar" :name="u.avatar" /><span class="grow">{{ u.name }}</span
            ><small>{{ u.id === s.me.id ? '当前账号' : '切换' }}</small
            ><Check v-if="u.id === s.me.id" /><ChevronRight v-else
          /></VButton>
          <VButton v-if="!creating" class="text section" @click="creating = true"
            ><Plus />添加本机账号</VButton
          >
          <form v-else class="stack section" @submit.prevent="save(true)">
            <label>新账号昵称<VInput v-model="newName" maxlength="16" required autofocus /></label>
            <p role="alert" class="warning" v-if="error">{{ error }}</p>
            <div class="row">
              <VButton type="button" class="outline" @click="creating = false">取消</VButton
              ><VButton class="primary grow">创建并切换</VButton>
            </div>
          </form>
          <div class="prefRow row">
            <MonitorSmartphone />
            <div class="grow">
              当前设备<small
                >本机浏览器{{
                  s.me.lastAccess
                    ? ' · 上次切换于 ' + new Date(s.me.lastAccess).toLocaleString('zh-CN')
                    : ''
                }}</small
              >
            </div>
          </div>
          <small class="deviceNote">本地演示不验证身份。只在本浏览器有效。</small>
        </details>
      </template>
    </template>
    <TopicPreferences v-else-if="section.id === 'interests'" />
    <template v-else-if="section.id === 'privacy'">
      <label class="prefRow row"
        ><div class="grow">隐藏手帐预览<small>在「我的」只保留入口，隐藏封面和最近记录。</small></div>
        <ToggleSwitch v-model="s.me.hideJournal" aria-label="隐藏手帐预览"
      /></label>
      <StorageCare v-if="s.online" />
      <h2 class="section">屏蔽名单 · {{ s.me.blocked?.length || 0 }}</h2>
      <VInput unstyled v-model="person" type="search" aria-label="按昵称查找" placeholder="按昵称查找" />
      <p class="meta">在发现、搜索、目的地和搭子列表中隐藏对方的笔记与招募。已加入的小组不受影响。</p>
      <VButton
        v-for="u in s.db.users
          .filter((u) => u.id !== s.me.id && u.name.includes(person.trim()))
          .sort(
            (a, b) => Number(!!s.me.blocked?.includes(b.id)) - Number(!!s.me.blocked?.includes(a.id)),
          )"
        :key="u.id"
        class="row prefRow"
        :aria-pressed="!!s.me.blocked?.includes(u.id)"
        @click="modify('blocked', u.id)"
        ><Photo class="avatar" :name="u.avatar" /><span class="grow">{{ u.name }}</span
        ><small>{{ s.me.blocked?.includes(u.id) ? '解除屏蔽' : '屏蔽' }}</small></VButton
      >
    </template>
    <template v-else-if="section.id === 'notifications'"
      ><RouterLink class="line" to="/inbox"
        >查看消息中心 · {{ s.messages.filter((v) => !v.read).length }} 条未读</RouterLink
      >
      <label class="prefRow row"
        ><div class="grow">行程提醒弹窗<small>页面打开时显示，关闭后仍可在消息中查看。</small></div>
        <ToggleSwitch
          :model-value="!s.me.quietReminders"
          @update:model-value="s.me.quietReminders = !$event"
          aria-label="行程提醒弹窗"
      /></label>
      <label class="prefRow row"
        ><div class="grow">未读消息红点<small>在顶栏信封旁提示新消息。</small></div>
        <ToggleSwitch
          :model-value="!s.me.hideBadge"
          @update:model-value="s.me.hideBadge = !$event"
          aria-label="未读消息红点"
      /></label>
    </template>
    <template v-else-if="section.id === 'display'">
      <p class="meta">调节浮动导航和照片按钮的底色浓度。数值越低，透出的风景越多。</p>
      <div class="glassPreview">
        <Photo name="glacier" alt="" />
        <span
          :style="{ opacity: Math.max(0.7, s.me[t.key] ?? 1) }"
          v-for="t in tints"
          :key="t.key"
          class="glass"
          data-pill
          :data-kind="t.key === 'darkGlass' ? 'dark' : 'light'"
          >{{ t.label }}</span
        >
      </div>
      <div v-for="t in tints" :key="t.key" class="tintSetting">
        <div class="row between">
          {{ t.label }}<small>{{ Math.round((s.me[t.key] ?? 1) * 100) }}%</small>
        </div>
        <Slider
          :model-value="s.me[t.key] ?? 1"
          :max="1.5"
          :step="0.05"
          :aria-label="t.label"
          @update:model-value="s.me[t.key] = Number($event)"
        />
      </div>
      <VButton class="text section" @click="s.me.lightGlass = s.me.darkGlass = 1">恢复默认浓度</VButton>
    </template>
    <DemoTools v-else />
  </section>
</template>
<style scoped>
.glassPreview {
  position: relative;
  display: flex;
  gap: 16px;
  align-items: center;
  justify-content: center;
  margin: 20px 0;
  height: 160px;
}
.glassPreview img {
  position: absolute;
  inset: 0;
  height: 100%;
}
.glassPreview span {
  position: relative;
  padding: 10px 18px;
  border-radius: 40px;
  --density: 1;
  --floor: 0.46;
  --l-dense: 0.55;
  --d-dense: 0.64;
}
.glassPreview span[data-kind='dark'] {
  --floor: 0.54;
}
.tintSetting {
  margin: 24px 10px;
}
.tintSetting .row {
  margin-bottom: 16px;
}
.preferences {
  max-width: 720px;
  margin: auto;
  padding-bottom: 28px;
}
.preferences h1 {
  margin: 10px 0 24px;
}
.preferences h2,
.preferences :deep(.demoSettings h2) {
  font-size: 20px;
}
.preferences .deviceNote {
  margin-top: 16px;
}
.preferences small {
  display: block;
  color: var(--dim);
  font-size: 14px;
}
.identity {
  width: 100%;
  padding: 32px;
  gap: 18px;
  position: relative;
  isolation: isolate;
  background: #edf4f8;
  border-radius: 14px;
  overflow: hidden;
}
.identity .scenery {
  position: absolute;
  inset: 0 0 0 auto;
  height: 100%;
  width: 64%;
  mask-image: linear-gradient(90deg, transparent, #000 85%);
  z-index: -1;
}
.identity .avatar {
  width: 66px;
  height: 66px;
  border: 2px solid white;
}
.identity .grow {
  max-width: 48%;
  margin-right: auto;
  overflow-wrap: anywhere;
}
.identity small {
  margin-top: 4px;
  color: #30506a;
}
.prefLinks {
  display: block;
  margin-top: 14px;
}
.prefRow {
  min-height: 66px;
  padding: 14px 2px;
  width: 100%;
  text-align: left;
  color: var(--ink);
  font-size: 16px;
  gap: 16px;
  border-bottom: 1px solid var(--line);
  overflow-wrap: anywhere;
}
.prefRow svg {
  color: var(--action);
}
.prefRow svg:last-child {
  width: 17px;
}
.prefRow .grow small {
  margin-top: 4px;
  line-height: 1.6;
}
.prefRow:disabled {
  opacity: 1;
}
.prefRow:hover,
.prefRow[aria-pressed='true'] {
  color: var(--action);
}
.prefRow span.grow {
  overflow-wrap: anywhere;
}
.prefRow .avatar {
  width: 40px;
  height: 40px;
}
.portraits button {
  border-radius: 50%;
  padding: 3px;
  border: 2px solid transparent;
}
.portraits button[aria-pressed='true'] {
  border-color: var(--action);
}
.portraits .avatar {
  height: 52px;
  width: 52px;
}
@media (max-width: 600px) {
  .preferences h1 {
    margin: 4px 0 19px;
    font-size: 26px;
  }
  .identity {
    padding: 24px 14px;
    gap: 12px;
  }
  .identity .avatar {
    width: 52px;
    height: 52px;
  }
  .identity .scenery {
    width: 56%;
  }
  .identity h2 {
    font-size: 18px;
  }
  .portraits {
    gap: 6px;
    justify-content: space-between;
  }
  .portraits .avatar {
    width: 36px;
    height: 36px;
  }
}
.settingNav {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  margin: 16px 0 26px;
}
.settingNav a {
  font-size: 14px;
  color: #536475;
}
.settingNav .router-link-active {
  color: #141d24;
  font-weight: 700;
}
</style>
