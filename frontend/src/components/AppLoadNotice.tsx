import { Button as AppButton } from "./ui";
import { Shell } from "./layout";
import { SystemSymbol } from "./SystemSymbol";
import { AppSkeleton } from "./skeleton";
import { formatError } from "../format";
import { openTelegramMiniApp } from "../telegram";
import type { MeResponse } from "../types";

export function AppLoadNotice({
  loadState,
  me,
  meError,
  onRefreshProfile,
  onRetry
}: {
  loadState: "loading" | "username-required" | "error";
  me?: MeResponse | null;
  meError: unknown;
  onRefreshProfile: () => void;
  onRetry: () => void;
}) {
  if (loadState === "loading") {
    return <AppSkeleton label="Загружаем SubsMarket..." />;
  }

  if (loadState === "username-required") {
    return (
      <Shell title="Нужен Telegram username">
        <section className="app-notice-card">
          <div className="app-notice-head">
            <span className="app-notice-icon" aria-hidden="true">
              <SystemSymbol name="person.crop.circle" size={22} />
            </span>
            <p className="app-notice-message">
              {me?.message ?? "Укажите username в настройках Telegram, чтобы пользоваться сервисом."}
            </p>
          </div>
          <ol className="app-notice-steps">
            <li>Откройте настройки Telegram.</li>
            <li>Создайте username.</li>
            <li>Вернитесь в SubsMarket и обновите профиль.</li>
          </ol>
          <AppButton type="button" fullWidth onClick={onRefreshProfile}>
            <SystemSymbol name="checkmark.circle" size={16} />
            <span>Я создал username</span>
          </AppButton>
        </section>
      </Shell>
    );
  }

  const loadErrorMessage = formatError(meError);
  const requiresTelegram = loadErrorMessage.includes("Telegram Mini App");
  return (
    <Shell title="Backend недоступен">
      <section className="app-notice-card">
        <div className="app-notice-head">
          <span className="app-notice-icon is-error" aria-hidden="true">
            <SystemSymbol name="exclamationmark.circle" size={22} />
          </span>
          <p className="app-notice-message">{loadErrorMessage}</p>
        </div>
        <div className="app-notice-actions">
          {requiresTelegram && (
            <AppButton type="button" variant="telegram" fullWidth onClick={openTelegramMiniApp}>
              <SystemSymbol name="paperplane" size={16} />
              <span>Открыть в Telegram</span>
            </AppButton>
          )}
          <AppButton
            type="button"
            fullWidth
            variant={requiresTelegram ? "secondary" : "primary"}
            onClick={onRetry}
          >
            <SystemSymbol name="repeat" size={16} />
            <span>Повторить</span>
          </AppButton>
        </div>
      </section>
    </Shell>
  );
}
