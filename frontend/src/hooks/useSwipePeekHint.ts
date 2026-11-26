import { useCallback, useEffect, useRef, type RefObject } from "react";

export type SwipeHintKey =
  | "draft-delete"
  | "payment-calendar"
  | "archive-calendar"
  | "create-service-pager"
  | "market-banners"
  | "my-scope-pager"
  | "actions-scope-pager"
  | "catalog-swipe-pager";

type HintRecord = {
  shown: number;
  used: boolean;
};

const STORAGE_PREFIX = "subsmarket:swipe-hint:v1:";
/** Prevent two unrelated peek animations from firing back-to-back across screens. */
const GLOBAL_COOLDOWN_MS = 2500;

const sessionShownKeys = new Set<SwipeHintKey>();
let lastGlobalHintAt = 0;

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const easeInOutSine = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2;

function isReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
  );
}

function readHintRecord(key: SwipeHintKey): HintRecord {
  if (typeof window === "undefined") return { shown: 0, used: false };
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${key}`);
    if (!raw) return { shown: 0, used: false };
    const parsed = JSON.parse(raw) as Partial<HintRecord>;
    return {
      shown: typeof parsed.shown === "number" && parsed.shown > 0 ? parsed.shown : 0,
      used: Boolean(parsed.used)
    };
  } catch {
    return { shown: 0, used: false };
  }
}

function writeHintRecord(key: SwipeHintKey, record: HintRecord) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(record));
  } catch {
    // Storage failures in restricted WebViews must never break gestures.
  }
}

function isElementVisible(element: HTMLElement | null | undefined): boolean {
  if (!element) return false;
  if (element.closest("[aria-hidden='true'], [inert]")) return false;
  return element.getClientRects().length > 0;
}

/**
 * Check whether an idle swipe peek hint should still be shown.
 * Retires forever once the user performs that swipe, and caps total nudges.
 */
export function canShowSwipeHint(key: SwipeHintKey, maxShows = 2): boolean {
  if (sessionShownKeys.has(key) || isReducedMotion()) return false;
  const record = readHintRecord(key);
  return !record.used && record.shown < maxShows;
}

/** Record that a peek hint actually played so it stops repeating in this session. */
export function recordSwipeHintShown(key: SwipeHintKey) {
  sessionShownKeys.add(key);
  lastGlobalHintAt = Date.now();
  const prev = readHintRecord(key);
  writeHintRecord(key, { shown: prev.shown + 1, used: prev.used });
}

/** Mark the gesture as discovered so automatic peek hints never appear again. */
export function recordSwipeHintUsed(key: SwipeHintKey) {
  sessionShownKeys.add(key);
  const prev = readHintRecord(key);
  if (prev.used) return;
  writeHintRecord(key, { shown: prev.shown, used: true });
}

/**
 * Smooth normalized peek curve: ease out to peak edge reveal, brief calm hold,
 * then velvet return to resting index. Returns a cancel function.
 */
export function animatePositionPeek({
  durationMs = 1280,
  peak,
  direction = 1,
  onProgress,
  onDone
}: {
  durationMs?: number;
  peak: number;
  direction?: 1 | -1;
  onProgress: (deltaPosition: number) => void;
  onDone: () => void;
}): () => void {
  let frameId: number | null = null;
  let cancelled = false;
  const startedAt = performance.now();

  const tick = (now: number) => {
    if (cancelled) return;
    const progress = Math.min(Math.max((now - startedAt) / durationMs, 0), 1);
    let factor = 0;
    if (progress < 0.36) {
      factor = easeOutCubic(progress / 0.36);
    } else if (progress < 0.54) {
      factor = 1;
    } else {
      factor = 1 - easeInOutSine((progress - 0.54) / 0.46);
    }
    onProgress(direction * peak * factor);

    if (progress >= 1) {
      frameId = null;
      onDone();
      return;
    }
    frameId = window.requestAnimationFrame(tick);
  };

  frameId = window.requestAnimationFrame(tick);
  return () => {
    cancelled = true;
    if (frameId !== null) {
      window.cancelAnimationFrame(frameId);
      frameId = null;
    }
  };
}

/** Smooth WAAPI horizontal peek helper for DOM-translated tracks (e.g. calendars). */
export function peekTransformTrack(
  element: HTMLElement,
  restTransform: string,
  peekTransform: string,
  duration = 1280
): Animation {
  return element.animate(
    [
      { transform: restTransform, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      { transform: peekTransform, offset: 0.36 },
      { transform: peekTransform, offset: 0.54, easing: "ease-in-out" },
      { transform: restTransform }
    ],
    { duration }
  );
}

/**
 * Schedule an idle swipe peek hint when an interactive container rests unseen.
 * Automatically aborts on reduced motion, hidden ancestors, user touch, or discovery.
 */
export function useSwipePeekSchedule({
  key,
  enabled,
  elementRef,
  delayMs = 2800,
  maxShows = 2,
  onPeek
}: {
  key: SwipeHintKey;
  enabled: boolean;
  elementRef: RefObject<HTMLElement | null>;
  delayMs?: number;
  maxShows?: number;
  /** Return `false` if the element is not ready to animate; return a cleanup fn if running. */
  onPeek: () => false | void | (() => void);
}) {
  const onPeekRef = useRef(onPeek);
  onPeekRef.current = onPeek;
  const timerRef = useRef<number | null>(null);
  const stopPeekRef = useRef<(() => void) | null>(null);

  const cancelPeek = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (stopPeekRef.current) {
      stopPeekRef.current();
      stopPeekRef.current = null;
    }
  }, []);

  const markUsed = useCallback(() => {
    cancelPeek();
    recordSwipeHintUsed(key);
  }, [cancelPeek, key]);

  useEffect(() => {
    cancelPeek();
    if (!enabled || !canShowSwipeHint(key, maxShows)) return;

    const schedule = (waitMs: number) => {
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        if (!canShowSwipeHint(key, maxShows)) return;
        if (document.visibilityState === "hidden") return;
        if (!isElementVisible(elementRef.current)) return;

        const sinceLast = Date.now() - lastGlobalHintAt;
        if (lastGlobalHintAt > 0 && sinceLast < GLOBAL_COOLDOWN_MS) {
          schedule(GLOBAL_COOLDOWN_MS - sinceLast);
          return;
        }

        const result = onPeekRef.current();
        if (result === false) return;
        recordSwipeHintShown(key);
        if (typeof result === "function") {
          stopPeekRef.current = result;
        }
      }, waitMs);
    };

    schedule(delayMs);
    return cancelPeek;
  }, [cancelPeek, delayMs, elementRef, enabled, key, maxShows]);

  return { cancelPeek, markUsed };
}
