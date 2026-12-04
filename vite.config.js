import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';
import { mathjaxPlugin, precacheEntries } from './build/mathjax.js';

const { version } = JSON.parse(readFileSync('./package.json', 'utf-8'));

export default defineConfig(async () => ({
  build: {
    rolldownOptions: {
      output: {
        // Las librerías en trozos propios: cambian poco, así que una versión nueva
        // de la app solo descarga su propio código
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
            { name: 'codemirror', test: /node_modules[\\/](@codemirror|@lezer|@uiw|codemirror|style-mod|w3c-keyname|crelt)/ },
          ],
        },
      },
    },
  },
  plugins: [
    react(),
    mathjaxPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'favicon.svg', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: 'MathEditor',
        short_name: 'MathEditor',
        description: 'Editor de fórmulas matemáticas con LaTeX y AsciiMath',
        theme_color: '#185fa5',
        background_color: '#0f172a',
        display: 'standalone',
        orientation: 'any',
        lang: 'es',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
        // MathJax va aparte: solo se guarda de antemano lo necesario (build/mathjax.js)
        globIgnores: ['mathjax/**'],
        additionalManifestEntries: await precacheEntries(),
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        runtimeCaching: [
          {
            // El resto de MathJax (otras fuentes, alfabetos poco habituales), al usarlo
            urlPattern: ({ url }) => url.origin === self.location.origin && url.pathname.startsWith('/mathjax/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'mathjax',
              expiration: { maxEntries: 1000, maxAgeSeconds: 60 * 60 * 24 * 365 },
            },
          },
        ],
      },
    }),
  ],
  base: '/',
  define: {
    __APP_VERSION__: JSON.stringify(version),
  },
  test: {
    // DOMParser y XMLSerializer para los módulos de documentos y de SVG
    environment: 'jsdom',
    include: ['src/**/*.test.{js,jsx}', 'cli/**/*.test.js'],
  },
}));
