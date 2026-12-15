import { useEffect, useMemo, type CSSProperties } from 'react';
import { Film } from 'lucide-react';
import { useMatrixMedia, useMediaDownloadProgress } from '../hooks/useMatrixMedia';
import type { MessageMedia } from '../types/matrix';
import { formatBytes } from '../utils/format';

interface LightboxVideoProps {
  media: MessageMedia;
  /** The poster image, shown while the video loads; empty when there is none */
  poster: string;
  style?: CSSProperties;
  /** Told the playable address once the video has loaded, for the viewer's download button */
  onLoaded: (url: string | null) => void;
}

const RING_RADIUS = 22;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

/**
 * A video in the full-screen viewer (Lightbox.tsx). Matrix media sits behind the account's access
 * token, and an encrypted video has to be decrypted as a whole, so it is downloaded first: meanwhile
 * the poster shows with a ring and "12.0 MB of 48.0 MB". Then it plays with the browser's controls.
 */
export function LightboxVideo({ media, poster, style, onLoaded }: LightboxVideoProps) {
  const source = useMemo(
    () => ({
      previewUrl: media.previewUrl && !media.mxcUrl && !media.encryptedFile ? media.previewUrl : undefined,
      mxcUrl: media.mxcUrl,
      encryptedFile: media.encryptedFile,
      mimeType: media.mimeType,
    }),
    [media.previewUrl, media.mxcUrl, media.encryptedFile, media.mimeType]
  );
  const { url, loading, error } = useMatrixMedia(source);
  const progress = useMediaDownloadProgress(media.encryptedFile?.url ?? media.mxcUrl, loading);

  useEffect(() => {
    onLoaded(url);
  }, [url, onLoaded]);

  if (url) {
    return (
      <video
        key={url}
        className="lightbox-video"
        src={url}
        poster={poster || undefined}
        controls
        autoPlay
        playsInline
        style={style}
      />
    );
  }

  const total = progress?.total ?? media.sizeBytes;
  const fraction = progress && total ? Math.min(1, progress.loaded / total) : 0;
  const aspectRatio = media.width && media.height ? `${media.width} / ${media.height}` : '16 / 9';

  return (
    <div className="lightbox-video-loading" style={{ aspectRatio, ...style }}>
      {poster ? (
        <img src={poster} alt="" aria-hidden="true" className="lightbox-video-poster" draggable={false} />
      ) : (
        <Film size={40} className="lightbox-video-placeholder" aria-hidden="true" />
      )}
      <div className="lightbox-video-status" role="status">
        {error ? (
          <span>Could not load the video</span>
        ) : (
          <>
            <svg width="56" height="56" viewBox="0 0 56 56" aria-hidden="true">
              <circle cx="28" cy="28" r={RING_RADIUS} className="lightbox-ring-track" />
              <circle
                cx="28"
                cy="28"
                r={RING_RADIUS}
                className={`lightbox-ring-fill${progress ? '' : ' waiting'}`}
                strokeDasharray={RING_LENGTH}
                strokeDashoffset={RING_LENGTH * (1 - (progress ? fraction : 0.25))}
              />
            </svg>
            <span>
              {progress
                ? total
                  ? `${formatBytes(progress.loaded)} of ${formatBytes(total)}`
                  : formatBytes(progress.loaded)
                : media.sizeBytes
                ? `Loading ${formatBytes(media.sizeBytes)}`
                : 'Loading'}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
