/**
 * Lightweight standalone screen shown in production when opened outside Telegram WebApp.
 * Keeps styles inline so heavy UI/app chunks are never loaded for casual browsers or scrapers.
 */
export function TelegramOnlyGate() {
  const miniAppUrl =
    import.meta.env.VITE_TELEGRAM_MINI_APP_LINK ?? "https://t.me/subscription_market_bot";

  return (
    <main
      style={{
        minHeight: "100dvh",
        background: "#08080a",
        color: "#ffffff",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px",
        boxSizing: "border-box",
        fontFamily:
          '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", system-ui, sans-serif'
      }}
    >
      <section
        style={{
          width: "100%",
          maxWidth: "360px",
          background: "#1c1c1e",
          borderRadius: "20px",
          padding: "24px 20px",
          boxSizing: "border-box",
          display: "flex",
          flexDirection: "column",
          gap: "12px",
          textAlign: "center"
        }}
      >
        <h1 style={{ margin: 0, fontSize: "20px", fontWeight: 600, lineHeight: 1.25 }}>
          SubsMarket работает в Telegram
        </h1>
        <p style={{ margin: 0, fontSize: "14px", lineHeight: 1.45, color: "#8e8e93" }}>
          Откройте мини-приложение через официального бота, чтобы просматривать предложения и управлять семьями.
        </p>
        <a
          href={miniAppUrl}
          rel="noopener noreferrer"
          style={{
            marginTop: "6px",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            height: "46px",
            borderRadius: "999px",
            background: "#ffffff",
            color: "#08080a",
            fontSize: "15px",
            fontWeight: 600,
            textDecoration: "none"
          }}
        >
          Открыть в Telegram
        </a>
      </section>
    </main>
  );
}