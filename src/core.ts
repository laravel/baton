/**
 * The half of nib with nothing to draw: when to answer in JSON, how secrets are masked, what the
 * exit codes and errors mean, and the form and listing that keep those promises when a command
 * asks for input or reads a paged list. None of it loads Ink, so every path may import it.
 */
export { detectAgent } from './agent-detector.js'
export { CliError, CommandExit } from './errors.js'
export { EXIT_CODES, type ExitCode } from './exit-codes.js'
export { createForm, type FieldSpec, type Form, type FormErrors, type FormOptions } from './form.js'
export { isInteractive, wantsJson } from './interactivity.js'
export { writeErrorJson, writeJson, writeWarningJson } from './json-output.js'
export { allOf, feedFor, listing, type Listing, type Page } from './listing.js'
export { isSensitiveKey, MASK, mask, maskSensitiveKeys, maskWithSuffix } from './sensitive.js'
export { type PipedInputOptions, readPipedInput } from './stdin.js'
