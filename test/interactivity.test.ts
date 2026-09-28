import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { isInteractive, switchesFrom, wantsJson, fromEnvironment } from '../src/interactivity.js'

/** What would otherwise decide for the test: the agent running it, or the CI it runs in. */
const ENVIRONMENT = [
  'AI_AGENT',
  'CLAUDECODE',
  'CLAUDE_CODE',
  'CURSOR_AGENT',
  'GEMINI_CLI',
  'CODEX_SANDBOX',
  'CODEX_CI',
  'CODEX_THREAD_ID',
  'AUGMENT_AGENT',
  'OPENCODE_CLIENT',
  'OPENCODE',
  'AMP_CURRENT_THREAD_ID',
  'REPL_ID',
  'COPILOT_MODEL',
  'COPILOT_ALLOW_ALL',
  'COPILOT_GITHUB_TOKEN',
  'COPILOT_CLI',
  'ANTIGRAVITY_AGENT',
  'PI_CODING_AGENT',
  'MATTERHORN_SESSION_ID',
  'KIRO_AGENT_PATH',
  'CI',
  'GITHUB_ACTIONS',
  'GITLAB_CI',
  'JENKINS_URL',
  'CIRCLECI',
  'TRAVIS',
]

const stdin = Object.getOwnPropertyDescriptor(process.stdin, 'isTTY')
const stdout = Object.getOwnPropertyDescriptor(process.stdout, 'isTTY')

function terminal(streams: { stdin: boolean; stdout: boolean }): void {
  Object.defineProperty(process.stdin, 'isTTY', { value: streams.stdin, configurable: true })
  Object.defineProperty(process.stdout, 'isTTY', { value: streams.stdout, configurable: true })
}

function restore(stream: NodeJS.ReadStream | NodeJS.WriteStream, saved?: PropertyDescriptor) {
  if (saved === undefined) {
    Reflect.deleteProperty(stream, 'isTTY')
  } else {
    Object.defineProperty(stream, 'isTTY', saved)
  }
}

beforeEach(() => {
  for (const name of ENVIRONMENT) {
    vi.stubEnv(name, undefined)
  }
})

afterEach(() => {
  vi.unstubAllEnvs()
  restore(process.stdin, stdin)
  restore(process.stdout, stdout)
})

describe('switches read from raw argv', () => {
  it('finds them, with or without a value', () => {
    expect(switchesFrom(['--json'])).toEqual({ json: true, noInteraction: false })
    expect(switchesFrom(['--json=false'])).toEqual({ json: true, noInteraction: false })
    expect(switchesFrom(['-n'])).toEqual({ json: false, noInteraction: true })
    expect(switchesFrom(['--no-interaction=1'])).toEqual({ json: false, noInteraction: true })
  })

  it('stops at `--`, since what follows is an argument', () => {
    expect(switchesFrom(['--', '--json', '-n'])).toEqual({ json: false, noInteraction: false })
    expect(switchesFrom(['-n', '--', 'x'])).toEqual({ json: false, noInteraction: true })
  })

  it('does not match a flag that only starts the same way', () => {
    expect(switchesFrom(['--jsonl', '--no-interactions'])).toEqual({
      json: false,
      noInteraction: false,
    })
  })
})

describe('<BIN>_CONTENT_TYPE', () => {
  const none = { json: false, noInteraction: false, person: false }
  const scope = (value: string | undefined) => ({ scopedEnvVar: () => value })

  it('asks for JSON the way --json does, in any case', () => {
    expect(fromEnvironment(none, scope('json'))).toMatchObject({ json: true })
    expect(fromEnvironment(none, scope('JSON'))).toMatchObject({ json: true })
  })

  it('leaves the switches alone when unset or anything else', () => {
    expect(fromEnvironment(none, scope(undefined))).toEqual(none)
    expect(fromEnvironment(none, scope('text'))).toEqual(none)
    expect(fromEnvironment(none, {})).toEqual(none)
  })
})

describe('<BIN>_INTERACTIVE', () => {
  const person = { json: false, noInteraction: false, person: true }

  it('overrides an agent a person only seems to be', () => {
    terminal({ stdin: true, stdout: true })
    vi.stubEnv('COPILOT_GITHUB_TOKEN', 'ghp_x')

    expect(isInteractive([])).toBe(false)
    expect(isInteractive([], person)).toBe(true)
  })

  it('reads 1 or true from the CLI’s own variable', () => {
    const scope = (value: boolean) => ({ scopedEnvVarTrue: () => value })
    const none = { json: false, noInteraction: false }

    expect(fromEnvironment(none, scope(true)).person).toBe(true)
    expect(fromEnvironment(none, scope(false)).person).toBe(false)
  })

  it('never overrides what cannot answer, or what was asked for', () => {
    terminal({ stdin: false, stdout: true })
    expect(isInteractive([], person)).toBe(false)

    terminal({ stdin: true, stdout: true })
    expect(isInteractive([], { ...person, json: true })).toBe(false)
    expect(isInteractive([], { ...person, noInteraction: true })).toBe(false)
  })
})

describe('who is watching', () => {
  it('is a person when both ends are a terminal', () => {
    terminal({ stdin: true, stdout: true })

    expect(isInteractive([])).toBe(true)
    expect(wantsJson([])).toBe(false)
  })

  it('is nobody when stdin is piped', () => {
    terminal({ stdin: false, stdout: true })

    expect(isInteractive([])).toBe(false)
  })

  it('prefers parsed flags over argv once there are some', () => {
    terminal({ stdin: true, stdout: true })

    expect(isInteractive(['-fn'])).toBe(true)
    expect(isInteractive(['-fn'], { json: false, noInteraction: true })).toBe(false)
    expect(wantsJson(['--', '--json'], { json: false, noInteraction: false })).toBe(false)
  })

  // `my-cli create > out.txt` drew its prompt into the file and waited for ever.
  it('is nobody when stdout goes to a file or a pipe', () => {
    terminal({ stdin: true, stdout: false })

    expect(isInteractive([])).toBe(false)
    expect(wantsJson([])).toBe(true)
  })
})
