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
      'api_key',
      'apiKey',
      'x-api-key',
      'aws_access_key_id',
      'Authorization',
      'cookie',
      'session_id',
      'db_pass',
      'DB_PASSWORD',
      'password_hint',
      'passphrase',
      'clientSecret',
      'accessToken',
      'oauth2Token',
      'tokens',
      'APIKey',
      'apikey',
      'privateKey',
      'set-cookie',
      'sessionId',
      'smtp.password',
    ]) {
      expect(isSensitiveKey(key), key).toBe(true)
    }

    for (const key of [
      'name',
      'region',
      'id',
      'key',
      'size',
      'url',
      'homepage_uri',
      'author',
      'primary_key',
      'sessions',
      'private',
      'private_network',
      'is_private',
      'bypass_cache',
      'passenger_count',
      'compass',
      'tokenizer',
      'secretary',
      'api_version',
      'access_level',
      'session_timeout',
    ]) {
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

  it('masks everything under a sensitive key, keeping its shape', () => {
    const response = {
      tokens: ['t1', 't2'],
      password: { value: 'p', rotated_at: null },
      credentials: [{ username: 'u', secret: 's' }],
      name: 'app',
    }

    expect(maskSensitiveKeys(response, false)).toEqual({
      tokens: [MASK, MASK],
      password: { value: MASK, rotated_at: null },
      credentials: [{ username: MASK, secret: MASK }],
      name: 'app',
    })
  })

  it('takes the CLI’s own idea of a sensitive key', () => {
    const settings = { database_url: 'postgres://u:p@h/db', password_hint: 'pet', password: 'x' }
    const isSensitive = (key: string) =>
      (isSensitiveKey(key) && key !== 'password_hint') || key.endsWith('_url')

    expect(maskSensitiveKeys(settings, false, isSensitive)).toEqual({
      database_url: MASK,
      password_hint: 'pet',
      password: MASK,
    })
    expect(maskSensitiveKeys({ nested: settings }, false, isSensitive)).toEqual({
      nested: { database_url: MASK, password_hint: 'pet', password: MASK },
    })
  })
})
