<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { ArrowUpRight, RefreshCw, ShieldCheck, Plus } from 'lucide-vue-next'
import { request } from '../api'
import { useStore } from '../store'
import { fmt } from '../clock'
import CommentMedia from '../components/CommentMedia.vue'
import { ask } from '../confirm'
import Sheet from '../components/Sheet.vue'
import QuietState from '../components/QuietState.vue'
import type { Place } from '../model'
type Person = {
  id: string
  name: string
  username: string
  suspended: number
  accessLevel: string
  daily: number
  used: number
}
async function reviewComment(id: string, keep: boolean) {
  if (
    !(await ask(
      keep ? '结束本次举报并保留内容？' : '确认删除这条评论及其附件？',
      keep ? '保留评论' : '删除评论',
    ))
  )
    return
  if (await s.write('/comments/' + id + '?keep=' + keep, undefined, 'DELETE')) await load()
}
type Desk = {
  comments: { id: string; text: string; medium?: string; reports: number }[]
  admin: boolean
  counts: Record<string, number>
  people: Person[]
  logs: { operation: string; target: string; name: string; reason: string; performed: number }[]
  queue: {
    id: string
    kind: string
    title?: string
    detail: string
    reports?: string
    appeal?: string
    created: number
  }[]
  appeals: { id: string; score: number; comment: string; appeal: string }[]
  notices: { id: string; place?: string; message: string; expires: number }[]
}
const s = useStore(),
  desk = ref<Desk>(),
  busy = ref(false),
  error = ref(''),
  q = ref(''),
  tab = ref('审核'),
  pending = ref(''),
  target = ref(''),
  reason = ref(''),
  daily = ref(20),
  edit = ref<Place>()
const sections = computed(() => [
  '审核',
  '评论举报',
  '评价申诉',
  '目的地',
  '公告',
  ...(desk.value?.admin ? ['账号管理', '操作记录'] : []),
])
const labels: Record<string, string> = {
  keepComment: '保留评论',
  deleteComment: '删除评论',
  hide: '下架',
  keep: '保留',
  reinstate: '恢复展示',
  uphold: '维持下架',
  removeReview: '移除评价',
  retainReview: '保留评价',
  editor: '设为审核员',
  admin: '设为管理员',
  member: '设为普通用户',
  freeze: '停用账号',
  restore: '启用账号',
  limit: '设置 AI 额度',
  publish: '发布公告',
  revoke: '撤回公告',
  place: '编辑目的地',
}
const roles: Record<string, string> = { admin: '管理员', editor: '审核员', member: '普通用户' }
const stats: Record<string, string> = {
  users: '用户',
  posts: '在架作品',
  moments: '24 小时近况',
  calls: '今日模型调用',
}
const blank = () => ({ place: '', source: '', days: 7, message: '' })
const notice = ref(blank())
const queue = computed(() => desk.value?.queue || [])
async function load() {
  if (!s.online) return
  busy.value = true
  error.value = ''
  try {
    desk.value = await request<Desk>('/me/ops?q=' + encodeURIComponent(q.value))
  } catch (e) {
    desk.value = undefined
    error.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
function open(action: string, id = '', quota = 20) {
  pending.value = action
  target.value = id
  reason.value = ''
  daily.value = quota
  notice.value = blank()
  if (action === 'place') edit.value = JSON.parse(JSON.stringify(s.place(id)))
}
async function save() {
  if (busy.value || !reason.value.trim()) return
  busy.value = true
  s.writeError = ''
  try {
    const change =
      pending.value === 'place'
        ? edit.value
        : pending.value === 'publish'
          ? notice.value
          : { daily: daily.value }
    await request('/me/ops/' + pending.value, 'POST', {
      ...change,
      reason: reason.value,
      id: target.value,
    })
    if (pending.value === 'place' && edit.value) Object.assign(s.place(target.value)!, edit.value)
    pending.value = ''
    s.say('已保存到操作记录')
    await load()
    await s.refresh()
  } catch (e) {
    s.writeError = (e as Error).message
  } finally {
    busy.value = false
  }
}
onMounted(load)
</script>
<template>
  <section class="ops">
    <div class="row between">
      <h1>管理后台</h1>
      <VButton class="icon" v-if="s.online" aria-label="刷新后台" @click="load" :disabled="busy"
        ><RefreshCw
      /></VButton>
    </div>
    <QuietState v-if="!s.online" :icon="ShieldCheck" title="请用管理账号登录"
      ><RouterLink class="primary" to="/settings/account">前往登录</RouterLink></QuietState
    >
    <QuietState v-else-if="error" :icon="ShieldCheck" title="暂时无法进入后台" :detail="error" />
    <template v-else-if="desk">
      <details>
        <summary>运营总览 · 展开统计</summary>
        <div class="metrics">
          <div v-for="(label, k) in stats" :key="k">
            <small>{{ label }}</small><b>{{ desk.counts[k] }}</b>
          </div>
        </div>
      </details>
      <div class="chips flow">
        <VButton
          v-for="item in sections"
          :key="item"
          :aria-pressed="tab === item"
          :class="{ on: tab === item }"
          @click="tab = item"
          >{{ item }}</VButton
        >
      </div>
      <template v-if="tab === '审核'">
        <small>申诉和待处理举报优先，最多展示 100 条。仅处理已发布内容。</small>
        <article v-for="item in queue" :key="item.id">
          <div class="grow">
            <small
              >{{ item.kind === 'moment' ? '现场近况' : '作品' }} ·
              {{ fmt(item.created, 'MM/dd HH:mm') }}</small
            >
            <h3>{{ item.title || '现场近况' }}</h3>
            <details v-if="item.detail.length > 100">
              <summary>{{ item.detail.slice(0, 70) }}…</summary>
              <p>{{ item.detail }}</p>
            </details>
            <p v-else>{{ item.detail }}</p>
            <p class="flag" v-if="item.appeal || item.reports">
              {{ item.appeal ? '申诉 · ' + item.appeal : '举报 · ' + item.reports }}
            </p>
          </div>
          <div class="row flow">
            <RouterLink
              v-if="!item.appeal && item.kind === 'post'"
              class="icon"
              :to="'/notes/' + item.id"
              aria-label="查看作品"
              ><ArrowUpRight
            /></RouterLink>
            <VButton
              class="outline"
              v-if="item.reports || item.appeal"
              @click="open(item.appeal ? 'reinstate' : 'keep', item.id)"
              >{{ item.appeal ? '恢复展示' : '保留' }}</VButton
            >
            <VButton class="text" @click="open(item.appeal ? 'uphold' : 'hide', item.id)">{{
              item.appeal ? '维持下架' : '下架'
            }}</VButton>
          </div>
        </article>
        <QuietState v-if="!queue.length" title="暂时没有内容" />
      </template>
      <template v-else-if="tab === '评论举报'">
        <article v-for="c in desk.comments" :key="c.id">
          <b>{{ c.reports }} 人举报</b>
          <p>{{ c.text }}</p>
          <CommentMedia v-if="c.medium" :item="c" review />
          <div class="row">
            <VButton class="soft" @click="reviewComment(c.id, true)">保留评论</VButton
            ><VButton class="text" @click="reviewComment(c.id, false)">删除评论</VButton>
          </div>
        </article>
        <QuietState v-if="!desk.comments.length" title="暂无评论举报" />
      </template>
      <template v-else-if="tab === '评价申诉'">
        <article v-for="a in desk.appeals" :key="a.id">
          <div class="grow">
            <h3>{{ a.score }} 分 · {{ a.comment }}</h3>
            <p>{{ a.appeal }}</p>
          </div>
          <VButton class="outline" @click="open('retainReview', a.id)">保留评价</VButton
          ><VButton class="text" @click="open('removeReview', a.id)">移除评价</VButton>
        </article>
        <QuietState v-if="!desk.appeals.length" title="暂无待复核评价"
      /></template>
      <template v-else-if="tab === '目的地'">
        <article v-for="p in s.db.places" :key="p.id">
          <Photo class="thumb" :name="p.photo" />
          <div class="grow">
            <b>{{ p.name }}</b>
            <p>{{ p.city }} · {{ p.theme }}</p>
          </div>
          <VButton class="outline" @click="open('place', p.id)">编辑</VButton>
        </article></template
      >
      <template v-else-if="tab === '公告'">
        <VButton class="primary" @click="open('publish')"><Plus />发布公告</VButton>
        <article v-for="n in desk.notices" :key="n.id">
          <div class="grow">
            <small
              >{{ n.place ? s.place(n.place)?.name : '全站' }} ·
              {{ fmt(n.expires, 'MM/dd HH:mm') }} 到期</small
            >
            <p>{{ n.message }}</p>
          </div>
          <VButton class="text" @click="open('revoke', n.id)">撤回</VButton>
        </article></template
      >
      <template v-else-if="tab === '账号管理' && desk.admin">
        <form class="row" @submit.prevent="load">
          <VInput
            class="grow"
            aria-label="查找账号"
            v-model.trim="q"
            maxlength="64"
            placeholder="用户名或昵称"
          /><VButton class="primary">查询</VButton>
        </form>
        <small>显示最近注册的 60 个匹配账号</small>
        <article v-for="a in desk.people" :key="a.id">
          <div class="grow">
            <h3>{{ a.name }} · {{ a.username }}</h3>
            <small
              >{{ roles[a.accessLevel] }} {{ a.suspended ? '· 已停用' : '' }} · 今日 AI {{ a.used }} /
              {{ a.daily }}</small
            >
          </div>
          <div class="row flow">
            <VButton class="outline" @click="open('limit', a.id, a.daily)">额度</VButton>
            <template v-if="a.id !== s.me.id"
              ><VButton
                v-for="r in Object.keys(roles).filter((x) => x !== a.accessLevel)"
                :key="r"
                class="text"
                @click="open(r, a.id)"
                >{{ labels[r] }}</VButton
              ><VButton class="text" @click="open(a.suspended ? 'restore' : 'freeze', a.id)">{{
                a.suspended ? '启用' : '停用'
              }}</VButton></template
            >
          </div>
        </article>
        <QuietState v-if="!desk.people.length" title="没找到这个账号"
      /></template>
      <template v-else-if="desk.admin">
        <article v-for="(l, i) in desk.logs" :key="i">
          <div class="grow">
            <small
              >{{ fmt(l.performed, 'MM/dd HH:mm') }} · {{ l.name }} · {{ labels[l.operation] }}</small
            >
            <p>{{ l.reason }}</p>
          </div>
          <small>{{ l.target }}</small>
        </article></template
      >
    </template>
    <Sheet v-if="pending" :title="labels[pending]" @close="pending = ''">
      <form class="stack" @submit.prevent="save">
        <template v-if="pending === 'publish'">
          <label
            >发布范围<VSelect
              ariaLabel="发布范围"
              v-model="notice.place"
              :choices="[{ id: '', name: '全站消息' }, ...s.db.places]"
          /></label>
          <label>公告内容<VText required maxlength="240" v-model.trim="notice.message" /></label>
          <label
            >来源链接<VInput
              v-model.trim="notice.source"
              placeholder="https://"
              type="url"
              :required="!!notice.place"
              maxlength="500"
          /></label>
          <small>目的地公告请附可核实的官方原文，发布前核对内容和有效期。</small>
          <label>有效天数<VNumber required min="1" max="90" v-model="notice.days" /></label>
        </template>
        <template v-if="pending === 'place' && edit && edit.guide">
          <label>名称<VInput v-model.trim="edit.name" required maxlength="64" /></label>
          <label>城市或地区<VInput v-model.trim="edit.city" required maxlength="32" /></label>
          <label>主题<VInput v-model.trim="edit.theme" required maxlength="32" /></label>
          <label>导语<VInput v-model.trim="edit.title" required maxlength="100" /></label>
          <label>适宜月份<VInput v-model="edit.guide.months" required maxlength="120" /></label>
          <label>参考花费<VInput v-model="edit.guide.cost" required maxlength="120" /></label>
          <label>交通<VInput v-model="edit.guide.transit" required maxlength="120" /></label>
          <label>住宿<VInput v-model="edit.guide.stay" required maxlength="120" /></label>
          <div class="row" v-if="!edit.guide.sample">
            <label>纬度<VNumber v-model="edit.guide.lat" step="any" min="-90" max="90" required /></label
            ><label
              >经度<VNumber v-model="edit.guide.lng" step="any" min="-180" max="180" required
            /></label>
          </div>
        </template>
        <label v-if="pending === 'limit'"
          >每日模型调用次数，0 为关闭<VNumber v-model="daily" min="0" max="1000" required
        /></label>
        <p v-if="target && desk?.people?.find((x) => x.id === target)">
          账号 · {{ desk.people.find((x) => x.id === target)?.username }}
        </p>
        <label>操作原因<VText v-model.trim="reason" maxlength="100" required /></label>
        <small>操作会记入日志，审核原因将告知相关用户。</small>
        <VButton class="primary" :disabled="busy || !reason">{{
          busy ? '正在保存…' : '确认' + labels[pending]
        }}</VButton>
      </form>
    </Sheet>
  </section>
</template>
<style scoped>
.ops {
  max-width: 1024px;
  margin: auto;
  display: grid;
  gap: 22px;
  grid-template-columns: minmax(0, 1fr);
}
.metrics {
  background: linear-gradient(115deg, #eef5fa, #faf9f5);
  border-radius: 18px;
  padding: 24px;
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 15px;
}
.metrics b {
  display: block;
  font-size: clamp(24px, 3vw, 38px);
  letter-spacing: -0.04em;
  font-variant-numeric: tabular-nums;
}
article {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 16px;
  padding-bottom: 18px;
  border-bottom: 1px solid #e6e9ed;
  overflow-wrap: anywhere;
}
.grow {
  flex: 1 1 240px;
  min-width: 0;
}
p {
  white-space: pre-line;
  line-height: 1.7;
  max-width: 70ch;
}
.flag {
  margin-top: 10px;
  color: #684524;
  background: #faf6ef;
  border-radius: 9px;
  padding: 9px 14px;
}
.thumb {
  width: 72px;
  height: 64px;
  border-radius: 8px;
}
@media (max-width: 650px) {
  .metrics {
    grid-template-columns: 1fr 1fr;
    padding: 16px;
  }
  .ops {
    gap: 16px;
  }
  article .grow {
    flex-basis: 180px;
  }
  .chips {
    flex-wrap: wrap;
  }
}
</style>
