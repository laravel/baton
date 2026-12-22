import { afterEach, describe, expect, it } from 'vite-plus/test'
import { setSink } from '../src/streams.js'
import { Region } from '../src/terminal/region.js'

/** What each write put on screen, with the synchronized-update markers taken off. */
function capture(): string[] {
  const writes: string[] = []

  setSink({
    stdout: (text) =>
      writes.push(text.replaceAll('\u001B[?2026h', '').replaceAll('\u001B[?2026l', '')),
    stderr: () => {},
  })

  return writes
}

afterEach(() => setSink(undefined))

describe('Region', () => {
  it('leaves a blank row under the frame', () => {
    const writes = capture()

    new Region(
      () => 80,
      () => 24,
    ).draw(['one', 'two'])

    expect(writes).toEqual(['one\ntwo\n'])
  })

  it('rewinds over the blank row too', () => {
    const writes = capture()
    const region = new Region(
      () => 80,
      () => 24,
    )

    region.draw(['one', 'two'])
    region.draw(['three'])

    expect(writes[1]).toBe('\r\u001B[2A\u001B[Jthree\n')
  })

  it('leaves no blank row under a frame that fills the screen', () => {
    const writes = capture()

    new Region(
      () => 80,
      () => 4,
    ).draw(['one', 'two', 'three'])

    expect(writes).toEqual(['one\ntwo\nthree'])
  })

  it('pads a frame redrawn beneath a line written above it once', () => {
    const writes = capture()
    const region = new Region(
      () => 80,
      () => 24,
    )

    region.draw(['frame'])
    region.above('said\n')

    expect(writes.at(-1)).toBe('frame\n')
  })

  it('erases every row of a line holding a line break', () => {
    const writes = capture()
    const region = new Region(
      () => 80,
      () => 24,
    )

    region.draw(['one\n\ntwo'])
    region.draw(['three'])

    expect(writes[1]).toBe('\r\u001B[3A\u001B[Jthree\n')
  })

  it('counts the rows a line break adds when clipping to the screen', () => {
    const writes = capture()

    new Region(
      () => 80,
      () => 3,
    ).draw(['one\ntwo\nthree'])

    expect(writes).toEqual(['two\nthree'])
  })
})
