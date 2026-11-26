type TelegramThemeParams = {
  accent_text_color?: string;
  bg_color?: string;
  bottom_bar_bg_color?: string;
  button_color?: string;
  button_text_color?: string;
  destructive_text_color?: string;
  header_bg_color?: string;
  hint_color?: string;
  link_color?: string;
  secondary_bg_color?: string;
  section_bg_color?: string;
  section_header_text_color?: string;
  section_separator_color?: string;
  subtitle_text_color?: string;
  text_color?: string;
};

type TelegramInset = {
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
};

type TelegramBackButton = {
  show?: () => void;
  hide?: () => void;
  onClick?: (handler: () => void) => void;
  offClick?: (handler: () => void) => void;
};

type TelegramBottomButton = {
  type?: "main" | "secondary";
  text?: string;
  color?: string;
  textColor?: string;
  isVisible?: boolean;
  isActive?: boolean;
  hasShineEffect?: boolean;
  isProgressVisible?: boolean;
  setText?: (text: string) => void;
  show?: () => void;
  hide?: () => void;
  enable?: () => void;
  disable?: () => void;
  showProgress?: (leaveActive?: boolean) => void;
  hideProgress?: () => void;
  setParams?: (params: Record<string, unknown>) => void;
  onClick?: (handler: () => void) => void;
  offClick?: (handler: () => void) => void;
};

type TelegramPopupButton = {
  id?: string;
  type?: "default" | "ok" | "close" | "cancel" | "destructive";
  text?: string;
};

type TelegramHapticFeedback = {
  impactOccurred?: (style: "light" | "medium" | "heavy" | "rigid" | "soft") => void;
  notificationOccurred?: (type: "error" | "success" | "warning") => void;
  selectionChanged?: () => void;
};

type TelegramWebApp = {
  initData?: string;
  initDataUnsafe?: {
    start_param?: string;
  };
  version?: string;
  platform?: string;
  colorScheme?: "light" | "dark";
  themeParams?: TelegramThemeParams;
  viewportHeight?: number;
  viewportStableHeight?: number;
  safeAreaInset?: TelegramInset;
  contentSafeAreaInset?: TelegramInset;
  BackButton?: TelegramBackButton;
  MainButton?: TelegramBottomButton;
  SecondaryButton?: TelegramBottomButton;
  HapticFeedback?: TelegramHapticFeedback;
  ready?: () => void;
  expand?: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  setBottomBarColor?: (color: string) => void;
  disableVerticalSwipes?: () => void;
  enableVerticalSwipes?: () => void;
  enableClosingConfirmation?: () => void;
  disableClosingConfirmation?: () => void;
  showPopup?: (
    params: {
      title?: string;
      message: string;
      buttons?: TelegramPopupButton[];
    },
    callback?: (buttonId: string) => void
  ) => void;
  showAlert?: (message: string, callback?: () => void) => void;
  showConfirm?: (message: string, callback?: (ok: boolean) => void) => void;
  openTelegramLink?: (url: string) => void;
  openLink?: (url: string) => void;
  isVersionAtLeast?: (version: string) => boolean;
  onEvent?: (
    event:
      | "themeChanged"
      | "viewportChanged"
      | "safeAreaChanged"
      | "contentSafeAreaChanged"
      | "mainButtonClicked"
      | "secondaryButtonClicked",
    handler: () => void
  ) => void;
  offEvent?: (
    event:
      | "themeChanged"
      | "viewportChanged"
      | "safeAreaChanged"
      | "contentSafeAreaChanged"
      | "mainButtonClicked"
      | "secondaryButtonClicked",
    handler: () => void
  ) => void;
};

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebApp;
    };
  }
}

let activeBackHandler: (() => void) | null = null;

function webApp() {
  return window.Telegram?.WebApp;
}

function supportsWebAppVersion(version: string) {
  return webApp()?.isVersionAtLeast?.(version) ?? false;
}

function setCssVar(name: string, value: string | number | undefined) {
  if (value === undefined || value === null || value === "") {
    return;
  }
  const nextValue = typeof value === "number" ? `${value}px` : value;
  document.documentElement.style.setProperty(name, nextValue);
}

function applyTelegramTheme() {
  const app = webApp();
  const previewTheme = import.meta.env.DEV
    ? new URLSearchParams(window.location.search).get("theme")
    : null;

  // Force dark mode always, unless explicitly testing light mode in dev
  const isDark = previewTheme !== "light";

  const root = document.documentElement;
  root.classList.remove("tma-light", "tma-dark", "light", "dark");
  root.classList.add(isDark ? "tma-dark" : "tma-light", isDark ? "dark" : "light");
  root.dataset.theme = isDark ? "dark" : "light";

  const theme = app?.themeParams ?? {};
  const isTelegramDark = app?.colorScheme === "dark";

  // Only apply Telegram theme colors if Telegram matches our forced dark mode,
  // otherwise we use our own dark tokens from tokens.css
  if (isTelegramDark && isDark) {
    const themeTokens: Array<[string, keyof TelegramThemeParams]> = [
      ["--app-bg", "bg_color"],
      ["--app-surface", "section_bg_color"],
      ["--app-secondary-bg", "secondary_bg_color"],
      ["--app-text", "text_color"],
      ["--app-muted", "subtitle_text_color"],
      ["--app-placeholder", "hint_color"],
      ["--app-accent", "button_color"],
      ["--app-accent-text", "button_text_color"],
      ["--app-link", "link_color"],
      ["--app-border", "section_separator_color"],
      ["--app-header-bg", "header_bg_color"],
      ["--app-bottom-bar-bg", "bottom_bar_bg_color"],
      ["--app-section-header", "section_header_text_color"]
    ];
    for (const [token, source] of themeTokens) {
      const value = theme[source];
      if (value) setCssVar(token, value);
    }
    if (!theme.subtitle_text_color && theme.hint_color) {
      setCssVar("--app-muted", theme.hint_color);
    }
    if (!theme.link_color && theme.button_color) {
      setCssVar("--app-link", theme.button_color);
    }
    if (theme.bg_color) setCssVar("--app-surface-inset", theme.bg_color);
    if (theme.button_color) setCssVar("--app-focus", theme.button_color);
    if (theme.section_bg_color || theme.bottom_bar_bg_color) {
      const glassColor = theme.bottom_bar_bg_color ?? theme.section_bg_color;
      setCssVar("--app-glass", `color-mix(in srgb, ${glassColor} 88%, transparent)`);
    }
  }

  // The app palette owns the surfaces; Telegram follows the selected theme.
  const styles = getComputedStyle(root);
  const canvas = styles.getPropertyValue("--app-bg").trim();
  const surface = styles.getPropertyValue("--app-surface").trim();
  if (supportsWebAppVersion("6.1")) {
    app?.setHeaderColor?.(supportsWebAppVersion("6.9") ? canvas : "bg_color");
    app?.setBackgroundColor?.(canvas);
  }
  if (supportsWebAppVersion("7.10")) {
    app?.setBottomBarColor?.(surface);
  }
}

function applyTelegramViewport() {
  const app = webApp();
  const searchParams = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
  const previewPlatform = import.meta.env.DEV
    ? (searchParams?.get("platform") || window.localStorage?.getItem("subsmarket.devPlatform"))
    : null;
  const platform = previewPlatform || app?.platform || "unknown";
  document.documentElement.dataset.platform = platform;

  setCssVar("--app-viewport-height", app?.viewportHeight);
  setCssVar("--app-viewport-stable-height", app?.viewportStableHeight);

  const safe = app?.safeAreaInset ?? {};
  let safeTop = safe.top ?? 0;
  let safeBottom = safe.bottom ?? 0;
  let safeLeft = safe.left ?? 0;
  let safeRight = safe.right ?? 0;

  if (import.meta.env.DEV && !app?.safeAreaInset) {
    if (platform === "ios") {
      safeTop = 44;
      safeBottom = 34;
    } else if (platform === "android") {
      safeTop = 24;
      safeBottom = 0;
    }
  }

  setCssVar("--app-safe-area-top", safeTop);
  setCssVar("--app-safe-area-right", safeRight);
  setCssVar("--app-safe-area-bottom", safeBottom);
  setCssVar("--app-safe-area-left", safeLeft);

  const contentSafe = app?.contentSafeAreaInset ?? {};
  setCssVar("--app-content-safe-area-top", contentSafe.top ?? safeTop);
  setCssVar("--app-content-safe-area-right", contentSafe.right ?? safeRight);
  setCssVar("--app-content-safe-area-bottom", contentSafe.bottom ?? safeBottom);
  setCssVar("--app-content-safe-area-left", contentSafe.left ?? safeLeft);
}

export function getTelegramPlatform(): string {
  if (typeof window === "undefined") return "unknown";
  const searchParams = new URLSearchParams(window.location.search);
  const previewPlatform = import.meta.env.DEV
    ? (searchParams.get("platform") || window.localStorage?.getItem("subsmarket.devPlatform"))
    : null;
  return previewPlatform || webApp()?.platform || "unknown";
}

export function setDevPlatform(platform: "ios" | "android" | "tdesktop" | "default") {
  if (!import.meta.env.DEV || typeof window === "undefined") return;
  if (platform === "default") {
    window.localStorage.removeItem("subsmarket.devPlatform");
  } else {
    window.localStorage.setItem("subsmarket.devPlatform", platform);
  }
  applyTelegramViewport();
}


export function getTelegramInitData() {
  return webApp()?.initData ?? "";
}

export function getTelegramStartParam() {
  return (
    webApp()?.initDataUnsafe?.start_param ??
    new URLSearchParams(window.location.search).get("tgWebAppStartParam") ??
    ""
  );
}

export function isTelegramMiniApp() {
  return Boolean(getTelegramInitData());
}

/** The native bottom button exists inside Telegram from Bot API 6.1. */
export function canUseTelegramMainButton() {
  return isTelegramMiniApp() && Boolean(webApp()?.MainButton) && supportsWebAppVersion("6.1");
}

export function initTelegramShell() {
  const app = webApp();
  applyTelegramTheme();
  applyTelegramViewport();

  app?.ready?.();
  app?.expand?.();
  try {
    app?.disableVerticalSwipes?.();
  } catch (e) {
    // Ignore if not supported
  }

  const handleTheme = () => applyTelegramTheme();
  const handleViewport = () => applyTelegramViewport();
  let baselineHeight = Math.max(app?.viewportStableHeight || 0, window.innerHeight);
  const scrollTimers: number[] = [];
  const clearScrollTimers = () => {
    while (scrollTimers.length > 0) {
      const id = scrollTimers.pop();
      if (id !== undefined) window.clearTimeout(id);
    }
  };
  const focusableSelector =
    "input:not([type=checkbox]):not([type=radio]), textarea, [contenteditable=true]";
  const revealFocusedInput = (el: HTMLElement) => {
    const target = el.closest<HTMLElement>(".create-payout-field, .field") ?? el;
    target.scrollIntoView({ block: "center", inline: "nearest", behavior: "smooth" });
  };
  const handleKeyboard = () => {
    const viewport = window.visualViewport;
    const focused = document.activeElement;
    const editing = focused instanceof HTMLElement && focused.matches(focusableSelector);
    const viewportHeight = viewport?.height || window.innerHeight;
    const visibleHeight = Math.round(Math.min(app?.viewportHeight || window.innerHeight, viewportHeight));
    const offsetTop = Math.max(0, Math.round(viewport?.offsetTop ?? 0));
    if (!editing) {
      baselineHeight = Math.max(baselineHeight, app?.viewportStableHeight || 0, window.innerHeight);
    }
    const stableHeight = Math.max(baselineHeight, app?.viewportStableHeight || 0, window.innerHeight);
    const unzoomed = Math.abs((viewport?.scale ?? 1) - 1) < 0.08;
    const open = editing && unzoomed && stableHeight - visibleHeight > 120;
    document.documentElement.toggleAttribute("data-keyboard-open", open);
    if (open) {
      setCssVar("--app-keyboard-height", visibleHeight);
      setCssVar("--app-keyboard-offset", offsetTop);
      revealFocusedInput(focused);
    } else {
      document.documentElement.style.removeProperty("--app-keyboard-height");
      document.documentElement.style.removeProperty("--app-keyboard-offset");
    }
    return open ? focused : null;
  };
  const handleFocus = (event: FocusEvent) => {
    clearScrollTimers();
    requestAnimationFrame(() => {
      const focused = handleKeyboard();
      if (event.type === "focusin" && focused) {
        revealFocusedInput(focused);
        for (const delay of [160, 320]) {
          scrollTimers.push(
            window.setTimeout(() => {
              const active = document.activeElement;
              if (active instanceof HTMLElement && active.matches(focusableSelector)) {
                handleKeyboard();
                revealFocusedInput(active);
              }
            }, delay)
          );
        }
      }
    });
  };
  window.visualViewport?.addEventListener("resize", handleKeyboard);
  window.visualViewport?.addEventListener("scroll", handleKeyboard);
  document.addEventListener("focusin", handleFocus);
  document.addEventListener("focusout", handleFocus);
  app?.onEvent?.("viewportChanged", handleKeyboard);
  app?.onEvent?.("themeChanged", handleTheme);
  app?.onEvent?.("viewportChanged", handleViewport);
  app?.onEvent?.("safeAreaChanged", handleViewport);
  app?.onEvent?.("contentSafeAreaChanged", handleViewport);

  return () => {
    clearScrollTimers();
    window.visualViewport?.removeEventListener("resize", handleKeyboard);
    window.visualViewport?.removeEventListener("scroll", handleKeyboard);
    document.removeEventListener("focusin", handleFocus);
    document.removeEventListener("focusout", handleFocus);
    app?.offEvent?.("viewportChanged", handleKeyboard);
    document.documentElement.removeAttribute("data-keyboard-open");
    document.documentElement.style.removeProperty("--app-keyboard-height");
    document.documentElement.style.removeProperty("--app-keyboard-offset");
    app?.offEvent?.("themeChanged", handleTheme);
    app?.offEvent?.("viewportChanged", handleViewport);
    app?.offEvent?.("safeAreaChanged", handleViewport);
    app?.offEvent?.("contentSafeAreaChanged", handleViewport);
    try {
      app?.enableVerticalSwipes?.();
    } catch (e) {
      // Ignore
    }
    if (supportsWebAppVersion("6.2")) {
      app?.disableClosingConfirmation?.();
    }
  };
}

export function setTelegramBackButton(visible: boolean, handler: () => void) {
  const backButton = webApp()?.BackButton;
  if (!backButton || !supportsWebAppVersion("6.1")) {
    return () => {};
  }

  if (activeBackHandler) {
    backButton.offClick?.(activeBackHandler);
    activeBackHandler = null;
  }

  if (!visible) {
    backButton.hide?.();
    return () => {};
  }

  activeBackHandler = handler;
  backButton.onClick?.(handler);
  backButton.show?.();

  return () => {
    backButton.offClick?.(handler);
    if (activeBackHandler === handler) {
      activeBackHandler = null;
    }
  };
}

export function triggerTelegramSelection() {
  if (!supportsWebAppVersion("6.1")) {
    return;
  }
  webApp()?.HapticFeedback?.selectionChanged?.();
}

export function triggerTelegramNotification(
  type: "error" | "success" | "warning"
) {
  if (!supportsWebAppVersion("6.1")) {
    return;
  }
  webApp()?.HapticFeedback?.notificationOccurred?.(type);
}

export function triggerTelegramImpact(
  style: "light" | "medium" | "heavy" | "rigid" | "soft" = "light"
) {
  if (!supportsWebAppVersion("6.1")) {
    return;
  }
  webApp()?.HapticFeedback?.impactOccurred?.(style);
}

export function openTelegramUser(username: string, text?: string) {
  // [DEV-TEST] Временно отключен переход в Telegram для тестирования
  console.info("[Dev Test Mode] openTelegramUser suppressed:", { username, text });
}

/** Opens a t.me link inside Telegram, or a new tab in the browser. */
export function openTelegramLink(url: string) {
  if (typeof window !== "undefined" && window.navigator?.webdriver) {
    return;
  }
  if (webApp()?.openTelegramLink) {
    webApp()?.openTelegramLink?.(url);
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

/** Opens a link outside Telegram, for example WhatsApp. */
export function openExternalLink(url: string) {
  if (typeof window !== "undefined" && window.navigator?.webdriver) {
    return;
  }
  if (webApp()?.openLink) {
    webApp()?.openLink?.(url);
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

export function openTelegramMiniApp() {
  const url =
    import.meta.env.VITE_TELEGRAM_MINI_APP_LINK ??
    "https://t.me/subscription_market_bot";
  if (webApp()?.openTelegramLink) {
    webApp()?.openTelegramLink?.(url);
    return;
  }
  window.location.assign(url);
}

export function showTelegramAlert(message: string): Promise<void> {
  return new Promise((resolve) => {
    const app = webApp();
    if (!app?.showAlert || !supportsWebAppVersion("6.2")) {
      window.alert(message);
      resolve();
      return;
    }
    app.showAlert(message, () => resolve());
  });
}

export function showTelegramConfirm(message: string): Promise<boolean> {
  return new Promise((resolve) => {
    const app = webApp();
    if (!app?.showConfirm || !supportsWebAppVersion("6.2")) {
      resolve(window.confirm(message));
      return;
    }
    app.showConfirm(message, (ok) => resolve(ok));
  });
}

export function showTelegramPopup(params: {
  title?: string;
  message: string;
  buttons?: TelegramPopupButton[];
}): Promise<string> {
  return new Promise((resolve) => {
    const app = webApp();
    if (!app?.showPopup || !supportsWebAppVersion("6.2")) {
      const ok = window.confirm(params.message);
      resolve(ok ? "ok" : "cancel");
      return;
    }
    app.showPopup(params, (buttonId) => resolve(buttonId));
  });
}

export function setTelegramClosingConfirmation(enabled: boolean) {
  const app = webApp();
  if (!supportsWebAppVersion("6.2")) {
    return;
  }
  if (enabled) {
    app?.enableClosingConfirmation?.();
  } else {
    app?.disableClosingConfirmation?.();
  }
}

let activeMainButtonHandler: (() => void) | null = null;

export function setTelegramMainButton(
  text: string,
  handler: () => void,
  options?: {
    color?: string;
    textColor?: string;
    shineEffect?: boolean;
    progress?: boolean;
    disabled?: boolean;
  }
) {
  const button = webApp()?.MainButton;
  if (!button || !supportsWebAppVersion("6.1")) {
    return () => {};
  }

  if (activeMainButtonHandler) {
    button.offClick?.(activeMainButtonHandler);
    activeMainButtonHandler = null;
  }

  button.setText?.(text);
  const colors = getComputedStyle(document.documentElement);
  button.setParams?.({
    color: options?.color ?? colors.getPropertyValue("--app-accent").trim(),
    text_color: options?.textColor ?? colors.getPropertyValue("--app-accent-text").trim()
  });
  if (options?.color) {
    button.setParams?.({ color: options.color });
  }
  if (options?.textColor) {
    button.setParams?.({ text_color: options.textColor });
  }
  if (options?.shineEffect !== undefined) {
    button.setParams?.({ has_shine_effect: options.shineEffect });
  }
  if (options?.progress) {
    button.showProgress?.(options.disabled !== false);
  } else {
    button.hideProgress?.();
  }
  if (options?.disabled) {
    button.disable?.();
  } else {
    button.enable?.();
  }

  activeMainButtonHandler = handler;
  button.onClick?.(handler);
  button.show?.();

  return () => {
    button.offClick?.(handler);
    if (activeMainButtonHandler === handler) {
      activeMainButtonHandler = null;
    }
  };
}

export function hideTelegramMainButton() {
  const button = webApp()?.MainButton;
  if (!button || !supportsWebAppVersion("6.1")) {
    return;
  }
  if (activeMainButtonHandler) {
    button.offClick?.(activeMainButtonHandler);
    activeMainButtonHandler = null;
  }
  button.hideProgress?.();
  button.hide?.();
}

export function setTelegramMainButtonProgress(visible: boolean) {
  const button = webApp()?.MainButton;
  if (!button || !supportsWebAppVersion("6.1")) {
    return;
  }
  if (visible) {
    button.showProgress?.(false);
  } else {
    button.hideProgress?.();
  }
}
