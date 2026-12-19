<script setup lang="ts">
import { useStore } from '../store'
import { fmt } from '../clock'
import Invites from '../components/Invites.vue'
import Bulletins from '../components/Bulletins.vue'
import QuietState from '../components/QuietState.vue'
import {
  Mail,
  MailOpen,
  Clock3,
  UsersRound,
  CheckCheck,
  MessagesSquare,
  ChevronRight,
} from 'lucide-vue-next'
const s = useStore()
</script>
<template>
  <section class="messages">
    <Back to="/discover" />
    <div class="row between">
      <h1>消息中心</h1>
      <VButton v-if="s.messages.some((m) => !m.read)" class="text" @click="s.markRead()">
        <CheckCheck />全部已读
      </VButton>
    </div>
    <Invites v-if="s.online" /><Bulletins />
    <RouterLink v-if="s.online" to="/conversations" class="row line"
      ><MessagesSquare /><span class="grow">私信</span>
      <small v-if="s.messages.some((m) => !m.read && m.url.startsWith('/conversations/'))"
        >有新消息</small
      ><ChevronRight
    /></RouterLink>
    <RouterLink
      v-for="m in s.messages.filter((m) => !m.url.startsWith('/conversations/'))"
      :key="m.id"
      :class="['line', { unread: !m.read }]"
      :to="m.url"
      @click="s.markRead(m.id)"
      ><component
        :is="
          m.url.startsWith('/trips')
            ? Clock3
            : m.url.startsWith('/mates') || m.url.startsWith('/groups')
              ? UsersRound
              : m.read
                ? MailOpen
                : Mail
        "
        aria-hidden="true"
      />
      <div class="grow">
        <small>{{ fmt(m.at, 'MM/dd HH:mm') }} {{ m.read ? '已读' : '· 未读' }}</small>
        <p>{{ m.text }}</p>
      </div>
    </RouterLink>
    <QuietState
      v-if="!s.messages.some((m) => !m.url.startsWith('/conversations/'))"
      :icon="MailOpen"
      title="信箱里静悄悄的"
      detail="行程提醒和搭子的新消息，都会送到这里。"
    />
    <small>{{
      s.online
        ? '服务运行时自动生成站内提醒，关页后可在消息中心查看。'
        : '演示版仅在页面运行时检查提醒，关页后不能保证送达。'
    }}</small>
  </section>
</template>
