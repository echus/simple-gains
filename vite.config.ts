/// <reference types="vitest/config" />
import { cloudflare } from '@cloudflare/vite-plugin'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

/** The commit being built (Workers Builds says which), shown in the footer to tell what a device runs. */
function commit(): string {
  const sha = process.env.WORKERS_CI_COMMIT_SHA
  if (sha) return sha.slice(0, 7)
  try {
    return execSync('git rev-parse --short HEAD').toString().trim()
  } catch {
    return 'unknown'
  }
}

// https://vite.dev/config/
export default defineConfig({
  define: {
    __COMMIT__: JSON.stringify(commit()),
  },
  plugins: [
    svelte(),
    // Runs the Worker (worker/index.ts) beside the app in dev and preview. Not in unit tests
    !process.env.VITEST && cloudflare(),
    // Installs as an app and works offline: the service worker keeps the whole app. A new version
    // waits and takes over the next time the app opens - a reload mid-set would close the keypad
    VitePWA({
      registerType: 'prompt',
      injectRegister: 'script',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff,woff2}'],
        // The sign-in Worker, and the privacy page (its own HTML), never the app shell
        navigateFallbackDenylist: [/^\/auth\//, /^\/privacy(\.html)?$/],
      },
      manifest: {
        name: 'Simple Gains',
        short_name: 'Simple Gains',
        description: 'A simple log for weight training.',
        start_url: '/',
        display: 'standalone',
        background_color: '#000000',
        theme_color: '#000000',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        related_applications: [{ platform: 'webapp', url: 'https://simplegains.app/manifest.webmanifest' }],
      },
    }),
  ],
  resolve: {
    alias: { $lib: fileURLToPath(new URL('src/lib', import.meta.url)) },
    // Svelte's browser build in tests too: its server build can't mount components
    ...(process.env.VITEST && { conditions: ['browser'] }),
  },
  // The unit tests (the browser tests have their own runner, Playwright)
  test: {
    include: ['tests/**/*.test.ts'],
    exclude: ['tests/browser/**'],
  },
  // Its own port, clear of the Vite defaults other projects use: the browser keeps each port's
  // data apart
  server: {
    port: 5190,
    strictPort: true,
  },
  // Lets `npm run preview` be reached through a Cloudflare quick tunnel for phone testing
  preview: {
    allowedHosts: ['.trycloudflare.com'],
  },
})
