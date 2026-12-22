import { useEffect, useRef, useState } from 'react'
import type { RoomEvent } from '#/server/chat-room'

export type { RoomEvent }
export type ConnectionState = 'connecting' | 'live' | 'offline'

/** Wait before reconnect attempt `n` (from 0): 1s doubling to 30s, with jitter so a crowd does not return at once. */
export function reconnectDelay(attempt: number, random: () => number = Math.random): number {
  const base = Math.min(30_000, 1000 * 2 ** Math.min(attempt, 5))
  return Math.round(base * (0.5 + random() * 0.5))
}

/** Parses a frame from the room; null for anything that is not an event we know. */
export function parseRoomEvent(data: unknown): RoomEvent | null {
  if (typeof data !== 'string' || data === 'pong') return null
  try {
    const value = JSON.parse(data) as { type?: unknown; id?: unknown; message?: { id?: unknown } }
    if (value.type === 'message' && typeof value.message?.id === 'string') return value as RoomEvent
    if (value.type === 'deleted' && typeof value.id === 'string') return value as RoomEvent
  } catch {
    // Not JSON: ignore.
  }
  return null
}

const PING_MS = 25_000
/** Close code the room uses when someone has left the chat (see ChatRoom.kick). */
const NO_ACCESS = 4003

/**
 * Keeps a WebSocket open to a chat's room for as long as the screen is mounted.
 *
 * - `onEvent` gets each message or deletion as it happens.
 * - `onOpen` runs every time the connection opens, so the screen can fetch whatever
 *   was sent while it was away. That one fetch per connection replaces polling.
 * - A dropped connection is retried with a growing delay, and at once when the tab
 *   comes back to the front or the device comes back online.
 */
export function useChatSocket(
  conversationId: string,
  handlers: { onEvent: (event: RoomEvent) => void; onOpen: () => void },
): ConnectionState {
  const [state, setState] = useState<ConnectionState>('connecting')
  const latest = useRef(handlers)
  latest.current = handlers

  useEffect(() => {
    let socket: WebSocket | null = null
    let attempt = 0
    let retry: ReturnType<typeof setTimeout> | undefined
    let ping: ReturnType<typeof setInterval> | undefined
    let closed = false

    function connect() {
      clearTimeout(retry)
      const scheme = location.protocol === 'https:' ? 'wss' : 'ws'
      const next = new WebSocket(`${scheme}://${location.host}/api/chat/${conversationId}/ws`)
      socket = next
      next.onopen = () => {
        if (socket !== next) return
        attempt = 0
        setState('live')
        latest.current.onOpen()
        clearInterval(ping)
        ping = setInterval(() => {
          if (next.readyState === WebSocket.OPEN) next.send('ping')
        }, PING_MS)
      }
      next.onmessage = (frame) => {
        const event = parseRoomEvent(frame.data)
        if (event) latest.current.onEvent(event)
      }
      next.onclose = (event) => {
        if (socket !== next || closed) return
        clearInterval(ping)
        socket = null
        // The room closed it because this person no longer belongs to the chat.
        if (event.code === NO_ACCESS) {
          closed = true
          setState('offline')
          return
        }
        setState(attempt === 0 ? 'connecting' : 'offline')
        retry = setTimeout(connect, reconnectDelay(attempt))
        attempt += 1
      }
    }

    function wake() {
      if (closed || document.hidden) return
      if (!socket || socket.readyState > WebSocket.OPEN) {
        attempt = 0
        connect()
      }
    }

    connect()
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('online', wake)
    return () => {
      closed = true
      clearTimeout(retry)
      clearInterval(ping)
      document.removeEventListener('visibilitychange', wake)
      window.removeEventListener('online', wake)
      socket?.close(1000)
    }
  }, [conversationId])

  return state
}
