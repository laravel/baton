import { EXIT_CODES } from './exit-codes.js'
import { boxWidth, openTimeline, writeBlock } from './screen.js'
import { takeAnswer } from './script.js'
import { show } from './terminal/live.js'
import { Interrupted, type View } from './terminal/view.js'
import { canceled, value } from './views/value.js'

/**
 * A view that asks something: a label for it, and what it leaves on the timeline once answered.
 *
 * Every prompt Baton draws is one of these, and a CLI's own are too. `ask` does the rest — the
 * scripted answer in a test, the box the answer collapses into, the block Ctrl-C leaves behind.
 */
export type Prompt<State, Result> = View<State, Result> & {
  /** The title of the box, and of the answered and canceled blocks that replace it. */
  label: string
  /**
   * How the answer reads once the prompt collapses. `null` leaves no block behind, and `label`
   * overrides the prompt's own — a chosen table row names itself. Defaults to the answer as text.
   */
  answer?: (
    result: Result,
  ) => { value: string; info?: string | undefined; label?: string | undefined } | null
  /** How the abandoned answer reads when Ctrl-C ends the run. */
  canceled?: (state: State) => string
  /** A scripted answer, from `@laravel/baton/testing`, as the prompt would have submitted it. */
  fromScript?: (answer: unknown) => Result
  /**
   * What a headless run answers, with nobody there to ask. Without one, asking headlessly is a
   * mistake in the command — it should have checked `isInteractive`, or let a form field fall back.
   */
  headless?: () => Result
}

function announce<Result>(
  prompt: Pick<Prompt<unknown, Result>, 'label' | 'answer'>,
  result: Result,
): void {
  const described = prompt.answer === undefined ? { value: String(result) } : prompt.answer(result)

  if (described !== null) {
    writeBlock(value(described.label ?? prompt.label, described.value, described.info, boxWidth()))
  }
}

/** Asks, waits, and leaves the answer on the timeline. Ctrl-C ends the run. */
export async function ask<State, Result>(prompt: Prompt<State, Result>): Promise<Result> {
  const scripted = takeAnswer(prompt.label)

  // Nothing is drawn: the answer goes straight to the box a real one collapses into.
  if (scripted !== undefined) {
    const result = prompt.fromScript
      ? prompt.fromScript(scripted.answer)
      : (scripted.answer as Result)

    announce(prompt, result)

    return result
  }

  openTimeline()

  let result: Result

  try {
    result = await show(prompt)
  } catch (error) {
    if (!(error instanceof Interrupted)) {
      throw error
    }

    writeBlock(canceled(prompt.label, prompt.canceled?.(error.state as State) ?? '', boxWidth()))

    process.exit(EXIT_CODES.interrupted)
  }

  announce(prompt, result)

  return result
}
