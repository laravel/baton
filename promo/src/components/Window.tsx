import { Circle, Rect, RectProps, Txt } from '@motion-canvas/2d'
import { Reference, SignalValue } from '@motion-canvas/core'
import { theme } from '../theme'
import { Clip, Terminal } from './Terminal'

export interface WindowProps extends RectProps {
  recording: Clip
  term: Reference<Terminal>
  title?: SignalValue<string>
  rows?: number
  fontSize?: number
}

export function Window({ recording, term, title = '', rows, fontSize = 20, ...props }: WindowProps) {
  return (
    <Rect
      fill={theme.termBg}
      radius={16}
      stroke={theme.border}
      lineWidth={2}
      shadowColor={'#000000c0'}
      shadowBlur={90}
      shadowOffsetY={30}
      layout
      direction={'column'}
      clip
      {...props}
    >
      <Rect height={46} fill={theme.chrome} layout alignItems={'center'} padding={[0, 20]} gap={10}>
        <Circle size={13} fill={'#ff5f57'} />
        <Circle size={13} fill={'#febc2e'} />
        <Circle size={13} fill={'#28c840'} />
        <Txt text={title} fontFamily={theme.sans} fontSize={17} fill={theme.muted} marginLeft={14} />
      </Rect>
      <Rect padding={[22, 28, 26, 28]}>
        <Terminal ref={term} recording={recording} rows={rows} fontSize={fontSize} />
      </Rect>
    </Rect>
  )
}
