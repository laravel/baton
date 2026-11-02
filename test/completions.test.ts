import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vite-plus/test'
import {
  completionFilename,
  completionScript,
  completionsDirectory,
  shellQuote,
  type CompletionCommand,
  type Shell,
} from '../src/completions.js'

/** Summaries with every character a shell's quoting has to survive. */
const COMMANDS: CompletionCommand[] = [
  {
    id: 'create',
    summary: "Create a project [it's: quick]",
    flags: [
      { name: 'name', summary: 'The name: lowercase', takesValue: true },
      { name: 'force', summary: "Don't ask", takesValue: false },
    ],
  },
  { id: 'regions:list', summary: 'List regions\nA second line nobody sees', flags: [] },
  { id: 'escape', summary: "Ends in a backslash \\' then quotes again'", flags: [] },
]

const has = (shell: string): boolean => spawnSync('which', [shell]).status === 0

/** The shell's own parse of the script, without running it: `-n` reads and stops. */
function parses(shell: Shell, script: string): { ok: boolean; stderr: string } {
  const file = join(mkdtempSync(join(tmpdir(), 'baton-completions-')), `script.${shell}`)

  writeFileSync(file, script)

  const result = spawnSync(shell, ['-n', file], { encoding: 'utf8' })

  return { ok: result.status === 0, stderr: result.stderr }
}

describe('completion scripts', () => {
  for (const shell of ['zsh', 'bash', 'fish'] as const) {
    it.skipIf(!has(shell))(`parses as ${shell}`, () => {
      expect(parses(shell, completionScript(shell, 'kitchen-sink', COMMANDS))).toEqual({
        ok: true,
        stderr: '',
      })
    })
  }

  it('lists every command and flag', () => {
    const script = completionScript('zsh', 'kitchen-sink', COMMANDS)

    expect(script).toContain('#compdef kitchen-sink')
    expect(script).toContain("'--name=[The name\\: lowercase]'")
    expect(script).toContain("'--force[Don'\\''t ask]'")
    expect(script).toContain("'regions\\:list:List regions'")
  })

  it('escapes a backslash before a quote in fish, so it cannot close the string', () => {
    const script = completionScript('fish', 'kitchen-sink', COMMANDS)

    expect(script).toContain(String.raw`-d 'Ends in a backslash \\\' then quotes again\''`)
  })

  it('leaves out any id or flag name that is not a plain name', () => {
    const hostile: CompletionCommand[] = [
      {
        id: 'ok',
        summary: '',
        flags: [{ name: 'x; touch pwned', summary: '', takesValue: false }],
      },
      { id: "evil'; touch pwned; '", summary: '', flags: [] },
    ]

    for (const shell of ['zsh', 'bash', 'fish'] as const) {
      const script = completionScript(shell, 'kitchen-sink', hostile)

      expect(script).not.toContain('pwned')
      expect(script).toContain('ok')
    }
  })

  it('keeps only the first line of a summary', () => {
    for (const shell of ['zsh', 'bash', 'fish'] as const) {
      expect(completionScript(shell, 'kitchen-sink', COMMANDS)).not.toContain('second line')
    }
  })
})

describe('a path shown to paste into a shell', () => {
  it('is single-quoted, with its own quotes escaped', () => {
    expect(shellQuote('/Users/Jo Smith/.zsh/completions')).toBe(
      "'/Users/Jo Smith/.zsh/completions'",
    )
    expect(shellQuote("/home/o'neil")).toBe(String.raw`'/home/o'\''neil'`)
  })

  it.skipIf(!has('bash'))('reads back as the same path in bash', () => {
    const path = "/tmp/it's a $HOME `dir`"
    const result = spawnSync('bash', ['-c', `printf %s ${shellQuote(path)}`], { encoding: 'utf8' })

    expect(result.stdout).toBe(path)
  })
})

describe('where a script goes', () => {
  it('prefers a directory the shell already reads and this user can write', () => {
    const writable = (path: string) => path === '/usr/local/share/zsh/site-functions'

    expect(completionsDirectory('zsh', '/home/me', writable)).toBe(
      '/usr/local/share/zsh/site-functions',
    )
  })

  it('falls back to one in the home directory', () => {
    expect(completionsDirectory('zsh', '/home/me', () => false)).toBe('/home/me/.zsh/completions')
    expect(completionsDirectory('bash', '/home/me', () => false)).toBe(
      '/home/me/.bash_completion.d',
    )
    expect(completionsDirectory('fish', '/home/me', () => true)).toBe(
      '/home/me/.config/fish/completions',
    )
  })

  it('names the file the way each shell looks for it', () => {
    expect(completionFilename('zsh', 'kitchen-sink')).toBe('_kitchen-sink')
    expect(completionFilename('bash', 'kitchen-sink')).toBe('kitchen-sink')
    expect(completionFilename('fish', 'kitchen-sink')).toBe('kitchen-sink.fish')
  })
})
