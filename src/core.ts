/**
 * What a machine reads: when to answer in JSON, how `--fields` filters it, how secrets are masked,
 * what the exit codes and errors mean — and the form and listing that keep those promises when a
 * command asks for input or reads a paged list. None of it loads Ink, so every path may import it.
 */
export { detectAgent, KNOWN_AGENTS, type KnownAgent } from './agent-detector.js'
export { CliError, CommandExit } from './errors.js'
export { EXIT_CODES, type ExitCode } from './exit-codes.js'
export {
  dot,
  filterByFields,
  matchesRequestedField,
  parseFieldList,
  pickFields,
  undot,
  type JsonValue,
} from './fields.js'
export { createForm, type FieldSpec, type Form, type FormErrors, type FormOptions } from './form.js'
export { isInteractive, isNonInteractiveEnvironment, wantsJson } from './interactivity.js'
export { toJsonPayload, writeErrorJson, writeJson, writeWarningJson } from './json-output.js'
export {
  allOf,
  CEILING,
  DEFAULT_LIMIT,
  feedFor,
  listing,
  type Listing,
  type ListingOptions,
  type Page,
} from './listing.js'
export { isSensitiveKey, MASK, mask, maskSensitiveKeys, maskWithSuffix } from './sensitive.js'
export { readPipedInput } from './stdin.js'
