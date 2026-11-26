import { useEffect, useState } from "react";
import { getTelegramInitData } from "../telegram";

export const DEV_PRO_MODE_KEY = "subsmarket.devProMode";
export const DEV_PRO_MODE_EVENT = "subsmarket:dev-pro-mode-change";

/** Dev Pro Mode is only ever available in local Vite dev outside real Telegram. */
export function isDevProModeAvailable(): boolean {
  return import.meta.env.DEV && !getTelegramInitData();
}

/**
 * Returns whether Dev Pro Mode is active (unlimited family creation + 1-click delete).
 * Defaults to ON in interactive dev browsers and OFF under automated WebDriver tests.
 */
export function isDevProModeEnabled(): boolean {
  if (!isDevProModeAvailable() || typeof window === "undefined") {
    return false;
  }
  try {
    const stored = window.localStorage.getItem(DEV_PRO_MODE_KEY);
    if (stored === "1") return true;
    if (stored === "0") return false;
  } catch {
    // Fallback to environment default.
  }
  return !window.navigator?.webdriver;
}

export function setDevProModeEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DEV_PRO_MODE_KEY, enabled ? "1" : "0");
  } catch {
    // Ignore storage errors.
  }
  window.dispatchEvent(new CustomEvent(DEV_PRO_MODE_EVENT, { detail: enabled }));
}

export function useDevProMode() {
  const available = isDevProModeAvailable();
  const [enabled, setEnabledState] = useState<boolean>(() => isDevProModeEnabled());

  useEffect(() => {
    if (!available) return;
    const sync = () => setEnabledState(isDevProModeEnabled());
    window.addEventListener(DEV_PRO_MODE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(DEV_PRO_MODE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, [available]);

  const setEnabled = (next: boolean) => {
    if (!available) return;
    setDevProModeEnabled(next);
    setEnabledState(next);
  };

  const toggle = () => setEnabled(!enabled);

  return { available, enabled: available && enabled, setEnabled, toggle };
}
