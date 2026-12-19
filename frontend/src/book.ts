import type { Entry } from './journal'
import { journalBlob } from './repository'
async function picture(owner: string, src: string) {
  if (src.startsWith('private:')) return createImageBitmap(await journalBlob(owner, src))
  if (!/^[a-z]+$/.test(src)) throw Error('照片不可用')
  return createImageBitmap(await (await fetch('/p/' + src + '.webp')).blob())
}
export async function composeBook(
  entries: Entry[],
  title: string,
  owner: string,
  stamp: boolean,
  print: boolean,
  signal: AbortSignal,
) {
  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = print ? 1526 : 8192
  const c = canvas.getContext('2d')!
  const result: Blob[] = []
  let y = 0
  function begin() {
    c.fillStyle = '#fcfaf5'
    c.fillRect(0, 0, canvas.width, canvas.height)
    c.fillStyle = '#304e64'
    c.font = 'bold 40px Georgia'
    c.fillText('Vista', 72, 93)
    c.font = '26px sans-serif'
    c.fillText('望野     /     ' + title, 204, 91, 720)
    c.fillText(String(result.length + 1).padStart(2, '0'), 952, 91)
    c.fillStyle = '#c8d4db'
    c.fillRect(72, 134, 936, 2)
    y = 192
  }
  async function finish() {
    signal.throwIfAborted()
    const out = document.createElement('canvas')
    out.width = 1080
    out.height = print ? 1526 : Math.min(y + 54, canvas.height)
    out.getContext('2d')!.drawImage(canvas, 0, 0)
    const file = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, 'image/png'))
    if (!file) throw Error('页面太长，请减少勾选记录。')
    result.push(file)
    out.width = 0
  }
  async function reserve(size: number) {
    if (y + size > canvas.height - 56) {
      await finish()
      begin()
    }
  }
  async function paragraph(text: string, note = '', size = 35) {
    const font = size + 'px sans-serif'
    c.font = font
    const lines: string[] = []
    let line = ''
    for (const ch of text) {
      if (ch === '\n' || c.measureText(line + ch).width > 850) {
        lines.push(line)
        line = ''
      }
      if (ch !== '\n') line += ch
    }
    if (line) lines.push(line)
    const step = Math.ceil(size * 1.72)
    for (const line of lines) {
      await reserve(step)
      c.font = font
      if (note) {
        c.fillStyle = note
        c.fillRect(72, y, 936, step)
      }
      c.fillStyle = '#24384a'
      c.fillText(line, note ? 108 : 76, y + size + 8)
      y += step
    }
    y += 30
  }
  begin()
  for (const entry of entries) {
    signal.throwIfAborted()
    if (entry.ownerId !== owner) throw Error('无法导出这篇手帐。')
    await reserve(245)
    c.fillStyle = '#42698a'
    c.font = 'bold 38px Georgia'
    c.fillText(entry.day.replaceAll('-', '  /  '), 76, y + 33)
    y += 68
    if (stamp && entry.place) await paragraph(entry.place, '', 30)
    for (const b of entry.blocks) {
      if (b.kind === 'photo') {
        const img = await picture(owner, b.src)
        try {
          const ratio = Math.min(872 / img.width, 935 / img.height)
          const w = img.width * ratio,
            h = img.height * ratio
          await reserve(h + 112)
          c.fillStyle = '#fff'
          c.fillRect((1080 - w) / 2 - 20, y, w + 40, h + 48)
          c.drawImage(img, (1080 - w) / 2, y + 18, w, h)
          c.fillStyle = '#c7dbe6bb'
          c.fillRect(446, y - 16, 188, 53)
          y += h + 64
          if (b.caption) await paragraph(b.caption, '', 28)
        } finally {
          img.close()
        }
      } else if (b.text.trim())
        await paragraph(
          b.text,
          b.kind === 'memo' ? { blue: '#e3eff4', cream: '#f6edcb', apricot: '#fae5d6' }[b.color] : '',
        )
    }
    y += 36
  }
  await finish()
  canvas.width = 0
  return result
}
