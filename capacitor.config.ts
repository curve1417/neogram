import type { CapacitorConfig } from '@capacitor/cli';

// The Android app wraps the regular Vite build: `npm run build` fills dist/, `npx cap sync android`
// copies it into the native project
const config: CapacitorConfig = {
  appId: 'io.github.getwisp.neogram',
  appName: 'Neogram',
  webDir: 'dist',
};

export default config;
