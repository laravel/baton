/**
 * Terminal output as what a person sees: each line a run of characters per style, whatever escape
 * codes produced it. Two renderers that draw the same screen come out equal even when one closes
 * a color with `39` and the other with a full reset, and unstyled trailing spaces are dropped
 * since nothing shows them.
 */

type Style = {
  fg?: string
  bg?: string
  bold?: boolean
  dim?: boolean
  italic?: boolean
  underline?: boolean
  inverse?: boolean
  strike?: boolean
  link?: string
}

const key = (style: Style): string =>
  [
    style.fg && `fg:${style.fg}`,
    style.bg && `bg:${style.bg}`,
    style.bold && 'bold',
    style.dim && 'dim',
    style.italic && 'italic',
    style.underline && 'underline',
    style.inverse && 'inverse',
    style.strike && 'strike',
    style.link && `link:${style.link}`,
  ]
    .filter(Boolean)
    .join(',')

/** Whether a space in this style shows anything. */
const visible = (style: Style): boolean =>
  style.bg !== undefined ||
  style.inverse === true ||
  style.underline === true ||
  style.strike === true

function applySgr(style: Style, params: number[]): Style {
  const next = { ...style }

  for (let index = 0; index < params.length; index++) {
    const code = params[index] ?? 0

    if (code === 0) {
      for (const name of Object.keys(next) as (keyof Style)[]) {
        if (name !== 'link') {
          delete next[name]
        }
      }
    } else if (code === 1) {
      next.bold = true
    } else if (code === 2) {
      next.dim = true
    } else if (code === 3) {
      next.italic = true
    } else if (code === 4) {
      next.underline = true
    } else if (code === 7) {
      next.inverse = true
    } else if (code === 9) {
      next.strike = true
    } else if (code === 22) {
      delete next.bold
      delete next.dim
    } else if (code === 23) {
      delete next.italic
    } else if (code === 24) {
      delete next.underline
    } else if (code === 27) {
      delete next.inverse
    } else if (code === 29) {
      delete next.strike
    } else if ((code >= 30 && code <= 37) || (code >= 90 && code <= 97)) {
      next.fg = String(code)
    } else if (code === 39) {
      delete next.fg
    } else if ((code >= 40 && code <= 47) || (code >= 100 && code <= 107)) {
      next.bg = String(code)
    } else if (code === 49) {
      delete next.bg
    } else if (code === 38 || code === 48) {
      const mode = params[index + 1]
      const target = code === 38 ? 'fg' : 'bg'

      if (mode === 5) {
        next[target] = `5;${params[index + 2]}`
        index += 2
      } else if (mode === 2) {
        next[target] = `2;${params.slice(index + 2, index + 5).join(';')}`
        index += 4
      }
    }
  }

  return next
}

const TOKEN =
  // oxlint-disable-next-line no-control-regex
  /\u001B\[([0-9;]*)m|\u001B\]8;[^;]*;([^\u001B\u0007]*)(?:\u001B\\|\u0007)|\u001B\[[0-9;?]*[A-Za-z]|\u001B\][^\u0007\u001B]*(?:\u0007|\u001B\\)|([^\u001B]+)/g

export function cells(output: string): string[] {
  let style: Style = {}
  const lines: { text: string; style: Style }[][] = [[]]

  for (const match of output.matchAll(TOKEN)) {
    const [, sgr, url, text] = match

    if (sgr !== undefined) {
      style = applySgr(style, sgr === '' ? [0] : sgr.split(';').map(Number))
    } else if (url !== undefined) {
      const { link: _closed, ...rest } = style

      style = url === '' ? rest : { ...rest, link: url }
    } else if (text !== undefined) {
      for (const character of text) {
        if (character === '\n') {
          lines.push([])
        } else {
          lines.at(-1)?.push({ text: character, style })
        }
      }
    }
  }

  return lines.map((line) => {
    let end = line.length

    while (end > 0) {
      const last = line[end - 1]

      if (last === undefined || last.text !== ' ' || visible(last.style)) {
        break
      }

      end -= 1
    }

    let out = ''
    let current = ''

    for (const { text, style: cellStyle } of line.slice(0, end)) {
      // A space only shows its background, so its foreground is noise between renderers.
      const shown = text === ' ' && !visible(cellStyle) ? '' : key(cellStyle)

      if (shown !== current && !(text === ' ' && !visible(cellStyle))) {
        out += `⟦${shown}⟧`
        current = shown
      }

      out += text
    }

    return out
  })
}
