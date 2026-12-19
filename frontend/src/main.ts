import PrimeVue from 'primevue/config'
import InputText from 'primevue/inputtext'
import Textarea from 'primevue/textarea'
import Checkbox from 'primevue/checkbox'
import { startSession } from './api'
import { VButton, vistaTheme } from './controls'
import VSelect from './components/VSelect.vue'
import VNumber from './components/VNumber.vue'
import { defineAsyncComponent } from 'vue'
import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { createRouter, createWebHistory } from 'vue-router'
import App from './App.vue'
import Photo from './components/Photo.vue'
import Back from './components/Back.vue'
import { brand, brandName } from './brand'
import './style.css'
import './edition.css'
import './journal.css'
import './controls.css'
import './glass.css'
import './wide.css'
import './scroll.css'
import { installScroll } from './scroll'
const disposeScroll = installScroll()
if (import.meta.hot) import.meta.hot.dispose(disposeScroll)
const VDate = defineAsyncComponent(() => import('./components/VDate.vue'))
const paths = [
  ['ops', 'Operations', '管理后台'],
  ['explore', 'Explore', '公开旅行志'],
  ['discover', 'Discover', '发现'],
  ['places', 'Places', '目的地'],
  ['places/:id', 'Place', '景区此刻'],
  ['places/:id/related', 'Related', '景点相关分享'],
  ['notes/:id', 'Note', '旅行笔记'],
  ['mates', 'Mates', '找搭子'],
  ['mates/:id', 'Mate', '招募详情'],
  ['groups/:id/space', 'TeamSpace', '小组协作'],
  ['groups/:id', 'Group', '旅行小组'],
  ['assistant/chat', 'AssistantChat', '旅行对话'],
  ['assistant', 'Assistant', '旅行助手'],
  ['trips', 'Trips', '我的旅行'],
  ['trips/:id', 'Trip', '行程时间轴'],
  ['conversations', 'Conversations', '私信'],
  ['conversations/:id', 'Conversations', '私信'],
  ['inbox', 'Inbox', '消息'],
  ['journals', 'Journals', '我的手帐'],
  ['journals/:id', 'Journal', '旅行手帐'],
  ['settings/:section?', 'Settings', '设置'],
  ['footprints', 'Footprints', '旅行足迹'],
  ['me', 'Me', '我的'],
]
const pages = import.meta.glob('./pages/*.vue')
const router = createRouter({
  history: createWebHistory(),
  routes: [
    ...paths.map(([path, name, title]) => ({
      path: '/' + path,
      component: pages['./pages/' + name + '.vue'],
      meta: { title },
    })),
    { path: '/:pathMatch(.*)*', redirect: '/discover' },
  ],
  scrollBehavior(to, from, saved) {
    const observation = to.query.posted || to.query.highlight
    if (!saved && typeof observation === 'string' && to.path.startsWith('/places/')) {
      const el = document.getElementById('o' + observation)
      if (el) return { el, top: 110 }
    }
    if (to.path === from.path && !to.hash) return false
    return saved || (to.hash ? { el: to.hash, top: 100 } : { top: 0 })
  },
})
router.afterEach((to) => (document.title = to.meta.title + ' · ' + brandName + ' | ' + brand.title))
const link = document.createElement('link')
link.rel = 'icon'
link.href = brand.mark
document.head.append(link)
const app = createApp(App)
  .component('Photo', Photo)
  .component('Back', Back)
  .use(PrimeVue, vistaTheme)
  .component('VNumber', VNumber)
  .component('VSelect', VSelect)
  .component('VDate', VDate)
  .component('VButton', VButton)
  .component('VInput', InputText)
  .component('VText', Textarea)
  .component('VCheck', Checkbox)
  .use(createPinia())
  .use(router)
void startSession().then(() => app.mount('#app'))
declare module 'vue' {
  interface GlobalComponents {
    VNumber: typeof VNumber
    VSelect: typeof VSelect
    VDate: typeof VDate
    VButton: typeof VButton
    VInput: typeof InputText
    VText: typeof Textarea
    VCheck: typeof Checkbox
    Photo: typeof Photo
    Back: typeof Back
  }
}
