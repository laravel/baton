/**
 * The pieces a callout is built from: `ui.callout('Title', ['Prose.', heading('Next'), steps([…])])`.
 *
 * Plain tagged data rather than components: a command assembles the content and hands it over,
 * the way it hands `details` its entries, and nothing outside `output.tsx` draws anything.
 * That also keeps the module free of Ink, so a JSON run can import it without paying for the
 * renderer.
 */

export type CalloutElement =
  | { kind: 'heading'; text: string }
  | { kind: 'bullets'; items: readonly string[]; spaced: boolean }
  | { kind: 'steps'; items: readonly string[]; spaced: boolean }
  | { kind: 'pairs'; items: readonly (readonly [string, string])[] }
  | { kind: 'link'; url: string; label: string | undefined }

/** A paragraph, or one of the elements. Backticks in any text render as inline code. */
export type CalloutContent = string | CalloutElement

export const heading = (text: string): CalloutElement => ({ kind: 'heading', text })

/** `spaced` puts a blank line between items, for items that run to more than a line each. */
export const bullets = (items: readonly string[], spaced = false): CalloutElement => ({
  kind: 'bullets',
  items,
  spaced,
})

/** Numbered, for things to do in order. */
export const steps = (items: readonly string[], spaced = false): CalloutElement => ({
  kind: 'steps',
  items,
  spaced,
})

/** Keys are padded to the widest, so the values line up. Insertion order is kept. */
export const pairs = (items: Record<string, string>): CalloutElement => ({
  kind: 'pairs',
  items: Object.entries(items),
})

/**
 * A label, when the terminal can hang a link off one. Where it cannot, the URL is printed after
 * the label instead — see `Callout`, which decides that before anything is laid out.
 */
export const link = (url: string, label?: string): CalloutElement => ({
  kind: 'link',
  url,
  label,
})
