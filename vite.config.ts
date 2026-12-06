import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  const isWebBuild = mode !== 'capacitor' && mode !== 'desktop';

  return {
    plugins: [
      react(),
      ...(isWebBuild
        ? [
            VitePWA({
              registerType: 'autoUpdate',
              includeAssets: ['favicon.svg'],
              manifest: {
                name: 'PhenoMap',
                short_name: 'PhenoMap',
                description: 'Seguimiento fenológico de plantas. Tus datos se guardan solo en este dispositivo.',
                lang: 'es',
                start_url: '/',
                scope: '/',
                display: 'standalone',
                orientation: 'any',
                theme_color: '#176B68',
                background_color: '#F4F8F8',
                icons: [
                  { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
                  { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
                  { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
                ],
              },
              workbox: {
                globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
                navigateFallback: '/index.html',
                maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
              },
            }),
          ]
        : []),
    ],
    build: {
      rollupOptions: { output: { manualChunks: { charts: ['recharts'] } } },
    },
    test: { environment: 'node' },
  };
});
