// Native scrolling remains in charge of touch, trackpads and keyboard.
const scrollable = (value: string) => value === 'auto' || value === 'scroll'
function horizontalWheel(event: WheelEvent) {
  if (
    event.defaultPrevented ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    event.deltaX ||
    !event.deltaY ||
    !event.cancelable
  )
    return
  for (const element of event.composedPath()) {
    if (!(element instanceof HTMLElement) || element === document.body) continue
    const max = element.scrollWidth - element.clientWidth
    const tall = element.scrollHeight > element.clientHeight + 1
    if (max <= 1 && !tall) continue
    const style = getComputedStyle(element)
    if (tall && scrollable(style.overflowY) && !event.shiftKey) return
    if (max <= 1 || !scrollable(style.overflowX)) continue
    const delta =
      event.deltaY * (event.deltaMode === 1 ? 24 : event.deltaMode === 2 ? element.clientWidth : 1)
    const left = element.scrollLeft
    if (delta > 0 ? left >= max - 1 : left <= 1) return
    event.preventDefault()
    element.scrollLeft = Math.max(0, Math.min(left + delta, max))
    return
  }
}

// A single non-layout overlay follows the last scrolled element, including modal sheets.
export function installScroll() {
  const indicator = document.createElement('div')
  indicator.className = 'scrollHint'
  indicator.setAttribute('aria-hidden', 'true')
  let timer = 0,
    frame = 0
  function hide() {
    indicator.classList.remove('moving')
  }
  function draw(el: HTMLElement) {
    if (
      !el.isConnected ||
      el.closest('.compact .books') ||
      matchMedia('(forced-colors: active)').matches
    )
      return hide()
    const root = el === document.scrollingElement
    const rect = root
      ? { left: 0, top: 0, bottom: innerHeight, right: innerWidth }
      : el.getBoundingClientRect()
    const horizontal =
      !root && el.scrollWidth > el.clientWidth + 1 && scrollable(getComputedStyle(el).overflowX)
    const span = horizontal ? el.clientWidth : el.clientHeight
    const size = horizontal ? el.scrollWidth : el.scrollHeight
    if (
      size <= span + 1 ||
      span < 40 ||
      (!horizontal && !root && !scrollable(getComputedStyle(el).overflowY))
    )
      return hide()
    const track = span - 10
    const length = Math.min(track, Math.max(28, (track * span) / size))
    const offset = 5 + (track - length) * ((horizontal ? el.scrollLeft : el.scrollTop) / (size - span))
    const x = horizontal ? rect.left + offset : rect.right - 6
    const y = horizontal ? rect.bottom - 5 : rect.top + offset
    const host = el.closest('dialog[open]') || document.body
    if (indicator.parentElement !== host) host.appendChild(indicator)
    indicator.style.cssText =
      'width:' +
      (horizontal ? length : 3) +
      'px;height:' +
      (horizontal ? 3 : length) +
      'px;transform:translate3d(' +
      x +
      'px,' +
      y +
      'px,0)'
    indicator.classList.add('moving')
    clearTimeout(timer)
    timer = window.setTimeout(hide, 580)
  }
  const update = (e: Event) => {
    const el = e.target === document ? document.scrollingElement : e.target
    if (!(el instanceof HTMLElement)) return
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => draw(el))
  }
  document.addEventListener('wheel', horizontalWheel, { passive: false })
  document.addEventListener('scroll', update, { capture: true, passive: true })
  window.addEventListener('resize', hide)
  return () => {
    clearTimeout(timer)
    cancelAnimationFrame(frame)
    indicator.remove()
    document.removeEventListener('wheel', horizontalWheel)
    document.removeEventListener('scroll', update, true)
    window.removeEventListener('resize', hide)
  }
}
