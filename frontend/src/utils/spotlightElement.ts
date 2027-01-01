import { triggerTelegramImpact } from "../telegram";

export type SpotlightTone = "default" | "warning" | "success" | "danger" | "raspberry" | "telegram";

const activeTimers = new WeakMap<HTMLElement, number>();

/**
 * Scrolls an incomplete/blocking control smoothly into view and plays the
 * 3-second banner edge-glow pulse (`.is-banner-focused`) on it.
 * Safe to call repeatedly: restarts the animation cleanly on each tap.
 */
export function spotlightElement(
  element: HTMLElement | null | undefined,
  options?: {
    tone?: SpotlightTone;
    focusTarget?: HTMLElement | null;
    durationMs?: number;
  }
) {
  if (!element) return;
  const { tone = "warning", focusTarget = null, durationMs = 3150 } = options ?? {};

  triggerTelegramImpact("medium");
  element.scrollIntoView({ behavior: "smooth", block: "center" });

  const prevTimer = activeTimers.get(element);
  if (prevTimer !== undefined) {
    window.clearTimeout(prevTimer);
  }

  element.classList.remove("is-banner-focused");
  // Force reflow so repeated taps replay the 3s glow animation cleanly.
  void element.offsetWidth;

  if (tone === "default") {
    delete element.dataset.highlightTone;
  } else {
    element.dataset.highlightTone = tone;
  }
  element.classList.add("is-banner-focused");

  if (focusTarget && typeof focusTarget.focus === "function") {
    window.setTimeout(() => {
      try {
        focusTarget.focus({ preventScroll: true });
      } catch {
        focusTarget.focus();
      }
    }, 180);
  }

  const timer = window.setTimeout(() => {
    element.classList.remove("is-banner-focused");
    delete element.dataset.highlightTone;
    activeTimers.delete(element);
  }, durationMs);
  activeTimers.set(element, timer);
}
