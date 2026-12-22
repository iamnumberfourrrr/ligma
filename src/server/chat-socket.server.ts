import { env } from 'cloudflare:workers'
import { getAuth } from '#/lib/auth'
import { conversationFor, existingSharedConversation } from './chat.server'
import type { RoomEvent } from './chat-room'

const SOCKET_PATH = /^\/api\/chat\/([0-9a-zA-Z-]{1,64})\/ws$/

const room = (conversationId: string) => env.CHAT_ROOM.getByName(conversationId)

/**
 * Opens the live connection for a chat: GET /api/chat/<id>/ws with a WebSocket upgrade.
 * Returns null for any other request. The person must be signed in, not suspended, and
 * allowed in the conversation; only then is the request passed to the conversation's room.
 *
 * This runs before the page framework (see src/server.ts) because the response carries
 * the socket itself and must reach the runtime untouched.
 */
export async function handleChatSocket(request: Request): Promise<Response | null> {
  const url = new URL(request.url)
  const match = SOCKET_PATH.exec(url.pathname)
  if (!match?.[1]) return null
  if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
    return new Response('Expected a WebSocket', { status: 426 })
  }
  // A browser sends cookies with a WebSocket from any site, so the page must be ours.
  const origin = request.headers.get('origin')
  if (origin && origin !== url.origin) return new Response('Forbidden', { status: 403 })

  const session = await getAuth().api.getSession({ headers: request.headers })
  if (!session || session.user.suspendedAt) return new Response('Unauthorized', { status: 401 })
  const conversation = await conversationFor(session.user.id, match[1])
  if (!conversation) return new Response('Not found', { status: 404 })

  const inner = new URL('https://chat-room/connect')
  inner.searchParams.set('user', session.user.id)
  return room(conversation.id).fetch(new Request(inner, { headers: request.headers }))
}

/**
 * Tells everyone with the chat open about a change. The message is already saved, so a
 * failure here only delays it for them until they reconnect; it never fails the send.
 */
export async function publish(conversationId: string, event: RoomEvent): Promise<void> {
  try {
    await room(conversationId).broadcast(event)
  } catch (error) {
    console.error('chat publish failed', conversationId, error)
  }
}

/** Closes a person's live connections to a chat they no longer belong to. */
export async function disconnect(conversationId: string, userId: string): Promise<void> {
  try {
    await room(conversationId).kick(userId)
  } catch (error) {
    console.error('chat disconnect failed', conversationId, error)
  }
}

/** Someone left an event or a club: close their live connection to its chat, if any. */
export async function disconnectFromShared(
  target: { eventId: string } | { clubId: string },
  userId: string,
): Promise<void> {
  const conversationId = await existingSharedConversation(target)
  if (conversationId) await disconnect(conversationId, userId)
}
