<script setup lang="ts">
import QuietState from '../components/QuietState.vue'
import {
  Footprints,
  Bookmark,
  PenLine,
  UsersRound,
  Send,
  Map,
  Menu,
  Settings2,
  Compass,
  ChevronRight,
  BookOpen,
} from 'lucide-vue-next'
import { ref, computed, watch } from 'vue'
import { History, Trash2, Sparkles } from 'lucide-vue-next'
import { useLibrary } from '../library'
import { ask } from '../confirm'
import Sheet from '../components/Sheet.vue'

import { useRoute, useRouter } from 'vue-router'
import { useStore } from '../store'
import Shelf from '../components/Shelf.vue'
import PostGrid from '../components/PostGrid.vue'
const s = useStore(),
  router = useRouter(),
  route = useRoute()
const menuOpen = ref(false)
const library = useLibrary(),
  folderId = ref(''),
  historyOpen = ref(false)
const folder = computed(() => library.folders.find((f) => f.id === folderId.value))
const visits = computed(() =>
  library.history.flatMap((v) => {
    if (v.kind === 'search') return []
    const subject = v.kind === 'post' ? s.db.posts.find((n) => n.id === v.term) : s.place(v.term)
    if (!subject) return []
    return [
      {
        ...v,
        title: 'images' in subject ? subject.title : subject.name,
        photo: 'images' in subject ? subject.images[0] : subject.photo,
        url: (v.kind === 'post' ? '/notes/' : '/places/') + v.term,
      },
    ]
  }),
)
async function clearVisits() {
  if (!(await ask('清除账号中的作品和景点浏览记录？', '清除记录'))) return
  await library.change('/history/post')
  await library.change('/history/place')
}
async function removeFolder() {
  if (!folder.value || !(await ask('仅删除收藏夹，作品仍会保留在全部收藏里。', '删除收藏夹'))) return
  if (await library.change('/folders/' + folder.value.id)) folderId.value = ''
}
watch(
  () => s.me.favorites.join(),
  () => void library.load(),
)
const tabs = [
  { label: '收藏', icon: Bookmark },
  { label: '笔记', icon: PenLine },
  { label: '招募', icon: UsersRound },
  { label: '申请', icon: Send },
  { label: '行程', icon: Map },
]
const tab = computed({
  get: () => '我的' + (tabs.find((t) => t.label === route.query.tab)?.label || '收藏'),
  set: (value: string) => {
    router.replace({ query: { ...route.query, tab: value === '我的收藏' ? undefined : value.slice(2) } })
  },
})

const list = computed(() =>
  s.db.mates.filter((m) =>
    tab.value === '我的招募' ? m.owner === s.me.id : m.apps.some((a) => a.user === s.me.id),
  ),
)
const suggestions = computed(() =>
  s.db.posts
    .filter(
      (p) =>
        p.author !== s.me.id &&
        !s.me.blocked?.includes(p.author) &&
        (!s.online || p.position) &&
        !s.me.skipped?.includes(p.id) &&
        ![p.theme, ...(p.tags || [])].some((t) => s.me.hiddenTopics?.includes(t)),
    )
    .sort((a, b) => (a.position || 0) - (b.position || 0))
    .slice(0, 3),
)
</script>
<template>
  <div class="myIndex">
    <div class="row pageTitle profile">
      <RouterLink to="/settings/profile" aria-label="编辑个人资料"
        ><Photo class="avatar" :name="s.me.avatar"
      /></RouterLink>
      <div class="grow">
        <h1>{{ s.me.name }}</h1>
        <p v-if="s.me.bio">{{ s.me.bio }}</p>
        <a href="#library" class="meta"
          >{{ s.me.follows.length }} 关注 · {{ s.me.favorites.length }} 收藏 ·
          {{ s.trips.length }} 趟旅行</a
        >
      </div>
      <VButton class="icon" aria-label="个人菜单" @click="menuOpen = true"><Menu /></VButton>
    </div>
    <Sheet v-if="menuOpen" title="我的" @close="menuOpen = false"
      ><RouterLink class="line" to="/settings/profile">编辑个人资料</RouterLink
      ><RouterLink class="line" to="/settings/interests">兴趣偏好</RouterLink
      ><RouterLink v-if="!s.online" class="line" to="/settings/account">登录 Vista</RouterLink
      ><RouterLink class="line" to="/settings"><Settings2 />设置</RouterLink></Sheet
    >
    <div class="myLibrary">
      <div class="section pageTitle libraryTabs" id="library">
        <VButton
          v-for="t in tabs"
          :key="t.label"
          :aria-label="t.label === '笔记' ? '我的发布' : '我的' + t.label"
          :aria-pressed="tab === '我的' + t.label"
          :class="{ active: tab === '我的' + t.label }"
          @click="tab = '我的' + t.label"
        >
          <component :is="t.icon" aria-hidden="true" />{{ t.label === '笔记' ? '发布' : t.label }}
        </VButton>
      </div>
      <div v-if="s.online && tab === '我的收藏'" class="row flow folderBar">
        <VSelect
          v-if="library.folders.length"
          v-model="folderId"
          ariaLabel="选择收藏夹"
          :choices="[{ id: '', name: '全部收藏' }, ...library.folders]"
        />
        <VButton v-if="folder" class="icon" aria-label="删除收藏夹" @click="removeFolder"
          ><Trash2
        /></VButton>
        <RouterLink
          v-if="s.me.favorites.length"
          class="text"
          :to="{ path: '/assistant', query: { folder: folderId || 'all' } }"
          ><Sparkles />用收藏规划</RouterLink
        >
        <VButton class="text" @click="historyOpen = true"><History />浏览历史</VButton>
      </div>
      <Sheet v-if="historyOpen" title="浏览历史" @close="historyOpen = false">
        <p v-if="library.error" class="warning" role="alert">{{ library.error }}</p>
        <QuietState v-else-if="!visits.length" title="还没有浏览记录" />
        <VButton v-else class="text" @click="clearVisits">清空浏览历史</VButton>
        <RouterLink v-for="v in visits" :key="v.term" :to="v.url" class="row line"
          ><Photo :name="v.photo" class="thumb" /><span class="grow">{{ v.title }}</span
          ><small>{{ new Date(v.at).toLocaleDateString('zh-CN') }}</small></RouterLink
        >
      </Sheet>
      <PostGrid
        v-if="tab === '我的收藏' || tab === '我的笔记'"
        :posts="
          s.db.posts.filter((n) =>
            tab === '我的收藏'
              ? s.me.favorites.includes(n.id) && (!folder || folder.posts.includes(n.id))
              : n.author === s.me.id,
          )
        "
      >
        <template #empty>
          <div v-if="tab === '我的收藏'">
            <QuietState
              :icon="Bookmark"
              title="留住下一站的灵感"
              detail="收藏的笔记、行程和手帐都会出现在这里。"
            >
              <RouterLink to="/discover" class="text"><Compass />去发现</RouterLink></QuietState
            >
            <div v-if="suggestions.length && !folder" class="desktop suggestions">
              <h3>你可能想收藏</h3>
              <PostGrid :posts="suggestions" />
            </div>
          </div>
          <QuietState
            v-else
            :icon="PenLine"
            title="你的第一篇分享"
            detail="分享一篇笔记、一条路线，或几段手帐。"
          >
            <VButton class="text" @click="s.open('发布')">发布分享</VButton></QuietState
          ></template
        >
      </PostGrid>
      <template v-else-if="tab === '我的行程'"
        ><RouterLink v-for="t in s.trips" :key="t.id" class="line" :to="'/trips/' + t.id">{{
          t.name
        }}</RouterLink
        ><RouterLink class="text" to="/trips"><Map aria-hidden="true" />管理行程</RouterLink></template
      >
      <template v-else
        ><RouterLink v-for="m in list" :key="m.id" class="line" :to="'/mates/' + m.id"
          >{{ m.name }} ·
          {{
            m.owner === s.me.id
              ? m.apps.filter((a) => a.state === '待审核').length + ' 待审核'
              : m.apps.find((a) => a.user === s.me.id)?.state
          }}</RouterLink
        >
        <QuietState
          v-if="!list.length"
          :icon="UsersRound"
          :title="tab === '我的招募' ? '下一趟，约谁同行？' : '想找人一起出发吗？'"
        >
          <VButton v-if="tab === '我的招募'" class="text" @click="s.open('找搭子')">发起招募</VButton>
          <RouterLink v-else class="text" to="/mates">看看同行邀请</RouterLink>
        </QuietState></template
      >
    </div>
    <div class="myShortcuts">
      <RouterLink class="settingsEntry row trace" to="/footprints"
        ><Footprints /><span class="grow">旅行足迹与年度报告</span><ChevronRight
      /></RouterLink>
    </div>
    <div class="personalShelf">
      <Shelf v-if="!s.me.hideJournal" compact /><RouterLink
        v-else
        class="row settingsEntry"
        to="/journals"
        ><BookOpen /><span class="grow">我的手帐</span><ChevronRight
      /></RouterLink>
    </div>
  </div>
</template>
<style scoped>
.folderBar {
  margin-bottom: 18px;
  gap: 12px;
}
.folderBar .vistaSelect {
  width: min(100%, 210px);
}
.folderBar .text:last-child {
  margin-left: auto;
}
.profile {
  padding-bottom: 24px;
  border-bottom: 1px solid var(--line);
  gap: 16px;
}
.profile small {
  display: block;
  margin-top: 4px;
}
.profile p {
  font-size: 14px;
  overflow-wrap: anywhere;
  color: var(--dim);
}
.personalShelf {
  margin: 42px 0 12px;
  padding-top: 24px;
  border-top: 1px solid var(--line);
}
.settingsEntry {
  font-weight: 600;
  min-height: 64px;
  width: 100%;
  border-block: 1px solid var(--line);
  gap: 12px;
  margin: 16px 0 6px;
}
.settingsEntry svg {
  color: var(--action);
}
.settingsEntry:hover {
  color: var(--action);
}
.section.libraryTabs {
  margin-top: 0;
}
.libraryTabs {
  display: flex;
  border-bottom: 1px solid var(--line);
  gap: 32px;
}
.libraryTabs button {
  padding-bottom: 8px;
  color: var(--dim);
}
.libraryTabs button.active {
  color: var(--action);
}
.libraryTabs button:hover {
  color: var(--action);
}
.libraryTabs svg {
  width: 18px;
}
@media (max-width: 640px) {
  .libraryTabs {
    gap: 0;
    justify-content: space-between;
  }
  .libraryTabs button {
    flex-direction: column;
    gap: 4px;
    padding: 4px 0 8px;
    font-size: 13px;
  }
  .profile {
    padding-bottom: 17px;
    gap: 12px;
  }
  .profile .avatar {
    width: 56px;
    height: 56px;
  }
  .profile h1 {
    font-size: 26px;
    font-weight: 650;
    margin-bottom: 5px;
  }
}
.myIndex .profile {
  padding: 26px 18px;
  background: linear-gradient(#eaf6ff, white);
  border: none;
  border-radius: 24px;
}
.myIndex .profile .avatar {
  width: 76px;
  height: 76px;
}
.myIndex .trace {
  padding: 20px;
  background: #eaf1f6;
  border-radius: 18px;
  margin: 15px 0;
}
.myIndex .libraryTabs button {
  min-height: 48px;
}
@media (max-width: 860px) {
  .myIndex {
    display: flex;
    flex-direction: column;
  }

  .myIndex .personalShelf {
    margin-top: 12px;
  }
}
.myIndex .profile small {
  display: block;
  font-size: 12px;
}
.myIndex .profile h1 {
  overflow-wrap: anywhere;
}
@media (max-width: 520px) {
  .myIndex .profile {
    padding-inline: 12px;
    gap: 9px;
  }
  .myIndex .profile .avatar {
    width: 64px;
    height: 64px;
  }
}

.myIndex > .personalShelf {
  grid-column: 1/-1;
  min-width: 0;
  margin: 18px 0 12px;
  padding-top: 16px;
}
.myIndex .myLibrary,
.myIndex .myShortcuts {
  min-width: 0;
}
.myIndex .libraryTabs {
  flex-wrap: nowrap;
  overflow-x: auto;
}
.myIndex .libraryTabs button {
  flex: none;
  white-space: nowrap;
}
</style>
