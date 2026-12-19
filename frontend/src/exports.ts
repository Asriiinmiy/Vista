import type { Trip, TripItem } from './model'
import { fmt, plus } from './clock'
import { triggers } from './travel'
export function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob),
    a = document.createElement('a')
  a.href = url
  a.download = name.replace(/[\\/:*?"<>|]/g, '_')
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z'
const esc = (s: string) =>
  s
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/[,;]/g, '\\$&')
    .replace(/[\r\0]/g, '')
function fold(line: string) {
  let out = '',
    width = 0
  const encoder = new TextEncoder()
  for (const c of line) {
    const bytes = encoder.encode(c).length
    if (width + bytes > 75) {
      out += '\r\n '
      width = 1
    }
    out += c
    width += bytes
  }
  return out
}
export function calendar(trip: Trip, items: TripItem[], actor: string, alarms: boolean) {
  const rows = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Vista//Journey//ZH', 'CALSCALE:GREGORIAN']
  for (const i of items) {
    rows.push(
      'BEGIN:VEVENT',
      'UID:' + trip.id + '-' + i.id + '@vista.local',
      'DTSTAMP:' + stamp(Date.now()),
      'SEQUENCE:' + trip.version,
      'SUMMARY:' + esc(i.name),
    )
    if (i.start) {
      rows.push('DTSTART:' + stamp(i.start), 'DTEND:' + stamp(i.end || i.start + 3600000))
      if (alarms)
        for (const at of new Set(
          i.reminders.filter((r) => r.user === actor).flatMap((r) => triggers(i, r)),
        )) {
          rows.push(
            'BEGIN:VALARM',
            'ACTION:DISPLAY',
            'DESCRIPTION:' + esc(i.name),
            'TRIGGER;VALUE=DATE-TIME:' + stamp(at),
            'END:VALARM',
          )
        }
    } else
      rows.push(
        'DTSTART;VALUE=DATE:' + i.date.replaceAll('-', ''),
        'DTEND;VALUE=DATE:' + plus(i.date, 1).replaceAll('-', ''),
      )
    rows.push('END:VEVENT')
  }
  rows.push('END:VCALENDAR')
  return rows.map(fold).join('\r\n') + '\r\n'
}
export function itinerary(trip: Trip, items: TripItem[]) {
  return [
    trip.name,
    ...trip.days.map((day) =>
      [
        day.date,
        ...items
          .filter((i) => i.date === day.date)
          .map((i) =>
            [
              i.start ? fmt(i.start, 'HH:mm', i.zone) + ' ' + i.zone : '时间待定',
              i.end ? '至 ' + fmt(i.end, 'MM/dd HH:mm', i.toZone) + ' ' + i.toZone : '',
              i.name,
            ]
              .filter(Boolean)
              .join(' '),
          ),
      ].join('\n'),
    ),
  ].join('\n\n')
}
