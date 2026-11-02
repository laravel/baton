/**
 * Where Baton's output goes: the process's own streams, or a capture while `@laravel/baton/testing`
 * runs a command. A test runner may report over stdout itself — Node's does, from each test
 * file's process — so a test never replaces `process.stdout.write`; it sets this instead.
 *
 * On `globalThis` for `interactivity.ts`'s reason: a command oclif opens may run on its own copy.
 */
const SINK = Symbol.for('@laravel/baton/sink')

export type Sink = { stdout: (text: string) => void; stderr: (text: string) => void }

const sink = (): Sink | undefined => (globalThis as { [SINK]?: Sink })[SINK]

export function setSink(value: Sink | undefined): void {
  ;(globalThis as { [SINK]?: Sink | undefined })[SINK] = value
}

export function writeOut(text: string): void {
  const capture = sink()

  if (capture === undefined) {
    process.stdout.write(text)
  } else {
    capture.stdout(text)
  }
}

export function writeErr(text: string): void {
  const capture = sink()

  if (capture === undefined) {
    process.stderr.write(text)
  } else {
    capture.stderr(text)
  }
}
