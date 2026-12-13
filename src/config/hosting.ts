/**
 * `VITE_DEMO_ONLY=true` marks the build published on GitHub Pages. That site lives on
 * getwisp.github.io, an origin shared with every other project page of the account, and script on
 * those pages can read whatever this app keeps in localStorage or IndexedDB. So this build asks
 * for no credentials: sign-in, the Telegram bot token, the GIF search key and the recovery-key form
 * are left out.
 */
export const DEMO_ONLY = import.meta.env.VITE_DEMO_ONLY === 'true';

/**
 * `VITE_LIVE_ONLY=true` marks the opposite build, the one wrapped into the Android and iOS apps
 * (`vite build --mode app` sets it, see vite.config.ts): there is no Demo Mode with its sample
 * chats, the app starts at the sign-in form and returns there after signing out.
 */
export const LIVE_ONLY = import.meta.env.VITE_LIVE_ONLY === 'true';
