import { shallowRef } from 'vue'
export const confirmation = shallowRef<{
  text: string
  action: string
  resolve: (answer: boolean) => void
}>()
export function ask(text: string, action: string) {
  return new Promise<boolean>((resolve) => {
    confirmation.value?.resolve(false)
    confirmation.value = { text, action, resolve }
  })
}
export function answer(ok: boolean) {
  confirmation.value?.resolve(ok)
  confirmation.value = undefined
}
