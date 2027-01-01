import { useEffect, useRef, useState } from "react";
import { DEV_TELEGRAM_USERS, type DevTelegramUser } from "../api";
import { triggerTelegramSelection } from "../telegram";
import { useDevProMode } from "../utils/devProMode";
import "../styles/dev-pro-mode.css";

export function ViewportMetrics({
  devUser = null,
  onSwitchDevUser,
  onOpenProScreen,
  isProScreenOpen = false
}: {
  devUser?: DevTelegramUser | null;
  onSwitchDevUser?: (userId: string) => void;
  onOpenProScreen?: () => void;
  isProScreenOpen?: boolean;
}) {
  const [size, setSize] = useState({ width: window.innerWidth, height: window.innerHeight });
  const [menuOpen, setMenuOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement | null>(null);
  const proMode = useDevProMode();
  const showDevControls =
    proMode.available &&
    typeof window !== "undefined" &&
    !window.navigator?.webdriver;

  useEffect(() => {
    const update = () => {
      const viewport = window.visualViewport;
      setSize({
        width: Math.round(viewport?.width ?? window.innerWidth),
        height: Math.round(viewport?.height ?? window.innerHeight)
      });
    };
    update();
    window.addEventListener("resize", update);
    window.visualViewport?.addEventListener("resize", update);
    return () => {
      window.removeEventListener("resize", update);
      window.visualViewport?.removeEventListener("resize", update);
    };
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  return (
    <div className="viewport-metrics-bar">
      {showDevControls && devUser && onSwitchDevUser ? (
        <div className="dev-account-picker" ref={pickerRef}>
          <button
            type="button"
            className="dev-account-pill"
            data-open={menuOpen}
            data-testid="dev-account-switch-pill"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            title={`Текущий аккаунт: ${devUser.firstName} (@${devUser.username})`}
            onClick={() => {
              triggerTelegramSelection();
              setMenuOpen((prev) => !prev);
            }}
          >
            <span className="dev-account-pill-dot" aria-hidden="true" />
            <span className="dev-account-pill-name">{devUser.label}</span>
            <span className="dev-account-pill-caret" aria-hidden="true">▾</span>
          </button>

          {menuOpen ? (
            <div className="dev-account-menu" role="menu" aria-label="Выбор dev-аккаунта">
              {DEV_TELEGRAM_USERS.map((item) => {
                const isActive = item.id === devUser.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isActive}
                    className={`dev-account-option${isActive ? " is-active" : ""}`}
                    data-testid={`dev-account-option-${item.id}`}
                    onClick={() => {
                      triggerTelegramSelection();
                      setMenuOpen(false);
                      if (!isActive) onSwitchDevUser(String(item.id));
                    }}
                  >
                    <span className="dev-account-option-main">
                      <span className="dev-account-option-dot" aria-hidden="true" />
                      <span className="dev-account-option-copy">
                        <strong>{item.firstName}</strong>
                        <small>@{item.username}</small>
                      </span>
                    </span>
                    <span className="dev-account-option-tag">{item.label}</span>
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}

      {showDevControls && onOpenProScreen ? (
        <button
          type="button"
          className="dev-pro-pill"
          data-active={isProScreenOpen}
          data-testid="dev-pro-screen-pill"
          title="Открыть предпросмотр экрана SubsMarket PRO (только в dev)"
          onClick={() => {
            triggerTelegramSelection();
            onOpenProScreen();
          }}
        >
          <span>PRO UI</span>
        </button>
      ) : null}
      {showDevControls ? (
        <button
          type="button"
          className="dev-pro-pill"
          data-active={proMode.enabled}
          data-testid="dev-pro-pill"
          title={
            proMode.enabled
              ? "Dev Pro Mode активен: безлимит семей и удаление за 1 клик (нажмите чтобы выключить)"
              : "Включить Dev Pro Mode"
          }
          onClick={() => {
            triggerTelegramSelection();
            proMode.toggle();
          }}
        >
          <span className="dev-pro-pill-dot" aria-hidden="true" />
          <span>PRO</span>
        </button>
      ) : null}
      {import.meta.env.DEV ? (
        <div
          className="viewport-metrics"
          aria-label={`Размер viewport ${size.width} на ${size.height}`}
        >
          {size.width} × {size.height}
        </div>
      ) : null}
    </div>
  );
}
