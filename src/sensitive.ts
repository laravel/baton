/**
 * Masking. `reveal` is threaded through as a parameter rather than held in global state, so a
 * serializer can never pick up the wrong setting from somewhere else in the process.
 */

export const MASK = '*****'

/**
 * Keys that name a secret outright. A URL can carry a password too, but most of them are only
 * addresses, so a CLI whose URLs hold credentials passes its own `isSensitive` to
 * `maskSensitiveKeys`, built on this one.
 */
const SENSITIVE_KEY_PATTERN =
  /pass|secret|token|credential|private|dsn|api[-_]?key|access[-_]?key|authori[sz]ation|cookie|session[-_]?id/i

export function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY_PATTERN.test(key)
}

/** Null passes through, so absence stays distinguishable from a masked secret. */
export function mask(value: string | null, reveal: boolean): string | null {
  if (reveal || value === null) {
    return value
  }

  return MASK
}

/** Keeps the last few characters so two tokens stay tellable apart. */
export function maskWithSuffix(value: string, reveal: boolean, suffix = 4): string {
  if (reveal) {
    return value
  }
  // Code points, deliberately: the values here are tokens, so the rule's grapheme-cluster concern
  // doesn't apply.
  // oxlint-disable-next-line typescript/no-misused-spread
  const characters = [...value]

  if (characters.length <= suffix) {
    return MASK
  }

  return MASK + characters.slice(-suffix).join('')
}

/**
 * Masks any value whose *key* looks sensitive, covering untyped maps like connection details.
 * Two details: null is left alone, and everything under a sensitive key is masked leaf by leaf
 * rather than replaced wholesale, so the shape — and every `--fields` path into it — survives.
 *
 * `isSensitive` decides which keys; it is per call, like `reveal`, so no setting can leak in from
 * elsewhere in the process.
 */
export function maskSensitiveKeys<T>(
  value: T,
  reveal: boolean,
  isSensitive: (key: string) => boolean = isSensitiveKey,
): T {
  if (reveal) {
    return value
  }

  return walk(value, isSensitive, false) as T
}

/** `hidden` is set once a sensitive key is passed, so a secret held in a list or a map is masked. */
function walk(value: unknown, isSensitive: (key: string) => boolean, hidden: boolean): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => walk(item, isSensitive, hidden))
  }

  if (value === null) {
    return value
  }

  if (typeof value !== 'object') {
    return hidden ? MASK : value
  }

  const masked: Record<string, unknown> = {}

  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    masked[key] = walk(item, isSensitive, hidden || isSensitive(key))
  }

  return masked
}
