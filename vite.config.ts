import { cloudflare } from '@cloudflare/vite-plugin'
import tailwindcss from '@tailwindcss/vite'
import { devtools } from '@tanstack/devtools-vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const config = defineConfig({
  resolve: { tsconfigPaths: true },
  plugins: [
    devtools(),
    cloudflare({
      viteEnvironment: { name: 'ssr' },
      // The browser tests keep their database apart from the one `bun run dev` uses.
      persistState: process.env.E2E_STATE_DIR ? { path: process.env.E2E_STATE_DIR } : true,
    }),
    tailwindcss(),
    tanstackStart(),
    viteReact(),
  ],
})

export default config
