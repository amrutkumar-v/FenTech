import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { VitePWA } from 'vite-plugin-pwa'
import path from 'node:path'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'Finance Management System',
        short_name: 'Finance',
        description:
          'Private finance management: customers, accounts, ledgers, cashbook, reports.',
        theme_color: '#0b0a12',
        background_color: '#0b0a12',
        display: 'standalone',
        start_url: '/',
        icons: [
          {
            src: 'pwa-192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'pwa-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // The other alphabets are fetched only if a name uses them.
        globIgnores: ['**/inter-{cyrillic,cyrillic-ext,greek,greek-ext,vietnamese}-*.woff2'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        // Never cache API traffic; API responses are handled by the app layer.
        runtimeCaching: [],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
  // Libraries change less often than the app, so an update downloads only the app part again.
  // The security policy allows fonts only as files of this site, never written into the style sheet.
  build: { assetsInlineLimit: (file) => (/\.woff2?$/.test(file) ? false : undefined), rolldownOptions: { output: { codeSplitting: { groups: [
    { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom)[\\/]/ },
    { name: 'data', test: /node_modules[\\/](dexie|@tanstack)[\\/]/ },
  ] } } } },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
    },
  },
  // Same origin as in production, so cookies and origin checks behave the same.
  server: { proxy: { '/api': `http://127.0.0.1:${process.env.FMS_PORT ?? 8790}` } },
  test: {
    projects: [
      { extends: true, test: { name: 'app', globals: true, environment: 'jsdom', setupFiles: ['./src/test/setup.ts'], include: ['src/**/*.test.{ts,tsx}'], css: false } },
      { extends: true, test: { name: 'server', globals: true, environment: 'node', include: ['server/**/*.test.ts'], testTimeout: 30_000 } },
    ],
  },
})
