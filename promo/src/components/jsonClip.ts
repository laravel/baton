import { Clip, Run, Style } from './Terminal'

const STYLES: Style[] = [
  { fg: null, bg: null, b: 0, d: 0, i: 0, u: 0, r: 0 },
  { fg: 8, bg: null, b: 0, d: 0, i: 0, u: 0, r: 0 },
  { fg: 6, bg: null, b: 0, d: 0, i: 0, u: 0, r: 0 },
  { fg: 2, bg: null, b: 0, d: 0, i: 0, u: 0, r: 0 },
  { fg: 3, bg: null, b: 0, d: 0, i: 0, u: 0, r: 0 },
  { fg: 1, bg: null, b: 0, d: 0, i: 0, u: 0, r: 0 },
]
const PUNCT = 1
const KEY = 2
const STRING = 3
const LITERAL = 4

/** Colors each character of a JSON line by its role, so the one-line output reads at a glance. */
function classify(json: string): number[] {
  const out: number[] = []
  let i = 0
  while (i < json.length) {
    const ch = json[i]
    if (ch === '"') {
      let j = i + 1
      while (j < json.length && json[j] !== '"') j += json[j] === '\\' ? 2 : 1
      const after = json.slice(j + 1).trimStart()[0]
      const style = after === ':' ? KEY : STRING
      for (let k = i; k <= j; k++) out.push(style)
      i = j + 1
    } else if (/[{}[\]:,]/.test(ch)) {
      out.push(PUNCT)
      i++
    } else {
      out.push(LITERAL)
      i++
    }
  }
  return out
}

/**
 * A still "recording" of one line of stdout, wrapped at `cols` the way a terminal wraps it. The
 * first screen is empty, so playing from 0 to 1 prints it.
 */
export function jsonClip(json: string, cols: number, rows: number, extra: { text: string; style: 'muted' | 'error' }[] = []): Clip {
  const styles = classify(json)
  const lines: Run[][] = []
  for (let start = 0; start < json.length; start += cols) {
    const runs: Run[] = []
    for (let x = start; x < Math.min(json.length, start + cols); x++) {
      const last = runs[runs.length - 1]
      if (last && last[1] === styles[x]) last[0] += json[x]
      else runs.push([json[x], styles[x]])
    }
    lines.push(runs)
  }
  for (const line of extra) lines.push([[line.text, line.style === 'error' ? 5 : PUNCT]])
  const pool = [[], ...lines]
  return {
    cols,
    rows,
    styles: STYLES,
    pool,
    frames: [
      { t: 0, base: 0, cursor: { x: 0, y: 0 }, lines: [] },
      { t: 1, base: 0, cursor: { x: 0, y: 0 }, lines: lines.map((_, i) => i + 1) },
    ],
  }
}
