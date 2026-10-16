import { Node, NodeProps, Rect, Txt } from '@motion-canvas/2d'
import { all, createRef, easeInCubic, easeOutCubic, easeOutExpo, sequence, ThreadGenerator } from '@motion-canvas/core'
import { theme } from '../theme'

export interface HeadlineProps extends NodeProps {
  lines: { text: string; fill?: string }[]
  fontSize?: number
  align?: 'left' | 'center'
}

/** Lines that rise out of a mask one after another, and drop back into it. */
export class Headline extends Node {
  private readonly texts: Txt[] = []

  public constructor({ lines, fontSize = 72, align = 'left', ...props }: HeadlineProps) {
    super(props)
    const lineHeight = fontSize * 1.12
    lines.forEach((line, i) => {
      const txt = createRef<Txt>()
      const mask = (
        <Rect
          clip
          offsetX={align === 'left' ? -1 : 0}
          y={(i - (lines.length - 1) / 2) * lineHeight}
          width={() => (txt() ? txt().width() + 20 : 0)}
          height={lineHeight * 1.1}
        >
          <Txt
            ref={txt}
            text={line.text}
            fill={line.fill ?? theme.fg}
            fontFamily={theme.sans}
            fontWeight={700}
            fontSize={fontSize}
            letterSpacing={-fontSize * 0.02}
            y={lineHeight * 1.1}
          />
        </Rect>
      )
      this.add(mask)
      this.texts.push(txt())
    })
  }

  public *reveal(duration = 0.6, stagger = 0.08): ThreadGenerator {
    yield* sequence(stagger, ...this.texts.map((t) => t.y(0, duration, easeOutExpo)))
  }

  public *hide(duration = 0.35, stagger = 0.04): ThreadGenerator {
    yield* sequence(stagger, ...this.texts.map((t) => t.y(-t.height() * 1.2, duration, easeInCubic)))
  }

  public *fadeOut(duration = 0.3): ThreadGenerator {
    yield* all(...this.texts.map((t) => t.opacity(0, duration, easeOutCubic)))
  }
}
