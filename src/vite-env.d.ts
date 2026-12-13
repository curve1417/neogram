/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** `true` for the build published on GitHub Pages, see src/config/hosting.ts */
  readonly VITE_DEMO_ONLY?: string;
  /** `true` for the build wrapped into the Android app, see src/config/hosting.ts */
  readonly VITE_LIVE_ONLY?: string;
}
