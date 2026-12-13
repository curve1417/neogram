import type { CapacitorConfig } from '@capacitor/cli';

// The Android and iOS apps wrap the Vite build: `npm run android:sync` / `npm run ios:sync` build
// dist/ in app mode (no Demo Mode) and copy it into the native project
const config: CapacitorConfig = {
  appId: 'io.github.getwisp.neogram',
  appName: 'Neogram',
  webDir: 'dist',
};

export default config;
