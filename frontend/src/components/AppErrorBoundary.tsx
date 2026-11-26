import type { ReactNode } from "react";
import * as Sentry from "@sentry/react";
import { SystemSymbol } from "./SystemSymbol";

function CrashFallback({ resetError }: { resetError: () => void }) {
  return (
    <div
      role="alert"
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        minHeight: "100vh",
        padding: "24px 20px",
        background: "var(--app-bg, #08080a)",
        color: "var(--app-text, #ffffff)",
        fontFamily: "var(--app-font-family, -apple-system, BlinkMacSystemFont, \"SF Pro Display\", \"SF Pro Text\", \"SF Pro\", system-ui, sans-serif)",
        textAlign: "center",
        boxSizing: "border-box"
      }}
    >
      <div
        style={{
          width: 56,
          height: 56,
          borderRadius: "50%",
          background: "rgba(255, 69, 58, 0.12)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          marginBottom: 16,
          color: "var(--app-raspberry, #ff453a)"
        }}
      >
        <SystemSymbol name="exclamationmark.circle" size={28} />
      </div>

      <h1
        style={{
          fontSize: "var(--app-size-section, 1.375rem)",
          fontWeight: 600,
          margin: "0 0 8px 0",
          letterSpacing: "-0.01em"
        }}
      >
        Что-то пошло не так
      </h1>

      <p
        style={{
          fontSize: "var(--app-size-caption, 0.9375rem)",
          color: "var(--app-muted, #8e8e93)",
          lineHeight: 1.45,
          maxWidth: 280,
          margin: "0 0 24px 0"
        }}
      >
        Произошла непредвиденная ошибка интерфейса. Мы уже зафиксировали отчёт.
      </p>

      <button
        type="button"
        onClick={() => {
          resetError();
          window.location.reload();
        }}
        style={{
          height: 48,
          minWidth: 160,
          padding: "0 24px",
          borderRadius: 14,
          background: "var(--app-accent, #ffffff)",
          color: "#000000",
          fontSize: "var(--app-size-caption, 0.9375rem)",
          fontWeight: 600,
          border: "none",
          cursor: "pointer",
          touchAction: "manipulation"
        }}
      >
        Перезагрузить
      </button>
    </div>
  );
}

export function AppErrorBoundary({ children }: { children: ReactNode }) {
  return (
    <Sentry.ErrorBoundary fallback={({ resetError }) => <CrashFallback resetError={resetError} />}>
      {children}
    </Sentry.ErrorBoundary>
  );
}
