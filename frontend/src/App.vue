<script setup lang="ts">
import { refreshDiscovery } from './discovery'
import { fields, matching, relevance } from './lookup'
import { computed, watch, ref } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import {
  ArrowRight,
  Mail,
  SearchX,
  Search,
  Compass,
  UsersRound,
  Map,
  UserRound,
  Plus,
  Sparkles,
  Camera,
  NotebookPen,
  PenLine,
  Clock3,
} from 'lucide-vue-next'
import { useLibrary } from './library'
import { account } from './api'
import { tagsOf } from './stories'
import ShareStory from './components/ShareStory.vue'
import { vRefract, useGlass } from './glass'
import { answer } from './confirm'
import ConfirmAction from './components/ConfirmAction.vue'
import QuietState from './components/QuietState.vue'
import QuickJournal from './components/QuickJournal.vue'
import { useJournal } from './journal'
import { brand, brandName } from './brand'
import { useStore } from './store'
import { temporary } from './repository'
import { fmt } from './clock'
import Sheet from './components/Sheet.vue'
import Publish from './components/Publish.vue'
import TripPicker from './components/TripPicker.vue'
import PlaceSummary from './components/PlaceSummary.vue'
import RecruitForm from './components/RecruitForm.vue'
const s = useStore(),
  router = useRouter(),
  route = useRoute()
const journal = useJournal()
const library = useLibrary()
const searches = computed(() => library.history.filter((item) => item.kind === 'search').slice(0, 8))
const searchNow = () => {
  if (s.filters.q.trim()) void library.visit('search', s.filters.q)
}
watch(
  () => route.path,
  () => {
    if (!s.online) return
    if (route.params.id && s.panel === '搜索') searchNow()
    const id = String(route.params.id || '')
    if (route.path.startsWith('/notes/') && s.db.posts.some((n) => n.id === id))
      void library.visit('post', id)
    else if (route.path.startsWith('/places/') && s.place(id)) void library.visit('place', id)
    else void library.load()
  },
  { immediate: true },
)
useGlass()
const nav = [
  ['discover', '发现'],
  ['places', '目的地'],
  ['mates', '找搭子'],
  ['trips', '我的旅行'],
]
const mobile = [
  { id: 'discover', icon: Compass, name: '发现' },
  { id: 'mates', icon: UsersRound, name: '找搭子' },
  { id: '', icon: Plus, name: '发布' },
  { id: 'trips', icon: Map, name: '行程' },
  { id: 'me', icon: UserRound, name: '我的' },
]
const immersive = computed(() => route.path.startsWith('/trips/') || route.path.startsWith('/assistant'))
const current = computed(() => route.path.split('/')[1] || 'discover')
const dockIndex = computed(() => mobile.findIndex((t) => t.id === current.value))
function repeatNav(e: MouseEvent, path: string) {
  if (
    path === 'discover' &&
    route.path === '/discover' &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    !e.shiftKey &&
    e.button === 0
  ) {
    e.preventDefault()
    selectTab(path)
  }
}
function selectTab(id: string) {
  if (!id) return s.open('发布')
  if (route.path === '/' + id) {
    if (id === 'discover') refreshDiscovery.value++
    window.scrollTo({
      top: 0,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    })
    return
  }
  router.push('/' + id)
}
watch(
  () => route.fullPath,
  () => {
    s.panel = ''
    answer(false)
  },
)
let searchOrigin = '',
  selectedScope = '全部'
router.beforeEach((to, from) => {
  if (s.panel === '搜索' && to.fullPath !== from.fullPath) {
    searchOrigin = from.fullPath
    selectedScope = scope.value
  }
})
router.afterEach((to) => {
  if (searchOrigin === to.fullPath) {
    searchOrigin = ''
    setTimeout(() => {
      s.open('搜索')
      scope.value = selectedScope
    }, 0)
  }
})
const scope = ref('全部'),
  limit = ref(6)
const tagQuery = computed(() => /[#＃]/.test(s.filters.q))
watch(
  () => s.panel,
  () => {
    if (s.panel !== '搜索') scope.value = '全部'
    limit.value = 6
  },
)
watch(
  () => s.filters.q,
  () => {
    limit.value = 6
  },
)
const places = computed(() =>
  scope.value !== '全部' && scope.value !== '地点'
    ? []
    : matching(s.db.places, (p) => relevance(s.filters.q, fields(p))),
)
const notes = computed(() =>
  matching(
    s.db.posts.filter(
      (n) =>
        !s.me.blocked?.includes(n.author) &&
        (scope.value === '全部' || (n.kind || '笔记') === scope.value),
    ),
    (n) =>
      relevance(
        s.filters.q,
        [
          n.title,
          n.body || '',
          n.kind || '笔记',
          s.user(n.author).name,
          ...tagsOf(n),
          ...(n.excerpts || []),
          ...n.route.flatMap((id) => (s.place(id) ? fields(s.place(id)) : [])),
        ],
        tagsOf(n),
      ),
  ),
)
const matches = computed(() =>
  !s.filters.q.trim() || !['全部', '搭子'].includes(scope.value)
    ? []
    : matching(
        s.db.mates.filter((m) => !m.closed && !m.paused && !s.me.blocked?.includes(m.owner)),
        (m) => relevance(s.filters.q, [m.name, m.interest, m.from, ...fields(s.place(m.place))]),
      ),
)
const suggested = computed(() => [...new Set(notes.value.flatMap(tagsOf))].slice(0, 5))
const unread = computed(() => (s.me.hideBadge ? 0 : s.messages.filter((m) => !m.read).length))
</script>
<template>
  <header v-if="!immersive" class="masthead">
    <div class="wrap row between">
      <div id="mobileBack"></div>
      <RouterLink class="brand row" :aria-label="brandName" to="/discover"
        ><img :src="brand.mark" alt="" /><b>{{ brand.en }}</b
        ><span>{{ brand.cn }}</span></RouterLink
      >
      <nav v-if="!['ops', 'explore'].includes(current)" class="desktop row" aria-label="主导航">
        <RouterLink
          v-for="[path, title] in nav"
          :key="path"
          @click="repeatNav($event, path)"
          :to="'/' + path"
          :aria-current="route.path.startsWith('/' + path) ? 'page' : undefined"
          :class="{ active: route.path.startsWith('/' + path) }"
          >{{ title }}</RouterLink
        >
      </nav>
      <RouterLink v-if="['ops', 'explore'].includes(current)" class="text" to="/discover">{{
        account ? '发现' : '本机演示'
      }}</RouterLink>
      <div v-else class="row tools">
        <VButton
          v-if="current === 'notes'"
          class="icon mobile notePublish"
          aria-label="发布"
          @click="s.open('发布')"
        >
          <Plus />
        </VButton>
        <VButton aria-label="搜索" data-tip="搜索" class="icon" @click="s.open('搜索')">
          <Search />
        </VButton>
        <RouterLink class="assistantLink desktop" to="/assistant"><Sparkles />旅行助手</RouterLink>

        <RouterLink
          class="icon mailbox"
          :class="{ toolOn: route.path === '/inbox' }"
          to="/inbox"
          aria-label="我的消息"
          :data-tip="unread ? '我的消息 · ' + unread + ' 条未读' : '我的消息'"
          :aria-description="unread ? unread + ' 条未读' : '已读完'"
        >
          <Mail aria-hidden="true" /><b v-if="unread" aria-hidden="true"
        /></RouterLink>
        <RouterLink to="/me" class="desktop icon" aria-label="我的" data-tip="我的"
          ><Photo :name="s.me.avatar" class="avatar"
        /></RouterLink>
      </div>
    </div>
  </header>
  <div v-if="temporary" class="notice">存储不可用或版本不兼容，新改动仅本次会话有效</div>
  <div v-if="s.connection" class="notice row center" role="alert">
    {{ s.connection }} <VButton class="text" @click="s.refresh">重新连接</VButton>
  </div>
  <div v-if="s.db.fixed" class="notice row center">
    <RouterLink to="/settings/demo"><Clock3 />演示时钟 {{ fmt(s.now, 'MM/dd HH:mm') }}</RouterLink
    ><VButton @click="s.advance(1)">+1 分钟</VButton><VButton @click="s.advance(0)">下一次提醒</VButton>
  </div>
  <main :class="immersive ? 'studio' : 'wrap'"><RouterView :key="route.path + '-' + s.me.id" /></main>
  <footer v-if="!immersive && !route.params.id" class="wrap">
    {{ account ? '已连接 Vista' : current === 'explore' ? '游客浏览' : '演示数据' }} · 内置摄影为示意图
    <RouterLink v-if="!['ops', 'explore'].includes(current)" class="text" to="/explore"
      >公开旅行志</RouterLink
    >
  </footer>
  <ConfirmAction />
  <nav
    v-if="['discover', 'me', 'mates', 'trips', 'places'].includes(current) && !route.params.id"
    class="bottom mobile glass"
    data-pill
    v-refract
    aria-label="主导航"
    :style="{ '--tab': Math.max(dockIndex, 0) }"
  >
    <span class="tabLens" :class="{ visibleTab: dockIndex >= 0 }" aria-hidden="true" />
    <VButton
      v-for="t in mobile"
      :key="t.id"
      :aria-current="t.id === current ? 'page' : undefined"
      :class="{ selected: t.id === current, publish: !t.id }"
      @click="selectTab(t.id)"
    >
      <component :is="t.icon" aria-hidden="true" /><span :class="{ visuallyHidden: !t.id }">{{
        t.name
      }}</span>
    </VButton>
  </nav>
  <Transition
    ><VButton
      v-if="s.toast && !(journal.trash && route.path.startsWith('/journals/'))"
      class="toast"
      role="status"
      @click="
        () => {
          s.toast = ''
          if (s.jump) router.push(s.jump)
        }
      "
    >
      {{ s.toast }} <ArrowRight v-if="s.jump" aria-hidden="true" /></VButton
  ></Transition>
  <QuickJournal v-if="journal.editing" :key="journal.editing.id" />
  <Sheet v-if="s.panel" :key="s.panel" :title="s.panel" @close="s.panel = ''">
    <div v-if="s.panel === '发布'" class="publishMenu">
      <VButton @click="journal.begin()"><NotebookPen />记一笔 <small>仅自己可见</small></VButton>
      <VButton aria-label="发近况" @click="s.open('发近况')">
        <Camera />发近况<small>公开 · 景区此刻</small>
      </VButton>
      <VButton aria-label="写笔记" @click="s.open('写笔记')">
        <PenLine />写笔记<small>公开 · 社区</small>
      </VButton>
      <VButton aria-label="分享行程" @click="s.open('分享行程')"
        ><Map />分享行程<small>公开 · 景点路线</small></VButton
      >
      <VButton aria-label="分享手帐" @click="s.open('分享手帐')"
        ><NotebookPen />分享手帐<small>公开 · 自选片段</small></VButton
      >
      <VButton aria-label="找搭子" @click="s.open('找搭子')">
        <UsersRound />找搭子<small>公开 · 招募同行</small>
      </VButton>
    </div>
    <template v-else-if="s.panel === '搜索'"
      ><VInput
        unstyled
        v-model="s.filters.q"
        type="search"
        @keydown.enter.prevent="!$event.isComposing && searchNow()"
        maxlength="100"
        @keydown.esc.prevent="!$event.isComposing && (s.panel = '')"
        aria-label="搜索地点、分享或话题"
        placeholder="搜索地点、分享或 #话题"
        autofocus
      />
      <template v-if="!s.filters.q && searches.length">
        <div class="row between">
          <h3>最近搜索</h3>
          <VButton class="text" @click="library.change('/history/search')">清空搜索历史</VButton>
        </div>
        <div class="searchTags">
          <VButton v-for="h in searches" :key="h.term" @click="s.filters.q = h.term">{{
            h.term
          }}</VButton>
        </div>
      </template>
      <div v-if="!s.filters.q" class="searchTags">
        <VButton type="button" v-for="tag in suggested" :key="tag" @click="s.filters.q = '#' + tag"
          >#{{ tag }}</VButton
        >
      </div>
      <div class="chips" v-if="s.filters.q">
        <VButton
          v-for="t in ['全部', '地点', '笔记', '行程', '手帐', '搭子']"
          :key="t"
          :class="{ on: scope === t }"
          :aria-pressed="scope === t"
          @click="scope = t"
          >{{ t }}</VButton
        >
      </div>
      <small v-else>用空格组合关键词，例如「杭州 湖泊」或「#摄影 #徒步」。</small>
      <h3 v-if="places.length">目的地 · {{ places.length }}</h3>
      <PlaceSummary v-for="p in places.slice(0, limit)" :key="p.id" :id="p.id" />
      <h3 v-if="notes.length">{{ tagQuery ? notes.length + ' 篇相关作品' : '旅行分享' }}</h3>
      <RouterLink v-for="n in notes.slice(0, limit)" :key="n.id" class="line" :to="'/notes/' + n.id"
        ><Photo class="thumb" :name="n.images[0]" />{{ n.title
        }}<small>{{ n.kind || '笔记' }}</small></RouterLink
      >
      <h3 v-if="matches.length">同行招募 · {{ matches.length }}</h3>
      <RouterLink v-for="m in matches.slice(0, limit)" :key="m.id" class="line" :to="'/mates/' + m.id"
        >{{ m.name }}<small>{{ m.start }} · {{ m.from }}出发</small></RouterLink
      >
      <VButton
        v-if="Math.max(places.length, notes.length, matches.length) > limit"
        class="text"
        @click="limit += 8"
        >查看更多结果</VButton
      >
      <QuietState
        v-if="!places.length && !notes.length && !matches.length"
        :icon="SearchX"
        title="没有匹配结果"
        detail="试试地名、景点，或「摄影」「徒步」这样的主题。"
        ><VButton class="text" @click="s.filters.q = ''">清空搜索</VButton></QuietState
      ></template
    >
    <ShareStory v-else-if="['分享行程', '分享手帐'].includes(s.panel)" />
    <Publish v-else-if="['写笔记', '发近况'].includes(s.panel)" /><RecruitForm
      v-else-if="s.panel === '找搭子'"
    />
    <TripPicker v-else />
  </Sheet>
</template>
