import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// Em `npm run dev:mock`, /api/app roda localmente contra um Notion falso.
function mockApi(): Plugin {
  return {
    name: 'mock-api',
    apply: 'serve',
    configureServer(server) {
      if (!process.env.MOCK) return;
      server.middlewares.use('/api/app', async (req, res) => {
        const { handle } = await server.ssrLoadModule('/api/app.ts');
        const { fakeFetch } = await server.ssrLoadModule('/dev/fakeNotion.ts');
        const chunks: Buffer[] = [];
        for await (const c of req) chunks.push(c as Buffer);
        const request = new Request(`http://localhost/api/app${req.url}`, {
          method: req.method,
          headers: req.headers as Record<string, string>,
          body: req.method === 'GET' ? undefined : Buffer.concat(chunks),
        });
        const response: Response = await handle(
          request,
          { NOTION_TOKEN: 'fake', APP_PASSWORD: 'dev' },
          fakeFetch,
        );
        res.statusCode = response.status;
        res.setHeader('Content-Type', 'application/json');
        res.end(await response.text());
      });
    },
  };
}

const ARTIFACT = process.env.VITE_TARGET === 'artifact';

export default defineConfig({
  ...(ARTIFACT ? { build: { outDir: 'dist-artifact', assetsInlineLimit: 1e9, cssCodeSplit: false } } : {}),
  plugins: [
    react(),
    mockApi(),
    !ARTIFACT && VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Treino',
        short_name: 'Treino',
        description: 'Registro de treinos de musculação sincronizado com o Notion',
        lang: 'pt-BR',
        start_url: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#111214',
        theme_color: '#111214',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        navigateFallbackDenylist: [/^\/api\//],
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
      },
    }),
  ],
});
