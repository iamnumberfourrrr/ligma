import { describe, expect, it } from 'vitest'
import { parseRoomEvent, reconnectDelay } from './chat-socket'

describe('reconnectDelay', () => {
  it('grows from about a second to at most thirty', () => {
    expect(reconnectDelay(0, () => 1)).toBe(1000)
    expect(reconnectDelay(3, () => 1)).toBe(8000)
    expect(reconnectDelay(20, () => 1)).toBe(30_000)
  })

  it('spreads clients out with jitter, never below half', () => {
    expect(reconnectDelay(2, () => 0)).toBe(2000)
    expect(reconnectDelay(2, () => 0.5)).toBe(3000)
  })
})

describe('parseRoomEvent', () => {
  it('reads the two kinds of event', () => {
    const message = { id: 'm1', body: 'hi', at: 1, sender: { id: 'u', name: 'U', image: null } }
    expect(parseRoomEvent(JSON.stringify({ type: 'message', message }))).toEqual({
      type: 'message',
      message,
    })
    expect(parseRoomEvent('{"type":"deleted","id":"m1"}')).toEqual({ type: 'deleted', id: 'm1' })
  })

  it('ignores pongs and anything malformed', () => {
    expect(parseRoomEvent('pong')).toBeNull()
    expect(parseRoomEvent('not json')).toBeNull()
    expect(parseRoomEvent('{"type":"message"}')).toBeNull()
    expect(parseRoomEvent(new ArrayBuffer(2))).toBeNull()
  })
})
