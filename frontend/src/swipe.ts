export function useSwipe(step: (delta: number) => void) {
  let start: { x: number; y: number; id: number } | undefined
  let dragged = false
  function cancel() {
    start = undefined
  }
  function down(event: PointerEvent) {
    if (!event.isPrimary || event.button !== 0) return cancel()
    dragged = false
    start = { x: event.clientX, y: event.clientY, id: event.pointerId }
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  }
  function up(event: PointerEvent) {
    if (!start || start.id !== event.pointerId) return
    const dx = event.clientX - start.x,
      dy = event.clientY - start.y
    cancel()
    dragged = Math.max(Math.abs(dx), Math.abs(dy)) > 9
    if (Math.abs(dx) > 40 && Math.abs(dx) > 1.35 * Math.abs(dy)) step(dx < 0 ? 1 : -1)
  }
  function draggedClick(event: MouseEvent) {
    if (!dragged || !event.detail) return false
    event.preventDefault()
    return true
  }
  return { down, up, cancel, draggedClick }
}
