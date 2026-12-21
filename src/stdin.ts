import { fstatSync, readFileSync } from 'node:fs'
import type { Socket } from 'node:net'

/**
 * Piped input, so a secret can be fed in rather than typed and never reach shell history or the
 * process list.
 */

/**
 * How long a guess waits for a pipe to say something. A non-TTY stdin that is never written and
 * never closed — an agent's harness, often — would otherwise block forever. Secret managers (`op
 * read`, `vault`, `pass`) take hundreds of milliseconds before their first byte; a pipe that
 * writes or closes sooner ends the wait at once, so only a silent one pays all of it.
 */
const FIRST_CHUNK_TIMEOUT_MS = 2000

export type PipedInputOptions = {
  /**
   * The command was told to expect input — a `--token-stdin` flag, say — so wait for it however
   * long the writer takes, the way `docker login --password-stdin` does. Without it the input is
   * a guess, and a pipe that is slow to write is read as nothing at all.
   */
  wait?: boolean
}

/** A pipe's socket, which is what can be let go of; a file's stream has no `unref`. */
const socket = (): Partial<Pick<Socket, 'ref' | 'unref'>> =>
  process.stdin as Partial<Pick<Socket, 'ref' | 'unref'>>

export async function readPipedInput(options: PipedInputOptions = {}): Promise<string | null> {
  if (process.stdin.isTTY === true) {
    return null
  }

  // `< token.txt` is all there already, so there is nothing to wait for.
  if (isFile()) {
    return clean(readFileSync(process.stdin.fd, 'utf8'))
  }

  socket().ref?.()

  if (options.wait !== true && !(await arrives(FIRST_CHUNK_TIMEOUT_MS))) {
    // Still reading, a stdin keeps the process alive until its writer closes — for ever, for a
    // pipe nobody writes to, which is the hang the timeout is there to prevent.
    process.stdin.pause()
    socket().unref?.()

    return null
  }

  const chunks: Buffer[] = []

  for await (const chunk of process.stdin) {
    chunks.push(chunk as Buffer)
  }

  return clean(Buffer.concat(chunks).toString('utf8'))
}

function isFile(): boolean {
  try {
    return fstatSync(process.stdin.fd).isFile()
  } catch {
    return false
  }
}

/** Resolves true once there is something to read, or the pipe has ended; false at the timeout. */
function arrives(timeout: number): Promise<boolean> {
  return new Promise((resolve) => {
    const settle = (value: boolean): void => {
      clearTimeout(timer)
      process.stdin.off('readable', ready)
      process.stdin.off('error', failed)
      resolve(value)
    }

    const ready = (): void => settle(true)
    const failed = (): void => settle(false)
    const timer = setTimeout(() => settle(false), timeout)

    // `readable` rather than `data`: it leaves what arrived in the stream's buffer for the read
    // that follows, where a `data` listener would take it and switch the stream to flowing.
    process.stdin.on('readable', ready)
    process.stdin.once('error', failed)
  })
}

function clean(text: string): string | null {
  const trimmed = text.trim()

  return trimmed === '' ? null : trimmed
}
