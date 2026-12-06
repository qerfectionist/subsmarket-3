import { useCallback, useEffect, useState } from "react";
import { createPendingFamilyChat, getPendingFamilyChat } from "../../api/families";
import { formatError } from "../../format";
import { openTelegramLink, triggerTelegramImpact } from "../../telegram";
import type { PendingFamilyChat } from "../../types";
import { SystemSymbol } from "../SystemSymbol";

/**
 * Inline Telegram group pre-connect control rendered on Step 3 «Выплата»
 * so owners can link the family group before submitting «Создать семью».
 */
export function CreatePayoutTelegramConnect({
  token,
  onTokenChange,
  onConnectedChange
}: {
  token: string | null | undefined;
  onTokenChange: (token: string) => void;
  onConnectedChange?: (connected: boolean) => void;
}) {
  const [chat, setChat] = useState<PendingFamilyChat | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeToken = chat?.token ?? token ?? null;
  const connected = chat?.status === "connected";

  useEffect(() => {
    onConnectedChange?.(connected);
  }, [connected, onConnectedChange]);

  const refreshStatus = useCallback(async (targetToken: string) => {
    try {
      const next = await getPendingFamilyChat(targetToken);
      setChat(next);
      setError(null);
    } catch {
      // Ignore transient poll errors; user can re-tap to recreate if expired.
    }
  }, []);

  useEffect(() => {
    if (!activeToken || connected) return;
    void refreshStatus(activeToken);
    const interval = window.setInterval(() => {
      if (document.visibilityState === "hidden") return;
      void refreshStatus(activeToken);
    }, 3000);
    const onResume = () => {
      if (document.visibilityState === "hidden") return;
      void refreshStatus(activeToken);
    };
    window.addEventListener("focus", onResume);
    document.addEventListener("visibilitychange", onResume);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onResume);
      document.removeEventListener("visibilitychange", onResume);
    };
  }, [activeToken, connected, refreshStatus]);

  async function handleConnect() {
    if (loading || connected) return;
    triggerTelegramImpact("light");
    if (chat?.connect_url) {
      openTelegramLink(chat.connect_url);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const created = await createPendingFamilyChat();
      setChat(created);
      onTokenChange(created.token);
      if (created.status !== "connected") {
        openTelegramLink(created.connect_url);
      }
    } catch (caught) {
      setError(formatError(caught));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="create-payout-tg-wrap">
      <button
        type="button"
        className={`create-payout-summary-card create-payout-tg-card${connected ? " is-connected" : ""}`}
        data-testid={connected ? "create-payout-telegram-connected" : "create-payout-connect-telegram"}
        disabled={loading}
        onClick={() => void handleConnect()}
      >
        <span className="create-payout-summary-lead">
          <span
            className={`create-payout-tg-tile${connected ? " is-connected" : ""}`}
            aria-hidden="true"
          >
            <SystemSymbol name={connected ? "checkmark" : "paperplane"} size={17} />
          </span>
          <span className="create-payout-summary-copy">
            <span className="create-payout-summary-title">
              {connected
                ? "Группа подключена"
                : activeToken
                  ? "Ждём бота в группе…"
                  : "Создать группу в Telegram"}
            </span>
            <span className="create-payout-summary-sub">
              {connected
                ? "Привяжется к семье сразу"
                : activeToken
                  ? "Создайте группу в Telegram"
                  : "Бот сам выдаст ссылку"}
            </span>
          </span>
        </span>
        {connected ? (
          <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true">
            <circle cx="4" cy="4" r="4" fill="var(--app-success, #30d158)" />
          </svg>
        ) : (
          <span className="create-payout-summary-action">
            {loading ? "…" : activeToken ? "Открыть" : "Создать"}
          </span>
        )}
      </button>
      {error ? (
        <small className="create-payout-note field-error" role="alert">
          {error}
        </small>
      ) : null}
    </div>
  );
}
