import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { isInteractive, wantsJson } from '../src/interactivity.js'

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

  // `my-cli create > out.txt` drew its prompt into the file and waited for ever.
  it('is nobody when stdout goes to a file or a pipe', () => {
    terminal({ stdin: true, stdout: false })

    expect(isInteractive([])).toBe(false)
    expect(wantsJson([])).toBe(true)
  })
})
