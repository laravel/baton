import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test'
import { detectAgent } from '../src/agent-detector.js'

/** Every variable the detector consults, cleared between cases so they can't leak. */
const MANAGED_VARS = [
  'AI_AGENT',
  'CLAUDECODE',
  'CLAUDE_CODE',
  'CLAUDE_CODE_IS_COWORK',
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
]

let saved: Record<string, string | undefined> = {}

beforeEach(() => {
  saved = Object.fromEntries(MANAGED_VARS.map((name) => [name, process.env[name]]))

  for (const name of MANAGED_VARS) {
    delete process.env[name]
  }
})

afterEach(() => {
  for (const [name, value] of Object.entries(saved)) {
    if (value === undefined) {
      delete process.env[name]
    } else {
      process.env[name] = value
    }
  }
})

// Detecting an agent forces non-interactive mode, which forces JSON output, so a wrong answer here
// silently changes what every command prints.
describe('agent detection', () => {
  it('finds no agent in a plain shell', () => {
    expect(detectAgent()).toBeNull()
  })

  it('maps each known variable to its agent', () => {
    const cases: [string, string][] = [
      ['CURSOR_AGENT', 'cursor'],
      ['GEMINI_CLI', 'gemini'],
      ['CODEX_SANDBOX', 'codex'],
      ['OPENCODE', 'opencode'],
      ['CLAUDECODE', 'claude'],
      ['REPL_ID', 'replit'],
      ['COPILOT_CLI', 'copilot'],
      ['MATTERHORN_SESSION_ID', 'junie'],
      ['KIRO_AGENT_PATH', 'kiro-cli'],
    ]

    for (const [name, agent] of cases) {
      process.env[name] = '1'
      expect(detectAgent(), name).toBe(agent)
      delete process.env[name]
    }
  })

  it('reports Cowork rather than Claude when Claude Code runs inside it', () => {
    process.env.CLAUDECODE = '1'
    process.env.CLAUDE_CODE_IS_COWORK = '1'
    expect(detectAgent()).toBe('cowork')
  })

  it('takes AI_AGENT first, folding the names that mean an agent it already knows', () => {
    process.env.CURSOR_AGENT = '1'

    process.env.AI_AGENT = 'github-copilot-cli'
    expect(detectAgent()).toBe('copilot')

    process.env.AI_AGENT = 'claude-code/2.1'
    expect(detectAgent()).toBe('claude')

    process.env.AI_AGENT = 'some-new-agent'
    expect(detectAgent()).toBe('some-new-agent')
  })

  it('ignores an AI_AGENT that is only whitespace', () => {
    process.env.AI_AGENT = '  '
    expect(detectAgent()).toBeNull()
  })
})

describe('presence-based detection', () => {
  it('treats an empty string as present, because presence is the whole test', () => {
    process.env.CLAUDECODE = ''
    expect(detectAgent()).toBe('claude')
  })

  it('treats "0" as present for the same reason', () => {
    process.env.CURSOR_AGENT = '0'
    expect(detectAgent()).toBe('cursor')
  })

  it('honors declaration order when several agents are signaled', () => {
    process.env.CLAUDECODE = '1'
    process.env.CURSOR_AGENT = '1'
    expect(detectAgent()).toBe('cursor')
  })
})
