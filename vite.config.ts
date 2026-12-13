import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Prepared for future @matrix-org/matrix-sdk-crypto-wasm integration
const telegramProxy = {
  '/_tg-api': {
    target: 'https://api.telegram.org',
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/_tg-api/, ''),
  },
};

export default defineConfig(({ mode }) => ({
  // Relative, so one build works under getwisp.github.io/neogram/ and at the root of a custom domain
  base: './',
  plugins: [react()],
  // `--mode app` builds what the Android and iOS apps wrap: sign-in only, no Demo Mode
  // (src/config/hosting.ts). Set here rather than in an .env file, which .gitignore keeps out of the
  // repository
  define: mode === 'app' ? { 'import.meta.env.VITE_LIVE_ONLY': JSON.stringify('true') } : {},
  server: {
    proxy: telegramProxy,
  },
  preview: {
    proxy: telegramProxy,
  },
  build: {
    target: 'esnext',
    // VITE_DEMO_ONLY=true (see src/config/hosting.ts) leaves out sign-in, so nothing loads the
    // Matrix SDK and its 7.8 MB crypto module is not bundled
    rollupOptions: process.env.VITE_DEMO_ONLY === 'true' ? { external: ['@matrix-org/matrix-sdk-crypto-wasm'] } : {},
  },
  optimizeDeps: {
    exclude: ['@matrix-org/matrix-sdk-crypto-wasm'],
  },
}));
