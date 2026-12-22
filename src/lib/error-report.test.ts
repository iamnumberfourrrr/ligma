import { describe, expect, it } from 'vitest'
import { clientReport, describeError } from './error-report'

describe('describeError', () => {
  it('keeps the name, message and stack of an Error', () => {
    const report = describeError(new TypeError('bad input'))
    expect(report).toMatchObject({ name: 'TypeError', message: 'bad input' })
    expect(report.stack).toContain('TypeError')
  })

  it('copes with things that are not errors', () => {
    expect(describeError('plain')).toEqual({ message: 'plain' })
    expect(describeError(undefined).message).toBe('undefined')
  })
})

describe('clientReport', () => {
  it('drops the query string and clips long text', () => {
    const report = clientReport({
      message: 'x'.repeat(900),
      path: '/signin?redirect=/e/secret#top',
      stack: 'at a\nat b',
    })
    expect(report?.path).toBe('/signin')
    expect(report?.message.length).toBeLessThanOrEqual(501)
    expect(report?.kind).toBe('client')
  })

  it('refuses anything without a message', () => {
    expect(clientReport(null)).toBeNull()
    expect(clientReport({ path: '/' })).toBeNull()
    expect(clientReport({ message: 42 })).toBeNull()
  })
})
