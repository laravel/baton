import type { JsonValue } from './fields.js'
import { filterByFields } from './fields.js'
import { writeErr, writeOut } from './streams.js'

/** Compact, uncolored, newline-terminated: pretty-printed or colorized JSON breaks `jq`. */
export function writeJson(data: unknown, fields?: string): void {
  const payload =
    fields === undefined || typeof data === 'string'
      ? data
      : filterByFields(data as JsonValue, fields)

  writeOut(`${JSON.stringify(payload)}\n`)
}

export function toJsonPayload(data: unknown): unknown {
  return typeof data === 'string' ? { message: data } : data
}

/** A warning is not a failure, so it goes to stderr under its own key rather than `error`. */
export function writeWarningJson(message: string): void {
  writeErr(`${JSON.stringify({ warning: true, message })}\n`)
}

/** Errors always go to stderr, as single-line JSON, so stdout stays parseable. */
export function writeErrorJson(error: {
  message: string
  code?: string
  fields?: Record<string, string[]>
  values?: Record<string, unknown>
}): void {
  const payload: Record<string, unknown> = { error: true, message: error.message }

  if (error.code) {
    payload.code = error.code
  }

  if (error.fields) {
    payload.errors = error.fields
  }

  if (error.values) {
    payload.values = error.values
  }

  writeErr(`${JSON.stringify(payload)}\n`)
}
