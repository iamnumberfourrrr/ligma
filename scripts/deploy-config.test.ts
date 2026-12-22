import { describe, expect, it } from 'vitest'
import {
  applyDeploySettings,
  type BuiltConfig,
  findDatabaseId,
  migrationsConfig,
  normalizeAppUrl,
  parseTarget,
  resourceNames,
  secretNames,
  secretsToUpload,
} from './deploy-config'

const built: BuiltConfig = {
  name: 'tidepool',
  vars: { BETTER_AUTH_URL: 'http://localhost:3000', EMAIL_FROM: 'Ligma <hello@example.com>' },
  d1_databases: [
    {
      binding: 'DB',
      database_name: 'tidepool',
      database_id: '00000000-0000-0000-0000-000000000000',
      migrations_dir: '../../drizzle',
    },
  ],
  r2_buckets: [{ binding: 'MEDIA', bucket_name: 'tidepool-media' }],
}

describe('parseTarget', () => {
  it('accepts the two environments and nothing else', () => {
    expect(parseTarget('staging')).toBe('staging')
    expect(parseTarget('production')).toBe('production')
    expect(() => parseTarget('prod')).toThrow(/Usage/)
    expect(() => parseTarget(undefined)).toThrow(/Usage/)
  })
})

describe('findDatabaseId', () => {
  const list = JSON.stringify([
    { uuid: 'aaa', name: 'tidepool-staging' },
    { uuid: 'bbb', name: 'tidepool' },
  ])
  it('matches the exact name', () => {
    expect(findDatabaseId(list, 'tidepool')).toBe('bbb')
    expect(findDatabaseId(list, 'tidepool-staging')).toBe('aaa')
  })
  it('returns null for a database that does not exist yet', () => {
    expect(findDatabaseId(list, 'other')).toBeNull()
    expect(findDatabaseId('[]', 'tidepool')).toBeNull()
  })
})

describe('normalizeAppUrl', () => {
  it('returns the origin', () => {
    expect(normalizeAppUrl(' https://ligma.vn/ ')).toBe('https://ligma.vn')
    expect(normalizeAppUrl(undefined)).toBe('')
  })
  it('rejects http, paths and nonsense', () => {
    expect(() => normalizeAppUrl('http://ligma.vn')).toThrow(/https/)
    expect(() => normalizeAppUrl('https://ligma.vn/app')).toThrow(/bare address/)
    expect(() => normalizeAppUrl('ligma.vn')).toThrow(/not a valid address/)
  })
})

describe('applyDeploySettings', () => {
  it('attaches a custom domain and fills the account values', () => {
    const next = applyDeploySettings(built, {
      databaseId: 'bbb',
      appUrl: 'https://ligma.vn',
      emailFrom: 'Ligma <hello@ligma.vn>',
    })
    expect(next.d1_databases?.[0]?.database_id).toBe('bbb')
    expect(next.vars).toEqual({
      BETTER_AUTH_URL: 'https://ligma.vn',
      EMAIL_FROM: 'Ligma <hello@ligma.vn>',
    })
    expect(next.routes).toEqual([{ pattern: 'ligma.vn', custom_domain: true }])
    expect(next.workers_dev).toBe(false)
  })

  it('keeps the workers.dev address when that is the app address', () => {
    const next = applyDeploySettings(built, {
      databaseId: 'bbb',
      appUrl: 'https://tidepool.acme.workers.dev',
      emailFrom: '',
    })
    expect(next.routes).toBeUndefined()
    expect(next.workers_dev).toBe(true)
    expect(next.vars?.EMAIL_FROM).toBe('Ligma <hello@example.com>')
  })

  it('does not change the config it was given', () => {
    applyDeploySettings(built, { databaseId: 'bbb', appUrl: 'https://ligma.vn', emailFrom: 'x' })
    expect(built.d1_databases?.[0]?.database_id).toBe('00000000-0000-0000-0000-000000000000')
    expect(built.vars?.BETTER_AUTH_URL).toBe('http://localhost:3000')
  })
})

describe('migrationsConfig', () => {
  it('points at the real database and an absolute migrations folder', () => {
    expect(migrationsConfig(built, 'bbb', '/repo/drizzle')).toEqual({
      name: 'tidepool',
      d1_databases: [
        {
          binding: 'DB',
          database_name: 'tidepool',
          database_id: 'bbb',
          migrations_dir: '/repo/drizzle',
        },
      ],
    })
  })
  it('refuses a config without the bindings', () => {
    expect(() => resourceNames({ name: 'x' })).toThrow(/no DB or MEDIA/)
  })
})

describe('secretsToUpload', () => {
  const generate = () => 'generated'
  it('generates the auth secret only on the first deploy', () => {
    expect(secretsToUpload({}, [], generate)).toEqual({ BETTER_AUTH_SECRET: 'generated' })
    expect(secretsToUpload({}, ['BETTER_AUTH_SECRET'], generate)).toEqual({})
  })
  it('sends what the environment supplies and skips blanks', () => {
    expect(
      secretsToUpload(
        { BETTER_AUTH_SECRET: 'mine', RESEND_API_KEY: ' re_1 ', GOOGLE_CLIENT_ID: '' },
        ['BETTER_AUTH_SECRET'],
        generate,
      ),
    ).toEqual({ BETTER_AUTH_SECRET: 'mine', RESEND_API_KEY: 're_1' })
  })
})

describe('secretNames', () => {
  it('reads names and tolerates anything else', () => {
    expect(secretNames('[{"name":"A","type":"secret_text"}]')).toEqual(['A'])
    expect(secretNames('not json')).toEqual([])
    expect(secretNames('{}')).toEqual([])
  })
})
