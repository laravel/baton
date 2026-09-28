import { describe, expect, it } from 'vite-plus/test'
import { cli } from '../src/examples.js'

describe('cli', () => {
  it('puts the binary in front of each line', () => {
    expect(cli('hello', 'hello --json')).toEqual([
      '<%= config.bin %> hello',
      '<%= config.bin %> hello --json',
    ])
  })

  // A line that pipes into the CLI already says where the binary goes.
  it('leaves a line that names the binary alone', () => {
    expect(cli('echo hi | <%= config.bin %> hello')).toEqual(['echo hi | <%= config.bin %> hello'])
  })
})
