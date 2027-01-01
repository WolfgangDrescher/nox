import { readFileSync } from 'node:fs'
import { clipStatus, statusMessage } from './scripts/voiceClips.js'

const story = JSON.parse(readFileSync(new URL('./app/data/story.json', import.meta.url), 'utf8'))

// Unterverzeichnis beim Bauen setzen: NUXT_APP_BASE_URL=/pfad/ npm run generate
const baseURL = process.env.NUXT_APP_BASE_URL || '/'

export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  modules: ['@nuxt/ui', '@vite-pwa/nuxt'],
  // Offline: keine Webfonts, Icons fest im Bundle statt von einem Server
  ui: { fonts: false, colorMode: false },
  icon: { provider: 'none', clientBundle: { scan: true } },
  css: ['~/assets/main.css'],
  hooks: {
    ready() {
      const message = statusMessage(clipStatus())
      if (message) console.warn(`\n${message}\n`)
    },
  },
  experimental: { payloadExtraction: false, appManifest: false },
  app: {
    head: {
      htmlAttrs: { lang: 'de', class: 'dark' },
      title: story.title,
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        { name: 'theme-color', content: '#0b0f14' },
      ],
      link: [
        { rel: 'icon', type: 'image/svg+xml', href: `${baseURL}favicon.svg` },
        { rel: 'icon', type: 'image/png', sizes: '192x192', href: `${baseURL}icon-192.png` },
        { rel: 'apple-touch-icon', href: `${baseURL}icon-192.png` },
      ],
    },
  },
  nitro: {
    prerender: { routes: ['/', '/game', '/keys', '/settings', '/help'] },
  },
  pwa: {
    // Die neue Version wartet, bis useUpdate sie im Hauptmenü übernimmt
    registerType: 'prompt',
    manifest: {
      name: story.title,
      short_name: story.title,
      description: story.tagline,
      lang: 'de',
      display: 'standalone',
      background_color: '#0b0f14',
      theme_color: '#0b0f14',
      icons: [
        { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
    generateSW: {
      globPatterns: ['**/*.{js,css,html,png,svg,mp3}'],
      // Dateien unter ihrem echten Pfad cachen, damit jeder statische Hoster sie ausliefert
      manifestTransforms: [],
      navigateFallback: '200.html',
    },
  },
})
