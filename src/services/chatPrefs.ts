const CHAT_PREFS_KEY = 'neogram:chatPrefs:v1';

export interface ChatPrefs {
  /** After sending, the on-screen keyboard stays up for the next message, as in Telegram */
  keepKeyboardOpen: boolean;
}

export const DEFAULT_CHAT_PREFS: ChatPrefs = {
  keepKeyboardOpen: true,
};

export function loadChatPrefs(): ChatPrefs {
  try {
    const raw = window.localStorage.getItem(CHAT_PREFS_KEY);
    if (!raw) return DEFAULT_CHAT_PREFS;
    const parsed = JSON.parse(raw) as Partial<ChatPrefs>;
    return {
      keepKeyboardOpen:
        typeof parsed.keepKeyboardOpen === 'boolean'
          ? parsed.keepKeyboardOpen
          : DEFAULT_CHAT_PREFS.keepKeyboardOpen,
    };
  } catch {
    return DEFAULT_CHAT_PREFS;
  }
}

export function saveChatPrefs(prefs: ChatPrefs): void {
  try {
    window.localStorage.setItem(CHAT_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}
