// Replays a drive.py recording through a headless xterm and writes one screen snapshot per change,
// as style runs, so the video draws nib's real output instead of an imitation of it.
import { readFileSync, writeFileSync } from 'node:fs'
import xterm from '@xterm/headless'

const [, , input, output, mode] = process.argv
const rec = JSON.parse(readFileSync(input, 'utf8'))
const term = new xterm.Terminal({ cols: rec.cols, rows: rec.rows, allowProposedApi: true, scrollback: 5000 })

const styles = []
const styleIndex = new Map()
const cell = term.buffer.active.getNullCell()

function color(mode, value) {
  if (mode === 0) return null
  if (mode === 1 << 24 || mode === 16777216) return value
  return value
}

function styleOf(c) {
  const s = {
    fg: c.isFgDefault() ? null : c.isFgRGB() ? '#' + c.getFgColor().toString(16).padStart(6, '0') : c.getFgColor(),
    bg: c.isBgDefault() ? null : c.isBgRGB() ? '#' + c.getBgColor().toString(16).padStart(6, '0') : c.getBgColor(),
    b: c.isBold() ? 1 : 0,
    d: c.isDim() ? 1 : 0,
    i: c.isItalic() ? 1 : 0,
    u: c.isUnderline() ? 1 : 0,
    r: c.isInverse() ? 1 : 0,
  }
  const key = JSON.stringify(s)
  if (!styleIndex.has(key)) {
    styleIndex.set(key, styles.length)
    styles.push(s)
  }
  return styleIndex.get(key)
}

function screen() {
  const buf = term.buffer.active
  const lines = []
  for (let y = 0; y < buf.length; y++) {
    const line = buf.getLine(y)
    const runs = []
    let text = ''
    let style = -1
    for (let x = 0; x < term.cols; x++) {
      line.getCell(x, cell)
      if (cell.getWidth() === 0) continue
      const st = styleOf(cell)
      const ch = cell.getChars() || ' '
      if (st !== style && text !== '') {
        runs.push([text, style])
        text = ''
      }
      style = st
      text += ch
    }
    if (text !== '') runs.push([text.replace(/\s+$/, (m) => (styles[style].bg != null || styles[style].r ? m : '')), style])
    lines.push(runs.filter(([t]) => t !== ''))
  }
  return { lines, base: buf.baseY, cursor: { x: buf.cursorX, y: buf.baseY + buf.cursorY } }
}

const write = (data) => new Promise((resolve) => term.write(data, resolve))
const frames = []
let last = ''
let syncing = false
for (const ev of rec.events) {
  if (ev.mark !== undefined) {
    frames.push({ t: ev.t, mark: ev.mark })
    continue
  }
  // Ink wraps each redraw in synchronized-output markers; a snapshot inside one catches a half-drawn screen.
  const pieces = ev.o.split(/(?<=\x1b\[\?2026l)/)
  for (const piece of pieces) {
    await write(piece)
    const opens = piece.lastIndexOf('\x1b[?2026h')
    const closes = piece.lastIndexOf('\x1b[?2026l')
    if (opens > closes) syncing = true
    else if (closes !== -1) syncing = false
    if (syncing) continue
    snapshot(ev.t)
  }
}

function snapshot(t) {
  const s = screen()
  const key = JSON.stringify(s.lines)
  if (key === last) return
  last = key
  frames.push({ t, ...s })
}

const pool = []
const poolIndex = new Map()
const intern = (runs) => {
  const key = JSON.stringify(runs)
  if (!poolIndex.has(key)) {
    poolIndex.set(key, pool.length)
    pool.push(runs)
  }
  return poolIndex.get(key)
}

if (mode === 'text') {
  for (const f of frames) {
    if (f.mark) { console.log(`\n>>> key ${f.mark} @ ${f.t.toFixed(2)}`); continue }
    console.log(`--- ${f.t.toFixed(2)}`)
    console.log(f.lines.slice(f.base).map((runs) => runs.map(([t]) => t).join('')).join('\n').replace(/\n+$/, ''))
  }
} else {
  const packed = frames.map((f) => (f.mark ? f : { t: f.t, base: f.base, cursor: f.cursor, lines: f.lines.map(intern) }))
  writeFileSync(output, JSON.stringify({ cols: rec.cols, rows: rec.rows, styles, pool, frames: packed }))
  console.log(`${frames.filter((f) => !f.mark).length} frames, ${styles.length} styles`)
}
