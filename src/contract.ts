/**
 * What a machine reads: when to answer in JSON, how `--fields` filters it, how secrets are masked,
 * and what the exit codes mean. None of it loads Ink, so every path may import it.
 */
export { detectAgent, KNOWN_AGENTS, type KnownAgent } from './agent-detector.js'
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
export { isInteractive, isNonInteractiveEnvironment, wantsJson } from './interactivity.js'
export { toJsonPayload, writeErrorJson, writeJson, writeWarningJson } from './json-output.js'
export { isSensitiveKey, MASK, mask, maskSensitiveKeys, maskWithSuffix } from './sensitive.js'
export { readPipedInput } from './stdin.js'
