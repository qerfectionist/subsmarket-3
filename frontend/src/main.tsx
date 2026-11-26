import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import { TelegramOnlyGate } from "./components/TelegramOnlyGate";

const hasTelegramInitData = Boolean(
  (window as Window & { Telegram?: { WebApp?: { initData?: string } } }).Telegram?.WebApp
    ?.initData
);
const canBootApp = import.meta.env.DEV || hasTelegramInitData;
const AppBootstrap = lazy(() => import("./AppBootstrap"));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {canBootApp ? (
      <Suspense fallback={null}>
        <AppBootstrap />
      </Suspense>
    ) : (
      <TelegramOnlyGate />
    )}
  </StrictMode>
);
