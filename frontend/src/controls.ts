import {
  defineComponent,
  h,
  onMounted,
  onBeforeUnmount,
  shallowRef,
  type ComponentPublicInstance,
} from 'vue'
import Button from 'primevue/button'
import Aura from '@primeuix/themes/aura'
import { definePreset } from '@primeuix/themes'

export const VButton = defineComponent({
  inheritAttrs: false,
  setup(_, { attrs, slots }) {
    return () => h(Button, { type: 'submit', unstyled: true, ...attrs }, slots)
  },
})
const months = Array.from({ length: 12 }, (_, i) => String(i + 1) + '月')
export const vistaTheme = {
  theme: {
    preset: definePreset(Aura, {
      semantic: {
        primary: {
          50: '#eff6fa',
          100: '#e1eef6',
          200: '#c3dbea',
          300: '#94bbd5',
          400: '#6395b8',
          500: '#427ca4',
          600: '#34668b',
          700: '#2b5473',
          800: '#23435d',
          900: '#1b354b',
          950: '#122535',
        },
      },
    }),
    options: { darkModeSelector: false },
  },
  locale: {
    firstDayOfWeek: 1,
    monthNames: months,
    monthNamesShort: months,
    dayNames: ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'],
    dayNamesShort: [...'日一二三四五六'].map((d) => '周' + d),
    dayNamesMin: [...'日一二三四五六'],
    today: '今天',
    clear: '清空',
    chooseDate: '选择日期',
    chooseMonth: '选择月份',
    chooseYear: '选择年份',
    prevMonth: '上个月',
    nextMonth: '下个月',
    prevYear: '上一年',
    nextYear: '下一年',
    prevDecade: '前十年',
    nextDecade: '后十年',
    emptyMessage: '暂无选项',
    emptySearchMessage: '没有匹配项',
    selectionMessage: '已选择 {0} 项',
    emptySelectionMessage: '尚未选择',
    aria: {
      trueLabel: '已开启',
      falseLabel: '已关闭',
      nextHour: '增加一小时',
      prevHour: '减少一小时',
      nextMinute: '增加一分钟',
      prevMinute: '减少一分钟',
    },
  },
}

// Native dialogs occupy the browser top layer. Keep library popups in that same layer.
export function usePopup() {
  const control = shallowRef<ComponentPublicInstance>()
  const host = shallowRef<HTMLElement>()
  onMounted(() => {
    const parent = control.value?.$el.closest('dialog') || document.body
    const node = document.createElement('div')
    node.className = 'vistaPortal'
    parent.appendChild(node)
    host.value = node
  })
  onBeforeUnmount(() => host.value?.remove())
  function position() {
    const menu = host.value?.firstElementChild as HTMLElement | undefined
    if (!menu || !control.value) return
    const box = control.value.$el.getBoundingClientRect()
    const dock = document.querySelector('.bottom')?.getBoundingClientRect()
    const bottom = !host.value?.closest('dialog') && dock?.height ? dock.top : innerHeight
    if (menu.classList.contains('vistaMenu'))
      menu.style.setProperty('--menu-width', Math.max(155, box.width) + 'px')
    const below = bottom - box.bottom - 14,
      above = box.top - 14
    const height = menu.offsetHeight
    const up = below < height && above > below
    const limit = Math.max(150, up ? above : below)
    const left = Math.min(Math.max(10, box.left), innerWidth - menu.offsetWidth - 10)
    const top = up ? box.top - 5 - Math.min(height, limit) : box.bottom + 5
    Object.assign(menu.style, {
      position: 'fixed',
      left: Math.max(10, left) + 'px',
      top: Math.max(8, Math.min(top, bottom - Math.min(height, limit) - 8)) + 'px',
      maxHeight: limit + 'px',
      margin: '0',
    })
  }
  return { control, host, position }
}
