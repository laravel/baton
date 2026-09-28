import { describe, expect, it } from 'vite-plus/test'
import { MASK, isSensitiveKey, mask, maskSensitiveKeys, maskWithSuffix } from '../src/sensitive.js'

describe('sensitive values', () => {
  it('matches every key that names a secret', () => {
    for (const key of [
      'password',
      'SECRET',
      'api_token',
      'credentials',
      'private_key',
      'dsn',
      'url',
      'URI',
    ]) {
      expect(isSensitiveKey(key), key).toBe(true)
    }

    for (const key of ['name', 'region', 'id', 'key', 'size']) {
      expect(isSensitiveKey(key), key).toBe(false)
    }
  })

  it('leaves null alone, so absence stays tellable from a masked value', () => {
    expect(mask(null, false)).toBeNull()
    expect(mask('hunter2', false)).toBe(MASK)
    expect(mask('hunter2', true)).toBe('hunter2')
  })

  it('keeps a suffix so two tokens stay tellable apart', () => {
    expect(maskWithSuffix('abcdefghij', false)).toBe(`${MASK}ghij`)
    expect(maskWithSuffix('abcd', false)).toBe(MASK)
    expect(maskWithSuffix('abcdefghij', true)).toBe('abcdefghij')
  })

  it('recurses into a nested map before checking the key', () => {
    const connection = {
      hostname: 'db.example.com',
      password: 'hunter2',
      nested: { token: 'abc', port: 3306 },
      empty: null,
    }

    expect(maskSensitiveKeys(connection, false)).toEqual({
      hostname: 'db.example.com',
      password: MASK,
      nested: { token: MASK, port: 3306 },
      empty: null,
    })

    expect(maskSensitiveKeys(connection, true)).toEqual(connection)
  })
})
