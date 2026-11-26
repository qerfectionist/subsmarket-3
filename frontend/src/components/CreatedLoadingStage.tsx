import { useEffect, useState } from "react";
import { triggerTelegramNotification } from "../telegram";

const DEFAULT_REVEAL_MS = 1650;

/**
 * Holds the creation confirmation screen in a brief floating loading state
 * before revealing the receipt card with a success haptic tick.
 */
export function useCreatedReveal(ready: boolean, delayMs = DEFAULT_REVEAL_MS) {
  const [revealed, setRevealed] = useState(() => {
    if (typeof window === "undefined") return true;
    return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  });

  useEffect(() => {
    if (!ready || revealed) return;
    const timer = window.setTimeout(() => setRevealed(true), delayMs);
    return () => window.clearTimeout(timer);
  }, [delayMs, ready, revealed]);

  useEffect(() => {
    if (ready && revealed) {
      triggerTelegramNotification("success");
    }
  }, [ready, revealed]);

  return revealed;
}

/** Borderless floating kinetic loader rendered directly over the blurred form. */
export function CreatedLoadingStage({ label }: { label: string }) {
  return (
    <div
      className="created-loading-stage"
      role="status"
      aria-live="polite"
      data-testid="created-loading-stage"
    >
      <span className="created-loading-orb" aria-hidden="true">
        <svg className="created-loading-outer" width="56" height="56" viewBox="0 0 56 56" fill="none">
          <circle className="created-loading-track" cx="28" cy="28" r="23" strokeWidth="2.5" />
          <circle
            className="created-loading-arc"
            cx="28"
            cy="28"
            r="23"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </svg>
        <svg className="created-loading-inner" width="32" height="32" viewBox="0 0 32 32" fill="none">
          <circle
            className="created-loading-inner-arc"
            cx="16"
            cy="16"
            r="12"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      </span>
      <span className="created-loading-label">{label}</span>
    </div>
  );
}
