import { useCallback, useEffect, useState } from "react";

/**
 * Universal hook for notification / event indicators.
 * Rule: indicator only appears if there is an unread event.
 * Once opened / seen, it turns off immediately and remains off
 * until a new event with a newer signature arrives.
 */
export function useEventIndicator(
  storageKey: string,
  latestSignature: string | null | undefined
) {
  const [hasUnread, setHasUnread] = useState(() => {
    if (!latestSignature) return false;
    try {
      const seen =
        typeof window !== "undefined"
          ? window.localStorage.getItem(storageKey)
          : null;
      return seen !== latestSignature;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!latestSignature) {
      setHasUnread(false);
      return;
    }
    try {
      const seen =
        typeof window !== "undefined"
          ? window.localStorage.getItem(storageKey)
          : null;
      setHasUnread(seen !== latestSignature);
    } catch {
      setHasUnread(false);
    }
  }, [storageKey, latestSignature]);

  const markSeen = useCallback(() => {
    if (!latestSignature) return;
    try {
      if (typeof window !== "undefined") {
        window.localStorage.setItem(storageKey, latestSignature);
      }
    } catch {
      // ignore storage errors
    }
    setHasUnread(false);
  }, [storageKey, latestSignature]);

  return { hasUnread, markSeen };
}
