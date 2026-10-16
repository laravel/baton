import { Circle, Gradient, Node, Rect, Txt, makeScene2D } from '@motion-canvas/2d'
import {
  all,
  createRef,
  createSignal,
  easeInCubic,
  easeInOutCubic,
  easeOutBack,
  easeOutCubic,
  easeOutExpo,
  spawn,
  tween,
  Vector2,
  waitFor,
} from '@motion-canvas/core'
import create from '../clips/create.json'
import outputs from '../clips/outputs.json'
import recover from '../clips/recover.json'
import regions from '../clips/regions.json'
import typoRaw from '../clips/typo.json'
import { Headline } from '../components/Headline'
import { jsonClip } from '../components/jsonClip'
import { play, type } from '../components/play'
import { Clip, Terminal } from '../components/Terminal'
import { Window } from '../components/Window'
import { theme } from '../theme'
import { at, beats, S } from '../timing'

// The kitchen sink example's bin is `kitchen-sink`; in the video it plays the part of any CLI.
const typo: Clip = {
  ...(typoRaw as Clip),
  pool: (typoRaw as Clip).pool.map((runs) => runs.map(([text, style]) => [text.replace('kitchen-sink', 'my-cli'), style])),
}

function Chip({ text, color = theme.accent, ...props }: { text: string; color?: string } & Record<string, unknown>) {
  return (
    <Rect layout padding={[10, 22]} radius={40} fill={color + '1f'} stroke={color + '66'} lineWidth={1.5} {...props}>
      <Txt text={text} fontFamily={theme.mono} fontSize={24} fill={color} />
    </Rect>
  )
}

function Sub({ text, ...props }: { text: string } & Record<string, unknown>) {
  return <Txt text={text} fontFamily={theme.sans} fontSize={34} lineHeight={46} fill={theme.muted} offsetX={-1} offsetY={-1} opacity={0} {...props} />
}

export default makeScene2D(function* (view) {
  view.fill(theme.bg)

  const glow = createRef<Circle>()
  const glowColor = createSignal(theme.accent)
  view.add(
    <Circle
      ref={glow}
      size={1700}
      y={-120}
      opacity={0.5}
      fill={() =>
        new Gradient({
          type: 'radial',
          fromRadius: 0,
          toRadius: 850,
          stops: [
            { offset: 0, color: glowColor() + '30' },
            { offset: 0.55, color: glowColor() + '0c' },
            { offset: 1, color: glowColor() + '00' },
          ],
        })
      }
    />,
  )

  const stage = createRef<Node>()
  view.add(<Node ref={stage} />)

  /** A kick of light on a section change, standing in for the downbeat the song will supply. */
  const pulse = (color: string = theme.accent) =>
    spawn(function* () {
      glowColor(color)
      yield* glow().opacity(1, 0.08)
      yield* glow().opacity(0.5, beats(3), easeOutCubic)
    })

  /* ---------- Intro: the wordmark types itself ---------- */

  const word = createRef<Txt>()
  const caret = createRef<Rect>()
  const mark = createRef<Node>()
  const wordText = createSignal('')
  stage().add(
    <Node ref={mark} y={-20}>
      <Txt ref={word} text={wordText} fontFamily={theme.sans} fontWeight={700} fontSize={300} letterSpacing={-10} fill={theme.fg} offsetX={-1} x={-240} />
      <Rect ref={caret} width={34} height={230} fill={theme.accent} x={() => -240 + word().width() + 40} y={16} />
    </Node>,
  )
  mark().x(() => 240 - (word().width() + 74) / 2)

  const tagline = new Headline({
    lines: [{ text: 'Command line apps for people,' }, { text: 'scripts and agents. One code path.', fill: theme.accent }],
    fontSize: 64,
    align: 'center',
    y: 250,
  })
  stage().add(tagline)

  spawn(function* () {
    while (true) {
      caret().opacity(1)
      yield* waitFor(beats(0.5))
      caret().opacity(0)
      yield* waitFor(beats(0.5))
    }
  })

  yield* at(S.intro + 1)
  pulse()
  for (const [i, letter] of ['n', 'ni', 'nib'].entries()) {
    yield* at(S.intro + 1 + i * 0.5)
    wordText(letter)
  }

  yield* at(S.tagline)
  pulse()
  yield* all(mark().y(-150, beats(1), easeInOutCubic), mark().scale(0.8, beats(1), easeInOutCubic), tagline.reveal(beats(1.2), beats(0.25)))

  yield* at(S.person - 1)
  yield* all(tagline.hide(beats(0.6)), mark().opacity(0, beats(0.6)), mark().y(-260, beats(0.8), easeInCubic))
  mark().remove()

  /* ---------- A person runs it ---------- */

  const personTerm = createRef<Terminal>()
  const person = createRef<Rect>()
  const personChip = createRef<Rect>()
  stage().add(
    <Node>
      <Window ref={person} recording={create as Clip} term={personTerm} title={'~/acme'} rows={21} y={50} opacity={0} scale={0.92} />
      <Chip ref={personChip} text={'a person'} y={-420} opacity={0} />
    </Node>,
  )
  personTerm().frame(-1)
  personTerm().prompt('')

  yield* at(S.person)
  pulse()
  yield* all(person().opacity(1, beats(0.8)), person().scale(1, beats(1), easeOutExpo), personChip().opacity(1, beats(1)))
  yield* type(personTerm(), 'my-cli create', beats(1))
  personTerm().cursor(false)
  yield* play(personTerm(), 0, 2.9, beats(2))
  yield* play(personTerm(), 2.9, 4.4, beats(2))
  yield* play(personTerm(), 4.4, 10.0, beats(4))
  yield* play(personTerm(), 10.0, 20.1, beats(3))
  yield* play(personTerm(), 20.1, 22.95, beats(2), easeInOutCubic)
  yield* play(personTerm(), 22.95, 24.9, beats(2))

  /* ---------- The same command, run by a script and an agent ---------- */

  const scriptTerm = createRef<Terminal>()
  const agentTerm = createRef<Terminal>()
  const script = createRef<Rect>()
  const agent = createRef<Rect>()
  const scriptChip = createRef<Rect>()
  const agentChip = createRef<Rect>()
  const same = new Headline({
    lines: [{ text: 'Same command. Same code.' }],
    fontSize: 60,
    align: 'center',
    y: 400,
  })
  stage().add(
    <Node>
      <Window ref={script} recording={jsonClip(outputs.script, 46, 9)} term={scriptTerm} title={'CI'} fontSize={18} x={0} y={30} opacity={0} scale={0.9} />
      <Window ref={agent} recording={jsonClip(outputs.agent, 46, 9)} term={agentTerm} title={'Claude Code'} fontSize={18} x={600} y={30} opacity={0} scale={0.9} />
      <Chip ref={scriptChip} text={'a script'} color={theme.yellow} x={0} y={-230} opacity={0} />
      <Chip ref={agentChip} text={'an agent'} color={'#d2a8ff'} x={600} y={-230} opacity={0} />
    </Node>,
  )
  stage().add(same)
  scriptTerm().frame(0)
  scriptTerm().prompt('')
  agentTerm().frame(0)
  agentTerm().prompt('')

  yield* at(S.threeUp)
  pulse(theme.yellow)
  yield* all(
    person().scale(0.5, beats(1.5), easeInOutCubic),
    person().position(new Vector2(-600, 30), beats(1.5), easeInOutCubic),
    personChip().position(new Vector2(-600, -230), beats(1.5), easeInOutCubic),
    delayed(beats(0.5), all(script().opacity(1, beats(0.8)), script().scale(1, beats(1), easeOutExpo), scriptChip().opacity(1, beats(1)))),
    delayed(beats(1), all(agent().opacity(1, beats(0.8)), agent().scale(1, beats(1), easeOutExpo), agentChip().opacity(1, beats(1)))),
  )
  yield* at(S.threeUp + 2)
  yield* type(scriptTerm(), 'my-cli create --name=acme --json', beats(1.5))
  scriptTerm().cursor(false)
  yield* play(scriptTerm(), 0, 1, beats(0.1))
  yield* at(S.threeUp + 5)
  pulse('#d2a8ff')
  yield* type(agentTerm(), 'CLAUDECODE=1 my-cli create --name=acme', beats(1.5))
  agentTerm().cursor(false)
  yield* play(agentTerm(), 0, 1, beats(0.1))
  yield* at(S.threeUp + 8)
  yield* same.reveal(beats(1))

  yield* at(S.recover - 1)
  yield* all(
    same.hide(beats(0.6)),
    ...[person, script, agent].map((w, i) => delayed(i * beats(0.15), all(w().opacity(0, beats(0.6)), w().y(w().y() + 80, beats(0.6), easeInCubic)))),
    ...[personChip, scriptChip, agentChip].map((c) => c().opacity(0, beats(0.5))),
  )

  /* ---------- Feature sections: headline left, terminal right ---------- */

  function* feature(opts: {
    at: number
    lines: { text: string; fill?: string }[]
    sub: string
    recording: Clip
    rows: number
    fontSize?: number
    title: string
    color?: string
    run: (term: Terminal) => Generator<any, void, any>
    exit?: boolean
  }) {
    const term = createRef<Terminal>()
    const win = createRef<Rect>()
    const sub = createRef<Txt>()
    const head = new Headline({ lines: opts.lines, fontSize: 84, x: -860, y: -60 })
    stage().add(
      <Node>
        <Window ref={win} recording={opts.recording} term={term} title={opts.title} rows={opts.rows} fontSize={opts.fontSize ?? 20} x={1500} y={20} />
        <Sub ref={sub} text={opts.sub} x={-860} y={-60 + opts.lines.length * 47 + 30} />
      </Node>,
    )
    stage().add(head)
    term().frame(-1)
    const finalX = 960 - win().width() / 2 - 70
    yield* at(opts.at)
    pulse(opts.color)
    yield* all(head.reveal(beats(1), beats(0.25)), win().x(finalX, beats(1.2), easeOutExpo), delayed(beats(0.5), sub().opacity(1, beats(1))))
    yield* opts.run(term())
    return { head, win: win(), sub: sub() }
  }

  function* leave(parts: { head: Headline; win: Rect; sub: Txt }) {
    yield* all(parts.head.hide(beats(0.6)), parts.sub.opacity(0, beats(0.4)), parts.win.x(parts.win.x() + 1400, beats(0.9), easeInCubic))
    parts.win.parent()?.remove()
    parts.head.remove()
  }

  const recoverParts = yield* feature({
    at: S.recover,
    lines: [{ text: 'Forms that' }, { text: 'recover.', fill: theme.accent }],
    sub: 'A rejected answer is asked\nagain, already filled in.',
    recording: recover as Clip,
    rows: 20,
    fontSize: 18,
    title: 'my-cli create',
    *run(term) {
      yield* play(term, 0, 3.0, beats(1.5))
      yield* play(term, 3.0, 4.7, beats(2))
      yield* play(term, 4.7, 6.5, beats(2))
      yield* play(term, 6.5, 8.1, beats(2))
      yield* play(term, 8.1, 12, beats(3))
    },
  })
  yield* at(S.headless - 1)
  yield* leave(recoverParts)

  const badge = createRef<Rect>()
  const headlessParts = yield* feature({
    at: S.headless,
    lines: [{ text: 'Headless, it' }, { text: 'says what broke.', fill: theme.red }],
    sub: 'JSON on stderr, and an\nexit code to branch on.',
    recording: jsonClip(outputs.reject, 56, 6),
    rows: 6,
    fontSize: 20,
    title: 'CI',
    color: theme.red,
    *run(term) {
      term.prompt('')
      yield* type(term, 'my-cli create --name=taken --json', beats(1.5))
      term.cursor(false)
      yield* play(term, 0, 1, beats(0.1))
      const win = term.parent()!.parent() as Rect
      stage().add(
        <Rect ref={badge} layout position={[win.x() + win.width() / 2 - 80, win.y() + win.height() / 2 + 60]} radius={12} fill={theme.red + '26'} stroke={theme.red} lineWidth={2} padding={[10, 20]} scale={0}>
          <Txt text={'exit 5'} fontFamily={theme.mono} fontWeight={700} fontSize={28} fill={theme.red} />
        </Rect>,
      )
      yield* badge().scale(1, beats(0.8), easeOutBack)
    },
  })
  yield* at(S.typo - 1)
  spawn(badge().scale(0, beats(0.4), easeInCubic))
  yield* leave(headlessParts)

  const typoParts = yield* feature({
    at: S.typo,
    lines: [{ text: 'Did you' }, { text: 'mean…?', fill: theme.accent }],
    sub: 'A typo gets a suggestion,\nnot a stack trace.',
    recording: typo,
    rows: 20,
    fontSize: 18,
    title: 'my-cli',
    *run(term) {
      term.prompt('')
      yield* type(term, 'my-cli regoins', beats(1))
      term.cursor(false)
      yield* play(term, 0, 2.4, beats(1.5))
      yield* play(term, 2.4, 3.6, beats(2))
    },
  })
  yield* at(S.lists - 1)
  yield* leave(typoParts)

  const listParts = yield* feature({
    at: S.lists,
    lines: [{ text: 'Lists that' }, { text: 'never lie.', fill: theme.accent }],
    sub: 'Pages load as you scroll.\nSearch runs on the server.',
    recording: regions as Clip,
    rows: 20,
    fontSize: 18,
    title: 'my-cli regions',
    *run(term) {
      yield* play(term, 0, 3.0, beats(1))
      yield* play(term, 3.0, 5.3, beats(3), easeInOutCubic)
      yield* play(term, 5.3, 7.8, beats(3))
    },
  })
  yield* at(S.outro - 1)
  yield* leave(listParts)

  /* ---------- Outro ---------- */

  const install = createRef<Rect>()
  const installText = createSignal('')
  const final = createRef<Node>()
  const finalWord = createRef<Txt>()
  stage().add(
    <Node>
      <Rect ref={install} layout padding={[26, 40]} radius={18} fill={theme.termBg} stroke={theme.border} lineWidth={2} gap={24} y={-40} opacity={0} scale={0.9} alignItems={'center'}>
        <Txt text={'$'} fontFamily={theme.mono} fontSize={46} fill={theme.green} />
        <Txt text={installText} fontFamily={theme.mono} fontSize={46} fill={theme.fg} />
        <Rect width={26} height={52} fill={theme.fg} />
      </Rect>
      <Node ref={final} opacity={0} y={40}>
        <Txt ref={finalWord} text={'nib'} fontFamily={theme.sans} fontWeight={700} fontSize={200} letterSpacing={-6} fill={theme.fg} y={-60} />
        <Rect width={24} height={150} fill={theme.accent} x={() => finalWord().width() / 2 + 30} y={-50} />
        <Txt text={'github.com/laravel/nib'} fontFamily={theme.mono} fontSize={34} fill={theme.muted} y={110} />
      </Node>
    </Node>,
  )

  yield* at(S.outro)
  pulse()
  yield* all(install().opacity(1, beats(0.6)), install().scale(1, beats(1), easeOutExpo))
  const cmd = 'npm create @laravel/nib my-cli'
  yield* tween(beats(2.5), (v) => installText(cmd.slice(0, Math.round(cmd.length * v))))
  yield* at(S.outro + 6)
  pulse()
  yield* all(install().y(-260, beats(1), easeInOutCubic), install().scale(0.7, beats(1), easeInOutCubic), final().opacity(1, beats(1)), final().y(60, beats(1.2), easeOutExpo))

  yield* at(S.end)
})

function* delayed(seconds: number, task: Generator<any, void, any>) {
  yield* waitFor(seconds)
  yield* task
}

