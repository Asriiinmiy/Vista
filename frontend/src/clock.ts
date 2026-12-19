import { DateTime, IANAZone } from 'luxon'
export const zone = 'Asia/Shanghai'
export const minute = 60000
export const uid = () =>
  crypto.randomUUID?.() ??
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join('')
export const validZone = (z: string) => IANAZone.isValidZone(z)
export const fmt = (t: number, pattern = 'HH:mm', z = zone) =>
  DateTime.fromMillis(t, { zone: z, locale: 'zh-CN' }).toFormat(pattern)
export const date = (t: number, z = zone) => fmt(t, 'yyyy-MM-dd', z)
export function instant(d: string, time = '00:00', z = zone) {
  const v = DateTime.fromISO(d + 'T' + time, { zone: z })
  return v.isValid && v.toFormat('HH:mm') === time ? v.toMillis() : NaN
}
export const plus = (d: string, i: number) =>
  DateTime.fromISO(d, { zone }).plus({ days: i }).toISODate() || ''
export const distance = (a: string, b: string) => Math.round((instant(b) - instant(a)) / 86400000)
export const ago = (t: number, now: number) => {
  const n = Math.floor((now - t) / minute)
  return n < 1
    ? '刚刚'
    : n < 60
      ? n + ' 分钟前'
      : n < 1440
        ? Math.floor(n / 60) + ' 小时前'
        : Math.floor(n / 1440) + ' 天前'
}
export const stamp = (ms: number, z = zone) => fmt(ms, "yyyy-MM-dd'T'HH:mm", z)
