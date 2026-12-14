import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { ChevronLeft, ChevronRight, Download, X, ZoomIn, ZoomOut } from 'lucide-react';
import { triggerBlobDownload } from '../hooks/useMatrixMedia';
import { useChatStore } from '../store/useChatStore';
import { formatTime } from '../utils/format';
import { LightboxVideo } from './LightboxVideo';

const MAX_SCALE = 4;
/** How far a double tap, a click or the zoom button zooms in */
const TAP_ZOOM = 2.5;
/** A press that moves less than this (px) is a tap */
const TAP_SLOP = 10;
/** Two taps closer together than this (ms) are a double tap */
const DOUBLE_TAP_MS = 280;
/** A horizontal swipe longer than this (px) goes to the next or previous image of an album */
const SWIPE_DISTANCE = 70;
/** A vertical drag longer than this (px), or faster than DISMISS_SPEED (px/ms), closes the viewer */
const DISMISS_DISTANCE = 110;
const DISMISS_SPEED = 0.6;

/** The image's zoom: its scale and how far it is moved, in screen pixels */
interface View {
  scale: number;
  x: number;
  y: number;
}
const RESET: View = { scale: 1, x: 0, y: 0 };

interface Point {
  x: number;
  y: number;
}

/** What the pointers on the image are doing at the moment */
type Gesture =
  | { kind: 'none' }
  // One pointer is down and has not moved far enough yet to say what it is doing
  // `onVideo`: on a playing video, whose own controls take taps; only a drag is the viewer's
  | { kind: 'pending'; start: Point; pointerType: string; onImage: boolean; onVideo: boolean; pointerId: number }
  | { kind: 'pan'; start: Point; from: View }
  // `focus` is the point of the image under the fingers, relative to the image's centre at scale 1
  | { kind: 'pinch'; startDistance: number; from: View; focus: Point }
  | { kind: 'swipe'; start: Point }
  | { kind: 'dismiss'; start: Point; lastY: number; lastTime: number; speed: number };

/** Keeps the moves coming when a finger slides off the image. Throws if the pointer is already gone */
function capturePointer(el: Element, pointerId: number) {
  try {
    el.setPointerCapture(pointerId);
  } catch {
    // The gesture still works while the pointer stays over the stage
  }
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

export function Lightbox() {
  const lightbox = useChatStore((s) => s.lightbox);
  const setLightbox = useChatStore((s) => s.setLightbox);
  const showToast = useChatStore((s) => s.showToast);

  const gallery = lightbox?.gallery && lightbox.gallery.length > 1 ? lightbox.gallery : null;
  const currentIdx = gallery ? Math.min(Math.max(0, lightbox?.index ?? 0), gallery.length - 1) : 0;
  const activeItem = gallery ? gallery[currentIdx] : lightbox;
  // A video is not zoomed: it can be swiped away and played, and downloaded once it has loaded
  const video = activeItem?.video;
  const isVideoRef = useRef(false);
  isVideoRef.current = Boolean(video);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);

  // The zoom, and the drag that swipes to another image or pulls the viewer down to close it. Both
  // live in refs as well, so the pointer handlers read the current values mid-gesture
  const [view, setViewState] = useState<View>(RESET);
  const [drag, setDragState] = useState<Point>({ x: 0, y: 0 });
  const viewRef = useRef<View>(RESET);
  const dragRef = useRef<Point>({ x: 0, y: 0 });
  // On while the image glides to where a gesture left it, off while it follows a finger
  const [settling, setSettling] = useState(false);
  // A tap on a touch screen hides the bars and buttons, the next one brings them back
  const [chromeHidden, setChromeHidden] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<Gesture>({ kind: 'none' });
  const lastTap = useRef<{ time: number; at: Point } | null>(null);
  const tapTimer = useRef<number | undefined>(undefined);

  const setView = useCallback((next: View, animate: boolean) => {
    viewRef.current = next;
    setSettling(animate);
    setViewState(next);
  }, []);
  const setDrag = useCallback((next: Point, animate: boolean) => {
    dragRef.current = next;
    setSettling(animate);
    setDragState(next);
  }, []);

  /**
   * The image's centre on screen as it would be unzoomed and undragged. Taken from its layout box in
   * the stage, which no transform moves, so it is right even while the image is still gliding
   */
  const restingCentre = useCallback((): Point => {
    const img = imgRef.current;
    const stage = stageRef.current;
    if (!img || !stage) return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    const rect = stage.getBoundingClientRect();
    return {
      x: rect.left + stage.clientLeft + img.offsetLeft + img.offsetWidth / 2,
      y: rect.top + stage.clientTop + img.offsetTop + img.offsetHeight / 2,
    };
  }, []);

  /** Keeps a zoomed image covering the screen: no empty band opens up at an edge it is pulled from */
  const clampView = useCallback(
    (v: View): View => {
      const img = imgRef.current;
      const scale = Math.min(MAX_SCALE, v.scale);
      if (!img || scale <= 1) return RESET;
      const centre = restingCentre();
      const axis = (offset: number, size: number, rest: number, screen: number) => {
        if (size <= screen) return screen / 2 - rest;
        return Math.min(size / 2 - rest, Math.max(screen - rest - size / 2, offset));
      };
      return {
        scale,
        x: axis(v.x, img.offsetWidth * scale, centre.x, window.innerWidth),
        y: axis(v.y, img.offsetHeight * scale, centre.y, window.innerHeight),
      };
    },
    [restingCentre],
  );

  /** Zooms to `scale` so the image point now under `at` stays under it */
  const zoomAround = useCallback(
    (at: Point, scale: number, animate: boolean) => {
      const v = viewRef.current;
      const centre = restingCentre();
      const focus = { x: (at.x - centre.x - v.x) / v.scale, y: (at.y - centre.y - v.y) / v.scale };
      setView(clampView({ scale, x: at.x - centre.x - focus.x * scale, y: at.y - centre.y - focus.y * scale }), animate);
    },
    [clampView, restingCentre, setView],
  );

  /** A double tap, a click on the image or the zoom button: in towards `at`, or back out */
  const toggleZoom = useCallback(
    (at?: Point) => {
      if (viewRef.current.scale > 1) {
        setView(RESET, true);
        return;
      }
      zoomAround(at ?? restingCentre(), TAP_ZOOM, true);
    },
    [restingCentre, setView, zoomAround],
  );

  const goTo = useCallback(
    (nextIdx: number) => {
      if (!lightbox || !gallery) return;
      const wrapped = (nextIdx + gallery.length) % gallery.length;
      setLightbox({ ...gallery[wrapped], gallery, index: wrapped });
    },
    [lightbox, gallery, setLightbox],
  );

  // Another image starts unzoomed and in place
  useEffect(() => {
    viewRef.current = RESET;
    dragRef.current = { x: 0, y: 0 };
    setViewState(RESET);
    setDragState({ x: 0, y: 0 });
    setSettling(false);
  }, [activeItem?.url, activeItem?.video]);

  // Opening the viewer shows its bars again, and a pending single tap dies with it
  useEffect(() => {
    if (lightbox) return;
    setChromeHidden(false);
    window.clearTimeout(tapTimer.current);
    lastTap.current = null;
  }, [lightbox]);

  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightbox(null);
      } else if (e.key === 'ArrowLeft' && gallery) {
        e.preventDefault();
        goTo(currentIdx - 1);
      } else if (e.key === 'ArrowRight' && gallery) {
        e.preventDefault();
        goTo(currentIdx + 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox, gallery, currentIdx, setLightbox, goTo]);

  // The mouse wheel zooms around the pointer. Added by hand because React's wheel listener is
  // passive, and only a non-passive one may stop the page from scrolling. Safari's own pinch events
  // are stopped too, so two fingers zoom the image and not the whole page
  const open = Boolean(lightbox);
  useEffect(() => {
    const stage = stageRef.current;
    if (!open || !stage) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (isVideoRef.current) return;
      const scale = Math.min(MAX_SCALE, Math.max(1, viewRef.current.scale * Math.exp(-e.deltaY * 0.0015)));
      zoomAround({ x: e.clientX, y: e.clientY }, scale, false);
    };
    const stopPageZoom = (e: Event) => e.preventDefault();
    stage.addEventListener('wheel', onWheel, { passive: false });
    document.addEventListener('gesturestart', stopPageZoom);
    return () => {
      stage.removeEventListener('wheel', onWheel);
      document.removeEventListener('gesturestart', stopPageZoom);
    };
  }, [open, zoomAround]);

  if (!lightbox || !activeItem) return null;

  const onTap = (at: Point, pointerType: string, onImage: boolean) => {
    // A video still loading is not zoomed into; a tap on it does nothing
    if (isVideoRef.current && onImage) return;
    if (pointerType === 'mouse') {
      // With a mouse a click on the image zooms, a click beside it closes the viewer
      if (onImage) toggleZoom(at);
      else setLightbox(null);
      return;
    }
    const previous = lastTap.current;
    if (previous && Date.now() - previous.time < DOUBLE_TAP_MS && distance(previous.at, at) < 40) {
      window.clearTimeout(tapTimer.current);
      lastTap.current = null;
      toggleZoom(at);
      return;
    }
    // Wait to see whether a second tap follows before treating this one as a single tap
    lastTap.current = { time: Date.now(), at };
    window.clearTimeout(tapTimer.current);
    tapTimer.current = window.setTimeout(() => {
      lastTap.current = null;
      setChromeHidden((hidden) => !hidden);
    }, DOUBLE_TAP_MS);
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const target = e.target as Element;
    if (target.closest('button, .lightbox-caption')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // A press on a playing video is first left to the video, so its controls get their clicks: the
    // stage only captures the pointer once it turns out to be a drag
    const onVideo = target.tagName === 'VIDEO';
    if (!onVideo) capturePointer(e.currentTarget, e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.current.size === 2 && isVideoRef.current) {
      // Two fingers on a video do nothing: it does not zoom
      gesture.current = { kind: 'none' };
    } else if (pointers.current.size === 2) {
      // A second finger: whatever the first one was doing becomes a pinch
      window.clearTimeout(tapTimer.current);
      lastTap.current = null;
      if (dragRef.current.x || dragRef.current.y) setDrag({ x: 0, y: 0 }, false);
      const [a, b] = [...pointers.current.values()];
      const v = viewRef.current;
      const centre = restingCentre();
      const mid = midpoint(a, b);
      gesture.current = {
        kind: 'pinch',
        startDistance: Math.max(1, distance(a, b)),
        from: v,
        focus: { x: (mid.x - centre.x - v.x) / v.scale, y: (mid.y - centre.y - v.y) / v.scale },
      };
    } else if (pointers.current.size === 1) {
      gesture.current = {
        kind: 'pending',
        start: { x: e.clientX, y: e.clientY },
        pointerType: e.pointerType,
        onImage: target === imgRef.current || Boolean(target.closest('.lightbox-video-loading')),
        onVideo,
        pointerId: e.pointerId,
      };
    }
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    const now = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, now);
    const g = gesture.current;

    if (g.kind === 'pinch') {
      if (pointers.current.size < 2) return;
      const [a, b] = [...pointers.current.values()];
      const mid = midpoint(a, b);
      // A little below 1 while the fingers are down, so the pinch gives; letting go springs back
      const scale = Math.min(MAX_SCALE, Math.max(0.8, (g.from.scale * distance(a, b)) / g.startDistance));
      const centre = restingCentre();
      setView({ scale, x: mid.x - centre.x - g.focus.x * scale, y: mid.y - centre.y - g.focus.y * scale }, false);
      return;
    }

    if (g.kind === 'pending') {
      const dx = now.x - g.start.x;
      const dy = now.y - g.start.y;
      if (Math.hypot(dx, dy) < TAP_SLOP) return;
      if (g.onVideo) capturePointer(e.currentTarget, g.pointerId);
      if (viewRef.current.scale > 1) {
        gesture.current = { kind: 'pan', start: now, from: viewRef.current };
      } else if (g.pointerType === 'mouse') {
        gesture.current = { kind: 'none' };
      } else if (Math.abs(dx) > Math.abs(dy)) {
        gesture.current = gallery ? { kind: 'swipe', start: g.start } : { kind: 'none' };
      } else {
        gesture.current = { kind: 'dismiss', start: g.start, lastY: now.y, lastTime: e.timeStamp, speed: 0 };
      }
      return;
    }

    if (g.kind === 'pan') {
      setView({ ...g.from, x: g.from.x + now.x - g.start.x, y: g.from.y + now.y - g.start.y }, false);
    } else if (g.kind === 'swipe') {
      setDrag({ x: now.x - g.start.x, y: 0 }, false);
    } else if (g.kind === 'dismiss') {
      const elapsed = e.timeStamp - g.lastTime;
      if (elapsed > 0) g.speed = (now.y - g.lastY) / elapsed;
      g.lastY = now.y;
      g.lastTime = e.timeStamp;
      setDrag({ x: 0, y: now.y - g.start.y }, false);
    }
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    const cancelled = e.type === 'pointercancel';

    if (g.kind === 'pinch') {
      const [rest] = [...pointers.current.values()];
      if (rest) {
        // One finger stays down: it goes on moving the image
        gesture.current = { kind: 'pan', start: rest, from: viewRef.current };
        return;
      }
      setView(clampView(viewRef.current), true);
    } else if (g.kind === 'pending') {
      // A tap on a video belongs to its controls; one beside it is the viewer's
      if (!cancelled && !g.onVideo) onTap({ x: e.clientX, y: e.clientY }, g.pointerType, g.onImage);
    } else if (g.kind === 'pan') {
      setView(clampView(viewRef.current), true);
    } else if (g.kind === 'swipe') {
      const dx = dragRef.current.x;
      if (!cancelled && Math.abs(dx) > SWIPE_DISTANCE) {
        setDrag({ x: 0, y: 0 }, false);
        goTo(currentIdx + (dx < 0 ? 1 : -1));
      } else {
        setDrag({ x: 0, y: 0 }, true);
      }
    } else if (g.kind === 'dismiss') {
      const dy = dragRef.current.y;
      if (!cancelled && (Math.abs(dy) > DISMISS_DISTANCE || Math.abs(g.speed) > DISMISS_SPEED)) {
        setLightbox(null);
      } else {
        setDrag({ x: 0, y: 0 }, true);
      }
    }
    if (pointers.current.size === 0) gesture.current = { kind: 'none' };
  };

  const pulled = Math.min(1, Math.abs(drag.y) / 400);
  const dragging = drag.x !== 0 || drag.y !== 0;
  const downloadUrl = video ? videoUrl : activeItem.url;

  return (
    <div
      className={`lightbox-shell${chromeHidden || drag.y !== 0 ? ' chrome-hidden' : ''}`}
      style={{ backgroundColor: `rgba(8, 10, 14, ${0.92 * (1 - pulled)})` }}
      role="dialog"
      aria-modal="true"
      aria-label={video ? 'Video preview' : 'Image preview'}
    >
      <div className="lightbox-top">
        <div className="lightbox-meta">
          <div style={{ fontWeight: 600, fontSize: 15, display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="lightbox-sender">{activeItem.senderName}</span>
            {gallery && (
              <span className="lightbox-counter">
                {currentIdx + 1} / {gallery.length}
              </span>
            )}
          </div>
          <div className="lightbox-file">
            {activeItem.filename} · {formatTime(activeItem.timestamp)}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
          {!video && (
            <button
              type="button"
              className="icon-btn"
              style={{ color: '#ffffff' }}
              onClick={() => toggleZoom()}
              aria-label={view.scale > 1 ? 'Zoom out' : 'Zoom in'}
              title={view.scale > 1 ? 'Reset zoom' : 'Zoom in'}
            >
              {view.scale > 1 ? <ZoomOut size={20} /> : <ZoomIn size={20} />}
            </button>
          )}
          <button
            type="button"
            className="icon-btn"
            style={{ color: '#ffffff' }}
            disabled={!downloadUrl}
            onClick={() => {
              if (!downloadUrl) return;
              triggerBlobDownload(downloadUrl, activeItem.filename);
              showToast(`Saved ${activeItem.filename}`);
            }}
            aria-label={video ? 'Download video' : 'Download image'}
          >
            <Download size={20} />
          </button>
          <button
            type="button"
            className="icon-btn"
            style={{ color: '#ffffff' }}
            onClick={() => setLightbox(null)}
            aria-label={video ? 'Close video preview' : 'Close image preview'}
          >
            <X size={22} />
          </button>
        </div>
      </div>

      <div
        ref={stageRef}
        className="lightbox-stage"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {gallery && (
          <button
            type="button"
            className="lightbox-nav-btn prev"
            onClick={() => goTo(currentIdx - 1)}
            aria-label="Previous image"
            title="Previous (←)"
          >
            <ChevronLeft size={28} />
          </button>
        )}

        {video ? (
          <LightboxVideo
            key={video.encryptedFile?.url ?? video.mxcUrl ?? video.previewUrl}
            media={video}
            poster={activeItem.url}
            onLoaded={setVideoUrl}
            style={{
              transform: `translate(${drag.x}px, ${drag.y}px)`,
              transition: settling ? 'transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1)' : 'none',
            }}
          />
        ) : (
          <img
            ref={imgRef}
            src={activeItem.url}
            alt={activeItem.caption || activeItem.filename}
            draggable={false}
            style={{
              transform: `translate(${view.x + drag.x}px, ${view.y + drag.y}px) scale(${view.scale})`,
              transition: settling ? 'transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1)' : 'none',
              cursor: view.scale > 1 ? 'grab' : 'zoom-in',
              borderRadius: view.scale > 1 || dragging ? 0 : undefined,
            }}
          />
        )}

        {gallery && (
          <button
            type="button"
            className="lightbox-nav-btn next"
            onClick={() => goTo(currentIdx + 1)}
            aria-label="Next image"
            title="Next (→)"
          >
            <ChevronRight size={28} />
          </button>
        )}

        {activeItem.caption && <div className="lightbox-caption">{activeItem.caption}</div>}
      </div>
    </div>
  );
}
