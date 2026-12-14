import { fileURLToPath } from 'node:url'
import { cloudflare } from '@cloudflare/vite-plugin'
import tailwindcss from '@tailwindcss/vite'
import { devtools } from '@tanstack/devtools-vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// DEPLOY_TARGET=docker builds a plain server bundle for Bun (see docs/DOCKER.md).
// Anything else builds the Cloudflare Worker, as before.
const docker = process.env.DEPLOY_TARGET === 'docker'

const config = defineConfig({
  resolve: {
    tsconfigPaths: true,
    alias: docker
      ? {
          '#/platform/runtime': fileURLToPath(
            new URL('./src/platform/runtime.docker.ts', import.meta.url),
          ),
        }
      : {},
  },
  plugins: [
    devtools(),
    ...(docker ? [] : [cloudflare({ viteEnvironment: { name: 'ssr' } })]),
    tailwindcss(),
    tanstackStart(),
    viteReact(),
  ],
})

export default config
