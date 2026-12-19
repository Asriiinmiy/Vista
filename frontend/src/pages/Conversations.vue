<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { useRoute } from 'vue-router'
import { Send, MessageCirclePlus, MessagesSquare } from 'lucide-vue-next'
import { useStore } from '../store'
import { request } from '../api'
import { fmt, uid } from '../clock'
import Sheet from '../components/Sheet.vue'
import QuietState from '../components/QuietState.vue'
type Person = { id: string; name: string; avatar: string }
type Thread = { person: Person; text: string; at: number; unread: number }
type Letter = { seq: number; id: string; user: string; text: string; at: number; readAt?: number }
type Conversation = { person: Person; messages: Letter[]; canSend: boolean; older: boolean }
const s = useStore(),
  peer = String(useRoute().params.id || '')
const threads = ref<Thread[]>([]),
  chat = ref<Conversation>(),
  error = ref(''),
  text = ref(''),
  query = ref('')
const list = ref<HTMLElement>(),
  dialog = ref(false),
  busy = ref(false)
const contacts = computed(() =>
  s.db.users.filter(
    (p) => p.id !== s.me.id && !s.me.blocked?.includes(p.id) && p.name.includes(query.value.trim()),
  ),
)
const base = '/me/conversations' + (peer ? '/' + peer : '')
let version = 0,
  interval = 0
async function refresh(older = false) {
  if (!s.online || document.hidden) return
  const current = ++version
  try {
    if (!peer) {
      const rows = await request<Thread[]>(base)
      if (current === version) threads.value = rows
    } else {
      const offset = older ? chat.value?.messages[0]?.seq : 0
      const page = await request<Conversation>(base + (offset ? '?before=' + offset : ''))
      if (version !== current) return
      const el = list.value
      const nearEnd = !el || el.scrollHeight - el.scrollTop - el.clientHeight < 90
      const height = el?.scrollHeight || 0
      const prev = chat.value
      if (prev) {
        const map = new Map(prev.messages.map((m) => [m.seq, m]))
        for (const item of page.messages) map.set(item.seq, item)
        if (
          !older &&
          prev.messages[0] &&
          page.messages[0] &&
          prev.messages[0].seq < page.messages[0].seq
        )
          page.older = prev.older
        page.messages = [...map.values()].sort((a, b) => a.seq - b.seq)
      }
      chat.value = page
      await nextTick()
      if (list.value) {
        if (older) list.value.scrollTop += list.value.scrollHeight - height
        else if (nearEnd) list.value.scrollTop = list.value.scrollHeight
      }
      if (!older && page.messages.some((m) => m.user === peer && !m.readAt)) {
        await request(base + '/read', 'PUT', { last: page.messages.at(-1)!.seq })
        for (const m of page.messages) if (m.user === peer) m.readAt = Date.now()
        await s.refresh()
      }
    }
    error.value = ''
  } catch (e) {
    error.value = (e as Error).message
  }
}
const sync = () => void refresh()
watch(() => s.revision, sync)
onMounted(() => {
  sync()
  interval = window.setInterval(() => {
    if (!s.live) sync()
  }, 8000)
  document.addEventListener('visibilitychange', sync)
})
onUnmounted(() => {
  version++
  clearInterval(interval)
  document.removeEventListener('visibilitychange', sync)
})
async function send() {
  if (!text.value.trim() || busy.value) return
  busy.value = true
  const original = text.value
  try {
    await request(base, 'POST', { id: uid(), text: original })
    if (text.value === original) text.value = ''
    await refresh()
    if (list.value) list.value.scrollTop = list.value.scrollHeight
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <section class="mailroom">
    <Back :to="peer ? '/conversations' : '/inbox'" />
    <QuietState v-if="!s.online" title="登录后收发私信"
      ><RouterLink class="text" to="/settings/account">登录 Vista</RouterLink></QuietState
    >
    <template v-else-if="!peer">
      <div class="row between">
        <h1>私信</h1>
        <VButton class="icon" aria-label="新私信" @click="dialog = true"><MessageCirclePlus /></VButton>
      </div>
      <RouterLink
        v-for="t in threads"
        :key="t.person.id"
        class="line row thread"
        :to="'/conversations/' + t.person.id"
      >
        <Photo :name="t.person.avatar" class="avatar" />
        <div class="grow">
          <div class="row between">
            <b>{{ t.person.name }}</b><small>{{ fmt(t.at, 'M/d HH:mm') }}</small>
          </div>
          <p>{{ t.text }}</p>
        </div>
        <strong v-if="t.unread" :aria-label="t.unread + ' 条未读'">{{ t.unread }}</strong>
      </RouterLink>
      <QuietState
        v-if="!threads.length && !error"
        title="还没有私信"
        :icon="MessagesSquare"
        detail="从作品详情或小组认识新旅伴。"
      >
        <VButton class="text" @click="dialog = true">写一条私信</VButton>
      </QuietState>
      <Sheet v-if="dialog" title="新私信" @close="dialog = false">
        <VInput v-model="query" type="search" aria-label="搜索旅伴" placeholder="输入昵称" />
        <RouterLink v-for="p in contacts" :key="p.id" :to="'/conversations/' + p.id" class="line row"
          ><Photo class="mini" :name="p.avatar" />{{ p.name }}</RouterLink
        >
        <QuietState
          v-if="!contacts.length"
          title="未找到旅伴"
          detail="可从作品作者或共同小组里发起私信。"
        />
      </Sheet>
    </template>
    <template v-else-if="chat">
      <div class="row peer">
        <Photo :name="chat.person.avatar" class="avatar" />
        <div class="grow">
          <h1>{{ chat.person.name }}</h1>
          <small>{{ s.live ? '实时更新' : '正在重连 · 定时更新' }}</small>
        </div>
      </div>
      <div ref="list" class="letters" role="log" aria-label="聊天记录">
        <VButton v-if="chat.older" class="text" @click="refresh(true)">加载更早的消息</VButton>
        <QuietState
          v-if="!chat.messages.length"
          title="从一句你好开始"
          detail="请勿分享证件、住址或完整票据。"
        />
        <article v-for="m in chat.messages" :key="m.id" :class="{ mine: m.user === s.me.id }">
          <p>{{ m.text }}</p>
          <small
            >{{ fmt(m.at, 'M/d HH:mm') }}
            {{ m.user === s.me.id ? (m.readAt ? '已读' : '已发送') : '' }}</small
          >
        </article>
      </div>
      <form v-if="chat.canSend" class="row composer" @submit.prevent="send">
        <VText
          rows="1"
          @keydown.enter.exact="
            (e) => {
              if (!e.isComposing) {
                e.preventDefault()
                send()
              }
            }
          "
          v-model="text"
          maxlength="1500"
          aria-label="私信内容"
          placeholder="写一条私信…"
          required
        />
        <VButton class="primary" :disabled="busy || !text.trim()" aria-label="发送私信"
          ><Send
        /></VButton>
      </form>
      <p v-else class="meta">当前无法向对方发送私信。</p>
    </template>
    <p v-if="error" class="warning" role="alert">
      {{ error }} <VButton class="text" @click="sync">重试</VButton>
    </p>
  </section>
</template>
<style scoped>
.mailroom {
  max-width: 720px;
  margin: auto;
}
h1 {
  font-size: clamp(24px, 3vw, 32px);
  overflow-wrap: anywhere;
}
.peer {
  border-bottom: 1px solid var(--line);
  padding-bottom: 16px;
}
.peer h1 {
  font-size: 20px;
}
.thread .grow {
  min-width: 0;
}
.thread p {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  margin-top: 6px;
}
.thread strong {
  color: white;
  background: var(--action);
  border-radius: 20px;
  padding: 2px 7px;
  font-size: 13px;
}
.letters {
  display: flex;
  flex-direction: column;
  gap: 16px;
  height: max(240px, calc(100dvh - 380px));
  overflow-y: auto;
  padding: 24px 4px;
  overscroll-behavior: contain;
}
article {
  align-self: flex-start;
  max-width: 80%;
}
article p {
  border-radius: 17px 17px 17px 4px;
  background: var(--mist);
  padding: 11px 16px;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
article small {
  display: block;
  margin: 5px 2px;
  font-size: 12px;
}
.mine {
  align-self: flex-end;
}
.mine p {
  background: var(--ink);
  color: white;
  border-radius: 17px 17px 4px 17px;
}
.mine small {
  text-align: right;
}
.composer {
  padding: 14px 0;
  border-top: 1px solid var(--line);
}
.composer button {
  flex: none;
}
@media (max-width: 860px) {
  .letters {
    height: max(200px, calc(100dvh - 340px));
  }
}
.composer textarea {
  field-sizing: content;
  resize: none;
  min-height: 44px;
  max-height: 18dvh;
}
.composer {
  position: sticky;
  bottom: 0;
  background: white;
  padding: 10px 0 max(8px, env(safe-area-inset-bottom));
}
</style>
