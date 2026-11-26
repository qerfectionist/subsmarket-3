import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sileo";
import { initFrontendObservability } from "./observability";
import { App } from "./App";
import { AppErrorBoundary } from "./components/AppErrorBoundary";

initFrontendObservability();
import "@heroui/styles";
import "sileo/styles.css";
import "./styles/tokens.css";
import "./styles.css";
import "./styles/ui.css";
import "./styles/screens.css";
import "./styles/market.css";
import "./styles/ios27-layout.css";
import "./styles/ios27-category-menu.css";
import "./styles/hig-review.css";

const ios27LayoutEnabled = new URLSearchParams(window.location.search).get("ios27") !== "off";
document.documentElement.dataset.ios27Layout = ios27LayoutEnabled ? "on" : "off";
document.documentElement.dataset.higReview = new URLSearchParams(window.location.search).get("hig") === "on" ? "on" : "off";
const paletteParam = new URLSearchParams(window.location.search).get("palette");
if (paletteParam) document.documentElement.dataset.palette = paletteParam;

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 30_000
    }
  }
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AppErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <App />
        <Toaster position="top-center" theme="dark" options={{ roundness: 10 }} />
      </QueryClientProvider>
    </AppErrorBoundary>
  </StrictMode>
);
