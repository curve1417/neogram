// Read once: whether the device has a mouse (and so, most likely, a keyboard), and whether its
// shortcuts use ⌘ (Apple) or Ctrl (everyone else). The handlers accept either key anyway.
const hasKeyboard =
  typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
const isApple = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent);

/** `label` with its Cmd/Ctrl shortcut in brackets, e.g. "Search (Ctrl+K)"; just `label` on a touch screen */
export function withShortcut(label: string, key: string, shift = false): string {
  if (!hasKeyboard) return label;
  const combo = isApple ? `⌘${shift ? '⇧' : ''}${key}` : `Ctrl+${shift ? 'Shift+' : ''}${key}`;
  return `${label} (${combo})`;
}
