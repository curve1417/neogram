import { Capacitor } from '@capacitor/core';

/**
 * In the Android and iOS apps: takes away the bar iOS shows above the keyboard in a web view (the
 * arrows to jump between form fields and a Done check, no use in a chat), and marks the page with
 * the class `keyboard-open` while the keyboard is up. The phone styles use that class to drop the
 * room kept free for the home indicator under the composer, which the keyboard covers anyway.
 * Does nothing in a browser. Returns the function that stops listening.
 */
export function followNativeKeyboard(): () => void {
  if (!Capacitor.isNativePlatform()) return () => {};
  let stopped = false;
  const removers: Array<() => void> = [];
  const root = document.documentElement;
  // Loaded only in the apps, so the browser build does not carry the plugin
  void import('@capacitor/keyboard').then(async ({ Keyboard }) => {
    if (Capacitor.getPlatform() === 'ios') await Keyboard.setAccessoryBarVisible({ isVisible: false }).catch(() => {});
    const handles = await Promise.all([
      Keyboard.addListener('keyboardWillShow', () => root.classList.add('keyboard-open')),
      Keyboard.addListener('keyboardWillHide', () => root.classList.remove('keyboard-open')),
    ]);
    for (const handle of handles) {
      if (stopped) void handle.remove();
      else removers.push(() => void handle.remove());
    }
  });
  return () => {
    stopped = true;
    for (const remove of removers) remove();
    root.classList.remove('keyboard-open');
  };
}
