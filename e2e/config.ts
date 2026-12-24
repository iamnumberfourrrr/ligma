/** Shared by the test setup, the Playwright config and the tests. */
export const PORT = 3100
export const BASE_URL = `http://localhost:${PORT}`
/** Local Cloudflare state for the tests only (vite.config.ts reads E2E_STATE_DIR). */
export const STATE_DIR = '.wrangler/e2e'
/** The server's output; sign-in codes are printed there when no email provider is set. */
export const SERVER_LOG = '.wrangler/e2e-server.log'
export const HOST_EMAIL = 'host@e2e.test'
export const GUEST_EMAIL = 'guest@e2e.test'
/** The host doubles as the moderator, which keeps the run to two sign-ins. */
export const ADMIN_EMAIL = HOST_EMAIL
/** Hosts the paid session of door.spec.ts. */
export const DOOR_HOST_EMAIL = 'door@e2e.test'
