import { Shape, ShapeProps, initial, signal } from '@motion-canvas/2d'
import { SignalValue, SimpleSignal } from '@motion-canvas/core'
import { ansi, theme } from '../theme'

export type Style = { fg: number | string | null; bg: number | string | null; b: number; d: number; i: number; u: number; r: number }
export type Run = [string, number]
export type Frame = { t: number; base: number; cursor: { x: number; y: number }; lines: number[] }
export type Clip = {
  cols: number
  rows: number
  styles: Style[]
  pool: Run[][]
  frames: (Frame | { t: number; mark: string })[]
}

export interface TerminalProps extends ShapeProps {
  recording: Clip
  rows?: number
  fontSize?: number
  frame?: SignalValue<number>
  scroll?: SignalValue<number>
}

export const LINE_HEIGHT = 1.45
export const CELL_WIDTH = 0.6

const EMPTY: Frame = { t: 0, base: 0, cursor: { x: 0, y: 0 }, lines: [] }

const colorOf = (c: number | string | null, fallback: string): string =>
  c === null ? fallback : typeof c === 'string' ? c : (ansi[c] ?? fallback)

// Terminals draw box and block characters themselves so lines meet across cells; font glyphs leave gaps.
type Arm = 0 | 1 | 2
const BOX: Record<string, [Arm, Arm, Arm, Arm, boolean?]> = {
  '─': [0, 1, 0, 1], '│': [1, 0, 1, 0], '┃': [2, 0, 2, 0], '━': [0, 2, 0, 2],
  '┌': [0, 1, 1, 0], '┐': [0, 0, 1, 1], '└': [1, 1, 0, 0], '┘': [1, 0, 0, 1],
  '╭': [0, 1, 1, 0, true], '╮': [0, 0, 1, 1, true], '╰': [1, 1, 0, 0, true], '╯': [1, 0, 0, 1, true],
  '├': [1, 1, 1, 0], '┤': [1, 0, 1, 1], '┬': [0, 1, 1, 1], '┴': [1, 1, 0, 1], '┼': [1, 1, 1, 1],
}
const BLOCKS: Record<string, [number, number, number, number]> = {
  '█': [0, 0, 1, 1], '▐': [0.5, 0, 1, 1], '▌': [0, 0, 0.5, 1],
  '▁': [0, 7 / 8, 1, 1], '▂': [0, 6 / 8, 1, 1], '▃': [0, 5 / 8, 1, 1], '▄': [0, 4 / 8, 1, 1],
  '▅': [0, 3 / 8, 1, 1], '▆': [0, 2 / 8, 1, 1], '▇': [0, 1 / 8, 1, 1], '▀': [0, 0, 1, 0.5],
}

export class Terminal extends Shape {
  @initial(0)
  @signal()
  public declare readonly frame: SimpleSignal<number, this>

  @initial(0)
  @signal()
  public declare readonly scroll: SimpleSignal<number, this>

  /** A shell prompt drawn above the recording, typed out by tweening it. Null hides the line. */
  @initial(null)
  @signal()
  public declare readonly prompt: SimpleSignal<string | null, this>

  @initial(false)
  @signal()
  public declare readonly cursor: SimpleSignal<boolean, this>

  public readonly recording: Clip
  public readonly visibleRows: number
  public readonly fontPx: number
  private readonly screens: Frame[]

  public constructor(props: TerminalProps) {
    const fontSize = props.fontSize ?? 20
    const rows = props.rows ?? props.recording.rows
    super({
      width: props.recording.cols * fontSize * CELL_WIDTH,
      height: rows * fontSize * LINE_HEIGHT,
      ...props,
    })
    this.recording = props.recording
    this.visibleRows = rows
    this.fontPx = fontSize
    this.screens = props.recording.frames.filter((f): f is Frame => !('mark' in f))
  }

  public get screenCount(): number {
    return this.screens.length
  }

  public screen(index: number): Frame {
    if (index < 0) return EMPTY
    return this.screens[Math.max(0, Math.min(this.screens.length - 1, Math.floor(index)))]
  }

  /** The index of the last screen drawn at or before `t` seconds into the recording. */
  public indexAt(t: number): number {
    let i = 0
    while (i + 1 < this.screens.length && this.screens[i + 1].t <= t) i++
    return i
  }

  /** The first line of the screen's content, so short output sits at the top instead of the recording's viewport. */
  public contentBottom(index: number): number {
    const s = this.screen(index)
    let last = s.lines.length - 1
    while (last > 0 && this.recording.pool[s.lines[last]].length === 0) last--
    return last + 1 + (this.prompt() === null ? 0 : 1)
  }

  protected override draw(context: CanvasRenderingContext2D) {
    const size = this.fontPx
    const cw = size * CELL_WIDTH
    const lh = size * LINE_HEIGHT
    const w = this.recording.cols * cw
    const h = this.visibleRows * lh
    const left = -w / 2
    const top = -h / 2
    const screen = this.screen(this.frame())
    const scroll = this.scroll()
    const first = Math.floor(scroll)
    const offset = (scroll - first) * lh

    context.save()
    context.beginPath()
    context.rect(left, top, w, h)
    context.clip()
    context.textBaseline = 'middle'

    const prompt = this.prompt()
    const shift = prompt === null ? 0 : 1
    for (let row = 0; row <= this.visibleRows; row++) {
      const y = top + row * lh - offset
      if (prompt !== null && first + row === 0) {
        this.drawPrompt(context, prompt, left, y, cw, lh)
        continue
      }
      const lineIndex = first + row - shift
      if (lineIndex < 0 || lineIndex >= screen.lines.length) continue
      const runs = this.recording.pool[screen.lines[lineIndex]]
      let col = 0
      for (const [text, styleIndex] of runs) {
        const st = this.recording.styles[styleIndex]
        let fg = colorOf(st.fg, theme.fg)
        let bg = st.bg === null ? null : colorOf(st.bg, theme.termBg)
        if (st.r) {
          const swap = bg ?? theme.fg
          bg = fg
          fg = st.fg === null && st.bg === null ? theme.termBg : swap
        }
        const chars = [...text]
        if (bg !== null) {
          context.fillStyle = bg
          context.globalAlpha = st.d && st.r ? 0.5 : 1
          context.fillRect(left + col * cw, y, chars.length * cw + 0.5, lh + 0.5)
        }
        context.globalAlpha = st.d ? 0.5 : 1
        context.fillStyle = fg
        context.strokeStyle = fg
        context.font = `${st.b ? 700 : 400} ${size}px 'JetBrains Mono'`
        for (const ch of chars) {
          const x = left + col * cw
          if (ch !== ' ') this.glyph(context, ch, x, y, cw, lh)
          col++
        }
        if (st.u) {
          context.fillRect(left + (col - chars.length) * cw, y + lh * 0.82, chars.length * cw, Math.max(1, size / 14))
        }
      }
    }
    context.restore()
    context.globalAlpha = 1
  }

  private drawPrompt(context: CanvasRenderingContext2D, text: string, left: number, y: number, cw: number, lh: number) {
    const size = this.fontPx
    context.globalAlpha = 1
    context.font = `700 ${size}px 'JetBrains Mono'`
    context.fillStyle = theme.green
    context.fillText('❯', left, y + lh / 2)
    context.font = `400 ${size}px 'JetBrains Mono'`
    const chars = [...text]
    let col = 2
    for (const word of text.split(/(\s+)/)) {
      context.fillStyle = word.startsWith('--') ? theme.accent : /^[A-Z_]+=/.test(word) ? theme.yellow : theme.fg
      for (const ch of word) {
        context.fillText(ch, left + col * cw, y + lh / 2)
        col++
      }
    }
    if (this.cursor()) {
      context.fillStyle = theme.fg
      context.fillRect(left + (chars.length + 2) * cw, y + lh * 0.12, cw, lh * 0.76)
    }
  }

  private glyph(context: CanvasRenderingContext2D, ch: string, x: number, y: number, cw: number, lh: number) {
    const box = BOX[ch]
    if (box) {
      const [up, right, down, leftArm, round] = box
      const cx = Math.round(x + cw / 2) + 0.5
      const cy = Math.round(y + lh / 2) + 0.5
      const thin = Math.max(1, this.fontPx / 16)
      if (round) {
        const r = Math.min(cw, lh) / 2
        context.lineWidth = thin
        context.beginPath()
        const hx = right ? x + cw : x
        const vy = down ? y + lh : y
        context.moveTo(hx, cy)
        context.arcTo(cx, cy, cx, vy, r)
        context.lineTo(cx, vy)
        context.stroke()
        return
      }
      const arm = (weight: Arm, x2: number, y2: number) => {
        if (!weight) return
        context.lineWidth = weight === 2 ? thin * 2.5 : thin
        context.beginPath()
        context.moveTo(cx, cy)
        context.lineTo(x2, y2)
        context.stroke()
      }
      context.lineCap = 'square'
      arm(up, cx, y)
      arm(down, cx, y + lh)
      arm(right, x + cw, cy)
      arm(leftArm, x, cy)
      context.lineCap = 'butt'
      return
    }
    const block = BLOCKS[ch]
    if (block) {
      const [x0, y0, x1, y1] = block
      context.fillRect(x + x0 * cw, y + y0 * lh, (x1 - x0) * cw + 0.5, (y1 - y0) * lh + 0.5)
      return
    }
    context.fillText(ch, x, y + lh / 2)
  }
}
