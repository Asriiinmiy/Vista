import { watch, type ObjectDirective } from 'vue'
import { useRoute } from 'vue-router'
import { useStore } from './store'
import { liquidGlass } from './vendor/glasswork/lens.js'
import { adapt, sampler, pickInk, tintFloor } from './vendor/glasswork/adapt.js'

function repaint(el: HTMLElement) {
  if (document.documentElement.dataset.engine !== 'webkit') return
  el.style.setProperty('--redraw', 'transform')
  requestAnimationFrame(() => requestAnimationFrame(() => el.style.removeProperty('--redraw')))
}

export function useGlass() {
  const s = useStore(),
    route = useRoute()
  watch(
    () => [s.me.lightGlass, s.me.darkGlass, route.path],
    () => {
      const root = document.documentElement
      root.style.setProperty('--l-k', String(s.me.lightGlass ?? 1))
      root.style.setProperty('--d-k', String(s.me.darkGlass ?? 1))
      if (root.dataset.engine === 'webkit')
        document.querySelectorAll<HTMLElement>('.glass').forEach(repaint)
    },
    { immediate: true, flush: 'post' },
  )
}

const lenses = new WeakMap<HTMLElement, () => void>()
export const vRefract: ObjectDirective<HTMLElement> = {
  mounted(el) {
    const solid = matchMedia('(prefers-reduced-transparency: reduce), (forced-colors: active)')
    const lens = liquidGlass(el, { enabled: !solid.matches })
    const sync = () => lens.update({ enabled: !solid.matches })
    solid.addEventListener('change', sync)
    lenses.set(el, () => {
      solid.removeEventListener('change', sync)
      lens.destroy()
    })
  },
  unmounted(el) {
    lenses.get(el)?.()
  },
}

// Sample only the photo, never page content. Buttons over the same shot share one reading.
const groups = new WeakMap<HTMLElement, () => void>()
export const vPhotoGlass: ObjectDirective<HTMLElement> = {
  mounted(el) {
    const stage = el.closest('.hero') || el
    const controls = [...el.querySelectorAll<HTMLElement>('.glass')]
    const reader = sampler()
    let ink: 'light' | 'dark' | undefined
    function sync() {
      const photo = stage.querySelector<HTMLImageElement>('img:not(.landscape-leave-active)')
      if (!photo?.complete || !photo.naturalWidth) return
      const rect = photo.getBoundingClientRect()
      if (!rect.width || !rect.height || !reader.capture(photo, rect.width, rect.height)) return
      const first = controls[0].getBoundingClientRect(),
        last = controls[controls.length - 1].getBoundingClientRect()
      const patch = reader.sample({
        x: first.left - rect.left,
        y: first.top - rect.top,
        w: last.right - first.left,
        h: first.height,
      })
      reader.clear()
      if (!patch) return
      ink = pickInk(patch.luminance, ink)
      const { density, saturate } = adapt(patch, ink)
      const dark = ink === 'light'
      const floor = tintFloor(patch.luminance, patch.texture, ink, dark ? 0.12 : 1)
      for (const button of controls) {
        button.dataset.kind = dark ? 'dark' : 'light'
        button.style.setProperty('--density', String(density))
        button.style.setProperty('--keep', String(saturate))
        button.style.setProperty('--floor', String(Math.max(0.14, floor)))
        repaint(button)
      }
    }
    const observer = new ResizeObserver(sync)
    observer.observe(stage)
    stage.addEventListener('load', sync, true)
    groups.set(el, () => {
      observer.disconnect()
      stage.removeEventListener('load', sync, true)
    })
  },
  unmounted(el) {
    groups.get(el)?.()
  },
}
