import { useEffect, useState } from 'react';
import { HardDrive, Lock, Trash2, X } from 'lucide-react';
import {
  clearMediaCacheStorage,
  getMediaCacheSettings,
  getMediaCacheUsage,
  mediaCacheAvailable,
  setMediaCacheSettings,
  type MediaCacheKeepFor,
  type MediaCacheMaxSize,
  type MediaCacheSettings,
  type MediaCacheUsage,
} from '../services/mediaCache';
import { useChatStore } from '../store/useChatStore';
import { formatBytes } from '../utils/format';

const KEEP_OPTIONS: Array<{ value: MediaCacheKeepFor; label: string }> = [
  { value: 'week', label: '1 week' },
  { value: 'month', label: '1 month' },
  { value: 'forever', label: 'Forever' },
];

const SIZE_OPTIONS: Array<{ value: MediaCacheMaxSize; label: string }> = [
  { value: '1gb', label: '1 GB' },
  { value: '5gb', label: '5 GB' },
  { value: '20gb', label: '20 GB' },
  { value: 'unlimited', label: 'No limit' },
];

/**
 * Telegram's "Storage Usage": how much the media cache holds (src/services/mediaCache.ts), how long
 * it keeps media and how large it may grow, and a button that empties it.
 */
export function StorageUsageModal() {
  const setOpen = useChatStore((s) => s.setStorageUsageOpen);
  const showToast = useChatStore((s) => s.showToast);

  const [settings, setSettings] = useState<MediaCacheSettings>(getMediaCacheSettings);
  const [usage, setUsage] = useState<MediaCacheUsage | null>(null);
  const [clearing, setClearing] = useState(false);

  const refreshUsage = () => void getMediaCacheUsage().then(setUsage);

  useEffect(() => {
    refreshUsage();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setOpen]);

  const update = (next: MediaCacheSettings) => {
    setSettings(next);
    // A smaller limit or shorter time drops files at once; the numbers follow
    void setMediaCacheSettings(next).then(refreshUsage);
  };

  const clear = async () => {
    setClearing(true);
    await clearMediaCacheStorage();
    setClearing(false);
    refreshUsage();
    showToast('Media cache cleared');
  };

  const available = mediaCacheAvailable();

  return (
    <div className="modal-backdrop" onClick={() => setOpen(false)} role="dialog" aria-modal="true" aria-labelledby="storage-usage-title">
      <div className="modal-card storage-usage-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <HardDrive size={18} color="var(--accent)" />
            <span id="storage-usage-title">Storage Usage</span>
          </div>
          <button type="button" className="icon-btn" onClick={() => setOpen(false)} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ gap: 14 }}>
          {!available ? (
            <p className="storage-usage-note">This browser does not let Neogram keep media, so it loads it anew each time.</p>
          ) : (
            <>
              <div className="storage-usage-summary">
                <div className="storage-usage-amount">{usage ? formatBytes(usage.bytes) : '…'}</div>
                <div className="storage-usage-sub">
                  {usage ? `${usage.files} ${usage.files === 1 ? 'file' : 'files'} in the media cache` : 'Measuring…'}
                  {usage?.freeBytes !== undefined && ` · ${formatBytes(usage.freeBytes)} free for Neogram`}
                </div>
              </div>

              <div className="suggest-mode-box">
                <div className="suggest-mode-title">Keep media</div>
                <div className="suggest-mode-pills" role="radiogroup" aria-label="Keep media">
                  {KEEP_OPTIONS.map((o) => (
                    <button
                      key={o.value}
                      type="button"
                      role="radio"
                      aria-checked={settings.keepFor === o.value}
                      className={`suggest-mode-pill${settings.keepFor === o.value ? ' active' : ''}`}
                      onClick={() => update({ ...settings, keepFor: o.value })}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="suggest-mode-box">
                <div className="suggest-mode-title">Maximum cache size</div>
                <div className="suggest-mode-pills storage-size-pills" role="radiogroup" aria-label="Maximum cache size">
                  {SIZE_OPTIONS.map((o) => (
                    <button
                      key={o.value}
                      type="button"
                      role="radio"
                      aria-checked={settings.maxSize === o.value}
                      className={`suggest-mode-pill${settings.maxSize === o.value ? ' active' : ''}`}
                      onClick={() => update({ ...settings, maxSize: o.value })}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              </div>

              <p className="storage-usage-note">
                Photos, videos, stickers and avatars are kept on this device, so they show at once next time. When
                the cache is full, what you have not looked at for longest goes first. It never takes more than the
                room your device has free.
              </p>
              <p className="storage-usage-note">
                <Lock size={11} style={{ verticalAlign: -1 }} /> Media from encrypted chats stays encrypted in the
                cache and is only decrypted to show it.
              </p>
            </>
          )}
        </div>

        {available && (
          <div className="modal-footer">
            <button
              type="button"
              className="pill-action-btn danger"
              onClick={() => void clear()}
              disabled={clearing || usage?.files === 0}
            >
              <Trash2 size={14} /> {clearing ? 'Clearing…' : 'Clear Cache'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
