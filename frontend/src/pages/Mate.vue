<script setup lang="ts">
import { ask } from '../confirm'
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useStore } from '../store'
import { apply, blocked, review } from '../community'
import type { Application } from '../model'
const s = useStore(),
  route = useRoute(),
  u = s.me.id,
  m = computed(() => s.db.mates.find((a) => a.id === route.params.id)!)
const mine = computed(() => m.value.apps.find((a) => a.user === u)),
  member = computed(() => m.value.group.members.some((a) => a.user === u))
const answer = ref('')
async function submit() {
  if (s.online) {
    if (await s.write('/teams/' + m.value.id + '/apply', { answer: answer.value })) s.say('申请已提交')
    return
  }
  const x = m.value,
    error = apply(x, u, s.today)
  if (error) return s.say(error)
  s.notify(x.owner, s.me.name + ' 申请加入「' + x.name + '」', '/mates/' + x.id)
  s.say('申请已提交')
}
async function decide(a: Application, ok: boolean) {
  if (s.online) {
    if (await s.write('/teams/' + m.value.id + (ok ? '/approve' : '/reject'), { application: a.id }))
      s.say(ok ? '已通过' : '已拒绝')
    return
  }
  const x = m.value,
    error = review(x, a, u, ok, s.today)
  if (error) return s.say(error)
  s.notify(a.user, '「' + x.name + '」申请' + a.state, (ok ? '/groups/' : '/mates/') + x.id)
  s.say(a.state)
}
async function endRecruitment() {
  if (await ask('结束后无法再报名，待审核的申请将被拒绝。已有小组和行程继续保留。', '结束招募'))
    await s.write('/teams/' + m.value.id + '/close', {})
}
async function leave() {
  if (!(await ask('确认退出并取消投票？', '退出小组'))) return
  if (s.online) return s.write('/teams/' + m.value.id + '/leave', {})
  const g = m.value.group
  g.members = g.members.filter((a) => a.user !== u)
  delete g.votes[u]
  if (mine.value) mine.value.state = '已退出'
  for (const t of s.db.trips.filter((t) => t.id === m.value.trip && !s.trips.includes(t)))
    for (const i of t.items) i.reminders = i.reminders.filter((r) => r.user !== u)
}
</script>
<template>
  <Back to="/mates" />
  <div v-if="m" class="split">
    <Photo :name="s.place(m.place).photo" class="portrait" hero />
    <div class="stack">
      <small
        >{{ m.interest }} · {{ s.place(m.place).name }} · {{ m.memberCount ?? m.group.members.length }} /
        {{ m.limit }} 人</small
      >
      <h1>{{ m.name }}</h1>
      <RouterLink class="line" :to="'/places/' + m.place"
        >{{ s.place(m.place).city }} · {{ s.place(m.place).name }}　查看目的地</RouterLink
      >
      <div class="row">
        <Photo class="avatar" :name="s.user(m.owner).avatar" />{{ s.user(m.owner).name }} · 发起人
      </div>
      <small v-if="s.user(m.owner).reputation">{{ s.user(m.owner).reputation }}</small>
      <small v-if="s.online && m.invited && !member">组长邀请你加入这趟旅行</small>
      <p>{{ m.body }}</p>
      <p>
        {{ m.start }} 至 {{ m.end }}<br />{{ m.from }}出发 ·
        {{ m.budget ? '人均 ¥' + m.budget / 100 : '预算待商量' }} · {{ m.pace }}
      </p>
      <small
        >出发日结束后截止 · {{ m.trip ? '已关联行程，组员可查看分享的安排' : '暂未关联行程' }}</small
      >
      <template v-if="member"
        ><RouterLink class="primary" :to="'/groups/' + m.id">进入小组</RouterLink
        ><VButton v-if="u !== m.owner" class="danger" @click="leave">退出小组</VButton></template
      >
      <template v-if="u === m.owner">
        <small v-if="m.closed">已结束招募</small>
        <div v-else-if="s.online" class="row flow">
          <VButton
            class="outline"
            @click="s.write('/teams/' + m.id + (m.paused ? '/resume' : '/pause'), {})"
            >{{ m.paused ? '恢复招募' : '暂停招募' }}</VButton
          >
          <VButton class="text" @click="endRecruitment">结束招募</VButton>
        </div>
        <h3>申请审核</h3>
        <div
          v-for="a in [...m.apps].sort(
            (x, y) => Number(y.state === '待审核') - Number(x.state === '待审核'),
          )"
          :key="a.id"
          class="row flow"
        >
          <b>{{ s.user(a.user).name }}</b><span v-if="a.answer">{{ a.answer }}</span
          >{{ a.state
          }}<template v-if="a.state === '待审核'"
            ><VButton class="primary" :disabled="m.paused" @click="decide(a, true)">同意</VButton
            ><VButton class="outline" @click="decide(a, false)">拒绝</VButton></template
          >
        </div>
        <small v-if="!m.apps.length">暂时没有人申请</small></template
      >
      <template v-else-if="!member"
        ><VButton
          v-if="mine?.state === '待审核'"
          class="outline"
          @click="
            s.online
              ? s.write('/teams/' + m.id + '/withdraw', { application: mine.id })
              : (mine.state = '已撤回')
          "
        >
          待审核 · 撤回申请</VButton
        ><template v-else
          ><small v-if="mine">上次申请{{ mine.state }}</small
          ><label v-if="s.online && m.question && !blocked(m, u, s.today)"
            >{{ m.question }}<VText v-model.trim="answer" maxlength="400" placeholder="仅组长可见"
          /></label>
          <VButton
            class="primary"
            :disabled="!!blocked(m, u, s.today) || !!(s.online && m.question && !answer)"
            @click="submit"
          >
            {{ blocked(m, u, s.today) || '申请加入' }}
          </VButton></template
        ></template
      >
      <RouterLink v-if="!s.online" class="text" to="/me">切换演示角色</RouterLink>
    </div>
  </div>
  <p v-else class="empty">招募已失效</p>
</template>
