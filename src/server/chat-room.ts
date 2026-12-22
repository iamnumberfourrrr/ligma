import { DurableObject } from 'cloudflare:workers'

/** What the room pushes to every open chat screen. The JSON on the wire is exactly this. */
export type RoomEvent =
  | {
      type: 'message'
      message: {
        id: string
        body: string
        at: number
        sender: { id: string; name: string; image: string | null }
      }
    }
  | { type: 'deleted'; id: string }

type Attachment = { userId: string; since: number }

/** A socket older than this is closed, so the client reconnects and is checked again. */
const MAX_SOCKET_AGE_MS = 6 * 3_600_000

/**
 * One room per conversation: it holds the open WebSockets and passes each new message
 * to them. Messages themselves live in D1; the room stores nothing, so losing it loses
 * nothing. A client that was away catches up from D1 when it reconnects.
 *
 * It uses WebSocket hibernation: while nobody is talking the object is evicted from
 * memory and the sockets stay open at no cost.
 *
 * Who may connect is decided before the request gets here (src/server/chat-socket.server.ts).
 */
export class ChatRoom extends DurableObject {
  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env)
    // Answered by the runtime without waking the object: keeps connections alive cheaply.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
  }

  /** Accepts a WebSocket for the user named in the (trusted, internal) request URL. */
  override async fetch(request: Request): Promise<Response> {
    const userId = new URL(request.url).searchParams.get('user')
    if (!userId || request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected a WebSocket', { status: 426 })
    }
    const pair = new WebSocketPair()
    this.ctx.acceptWebSocket(pair[1], [userId])
    pair[1].serializeAttachment({ userId, since: Date.now() } satisfies Attachment)
    return new Response(null, { status: 101, webSocket: pair[0] })
  }

  /** Sends an event to everyone connected. */
  async broadcast(event: RoomEvent): Promise<void> {
    const text = JSON.stringify(event)
    const now = Date.now()
    for (const socket of this.ctx.getWebSockets()) {
      const attachment = socket.deserializeAttachment() as Attachment | null
      try {
        if (attachment && now - attachment.since > MAX_SOCKET_AGE_MS) {
          socket.close(4001, 'reconnect')
        } else {
          socket.send(text)
        }
      } catch {
        // The socket is already gone; the runtime cleans it up.
      }
    }
  }

  /** Closes a person's connections, when they leave the chat or lose access to it. */
  async kick(userId: string): Promise<void> {
    for (const socket of this.ctx.getWebSockets(userId)) {
      try {
        socket.close(4003, 'no access')
      } catch {
        // Already closed.
      }
    }
  }

  // Clients only send "ping", which the auto-response answers. Anything else is ignored.
  override async webSocketMessage(): Promise<void> {}

  override async webSocketClose(socket: WebSocket, code: number): Promise<void> {
    try {
      socket.close(code === 1005 || code === 1006 ? 1000 : code)
    } catch {
      // Already closed.
    }
  }
}
