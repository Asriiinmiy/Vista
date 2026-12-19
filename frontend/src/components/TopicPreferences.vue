<script setup lang="ts">
import ToggleSwitch from 'primevue/toggleswitch'
import { saved } from '../api'
import { ref, nextTick } from 'vue'
import { Heart, EyeOff } from 'lucide-vue-next'
import { themes } from '../stories'
import { useStore } from '../store'
import { account, changeAccount } from '../api'
const s = useStore(),
  busy = ref(false),
  error = ref('')
const choices = [
  { key: 'interests', label: '喜欢', icon: Heart },
  { key: 'hiddenTopics', label: '不想看', icon: EyeOff },
] as const
async function toggle(t: string, key: 'interests' | 'hiddenTopics') {
  if (busy.value) return
  const user = s.me
  const next = {
    interests: (user.interests || []).filter((x) => x !== t),
    hiddenTopics: (user.hiddenTopics || []).filter((x) => x !== t),
  }
  if (!user[key]?.includes(t)) next[key].push(t)
  busy.value = true
  error.value = ''
  try {
    if (account) await changeAccount(next)
    Object.assign(user, next)
    await s.refresh()
  } catch (e) {
    error.value = (e as Error).message
    s.say(error.value)
  } finally {
    busy.value = false
  }
}
async function update(reset = false) {
  if (reset) s.me.skipped = []
  else s.me.noPersonal = !s.me.noPersonal
  await nextTick()
  if (s.online && (await saved('settings'))) await s.refresh()
}
</script>
<template>
  <div class="topicRow">
    <b class="grow">个性化推荐</b
    ><ToggleSwitch
      aria-label="个性化推荐"
      :modelValue="!s.me.noPersonal"
      @update:model-value="update()"
    />
  </div>
  <p v-if="s.me.interests?.length || s.me.hiddenTopics?.length" class="meta">
    喜欢 {{ s.me.interests?.length || 0 }} · 不想看 {{ s.me.hiddenTopics?.length || 0 }}
  </p>
  <p class="meta">
    {{
      s.me.noPersonal
        ? '推荐不使用个人偏好与行为，仍会隐藏不想看的内容。'
        : s.online
          ? '参考兴趣、关注、浏览、点赞和收藏。已读内容会减少出现。'
          : '演示按主题、关注和作品热度排序。'
    }}
  </p>
  <VButton v-if="s.me.skipped?.length" class="text" @click="update(true)"
    >恢复减少推荐的 {{ s.me.skipped.length }} 篇作品</VButton
  >
  <p class="meta">
    {{
      s.me.noPersonal ? '开启个性化后，喜欢的主题将优先显示。' : '喜欢的主题在推荐中优先显示。'
    }}不想看的主题仍可主动搜索。再次点击可取消。
  </p>
  <p class="warning" v-if="error" role="alert">{{ error }}</p>
  <div class="topicRow" v-for="t in themes" :key="t">
    <span class="grow">{{ t }}</span>
    <VButton
      v-for="c in choices"
      :key="c.key"
      :disabled="busy"
      :aria-label="c.label + t"
      :aria-pressed="!!s.me[c.key]?.includes(t)"
      @click="toggle(t, c.key)"
    >
      <component :is="c.icon" aria-hidden="true" />{{ c.label }}
    </VButton>
  </div>
</template>
<style scoped>
.topicRow {
  display: flex;
  align-items: center;
  min-height: 64px;
  border-bottom: 1px solid var(--line);
  gap: 8px;
}
.topicRow button {
  font-size: 14px;
  padding: 0 12px;
  color: var(--dim);
  border-radius: 12px;
}
.topicRow button[aria-pressed='true'] {
  background: #eaf3f9;
  color: var(--glacier);
  font-weight: 600;
}
.topicRow button:last-child[aria-pressed='true'] {
  background: #eeeff1;
  color: var(--ink);
}
.topicRow button svg {
  width: 17px;
  height: 17px;
}
</style>
