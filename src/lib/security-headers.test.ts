import { describe, expect, it } from 'vitest'
import { securityHeaders, withSecurityHeaders } from './security-headers'

describe('securityHeaders', () => {
  it('forbids framing and outside scripts', () => {
    const headers = securityHeaders({ https: true, csp: true })
    expect(headers['x-frame-options']).toBe('DENY')
    const csp = headers['content-security-policy'] ?? ''
    expect(csp).toContain("frame-ancestors 'none'")
    expect(csp).toContain("object-src 'none'")
    expect(csp).toMatch(
      /script-src 'self' 'unsafe-inline' https:\/\/challenges\.cloudflare\.com(;|$)/,
    )
  })

  it('sends HSTS only over HTTPS and the policy only when asked', () => {
    const plain = securityHeaders({ https: false, csp: false })
    expect(plain['strict-transport-security']).toBeUndefined()
    expect(plain['content-security-policy']).toBeUndefined()
    expect(securityHeaders({ https: true, csp: false })['strict-transport-security']).toContain(
      'max-age=',
    )
  })
})

describe('withSecurityHeaders', () => {
  it('keeps the body, status and headers a route set', async () => {
    const original = new Response('hello', {
      status: 404,
      headers: { 'cache-control': 'private', 'referrer-policy': 'no-referrer' },
    })
    const response = withSecurityHeaders(original, { https: true, csp: true })
    expect(response.status).toBe(404)
    expect(await response.text()).toBe('hello')
    expect(response.headers.get('cache-control')).toBe('private')
    expect(response.headers.get('referrer-policy')).toBe('no-referrer')
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
  })
})
