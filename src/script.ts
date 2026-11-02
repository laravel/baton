/**
 * Answers for prompts, by label, set by `@laravel/baton/testing` so a command's human side runs
 * with nobody at a terminal. Unset, which is always outside a test, every prompt asks for real.
 */

const IN_ORDER = Symbol('inOrder')

/** Answers for a prompt asked more than once — the same field again after a rejection, say. */
export type InOrder = { readonly [IN_ORDER]: unknown[] }

export const inOrder = (...answers: unknown[]): InOrder => ({ [IN_ORDER]: [...answers] })

const isInOrder = (answer: unknown): answer is InOrder =>
  typeof answer === 'object' && answer !== null && IN_ORDER in answer

type Script = { answers: Map<string, unknown>; asked: Set<string> }

// On `globalThis` for `interactivity.ts`'s reason: a command oclif opens may run on its own copy.
const SCRIPT = Symbol.for('@laravel/baton/script')

const current = (): Script | undefined => (globalThis as { [SCRIPT]?: Script })[SCRIPT]

export function setScript(answers: Record<string, unknown> | undefined): void {
  ;(globalThis as { [SCRIPT]?: Script | undefined })[SCRIPT] =
    answers === undefined
      ? undefined
      : { answers: new Map(Object.entries(answers)), asked: new Set() }
}

/** `undefined` when nothing is scripted; the answer, wrapped so `undefined` can be one, otherwise. */
export function takeAnswer(label: string): { answer: unknown } | undefined {
  const script = current()

  if (script === undefined) {
    return undefined
  }

  if (!script.answers.has(label)) {
    throw new Error(`No answer for "${label}". Add it to \`answers\`.`)
  }

  script.asked.add(label)

  const answer = script.answers.get(label)

  if (!isInOrder(answer)) {
    return { answer }
  }

  if (answer[IN_ORDER].length === 0) {
    throw new Error(`"${label}" was asked more times than \`inOrder\` has answers for.`)
  }

  return { answer: answer[IN_ORDER].shift() }
}

export const scripting = (): boolean => current() !== undefined

/** Labels that were given an answer and never asked, which usually means a typo in one. */
export function unasked(): string[] {
  const script = current()

  return script === undefined
    ? []
    : [...script.answers.keys()].filter((label) => !script.asked.has(label))
}
