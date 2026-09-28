/** oclif's placeholder for whatever the binary ends up called. */
const BIN = '<%= config.bin %>'

/**
 * Example lines with the binary in front of them: `cli('hello', 'hello --json')`. A line that
 * already names the binary, such as one piping into it, is left as it is.
 */
export const cli = (...lines: readonly string[]): string[] =>
  lines.map((line) => (line.includes(BIN) ? line : `${BIN} ${line}`))
