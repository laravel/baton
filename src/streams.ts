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

/**
 * Resolves once everything written to the process's streams has reached the other end. Node
 * queues a write to a full pipe, and `process.exit()` drops the queue, so a reader piping a large
 * JSON payload got the first 64 KiB of it.
 */
export async function flushed(): Promise<void> {
  if (sink() !== undefined) {
    return
  }

  await Promise.all([process.stdout, process.stderr].map(drained))
}

function drained(stream: NodeJS.WriteStream): Promise<void> {
  if (stream.writableLength === 0 || stream.destroyed) {
    return Promise.resolve()
  }

  // An empty write's callback runs once the writes queued ahead of it are done, or have failed
  // because the reader went away.
  return new Promise((resolve) => stream.write('', () => resolve()))
}
