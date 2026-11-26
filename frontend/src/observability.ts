import * as Sentry from "@sentry/react";

/**
 * Initializes client-side error tracking and session replays.
 * Activates only when VITE_SENTRY_DSN is configured.
 */
export function initFrontendObservability(): void {
  const dsn = import.meta.env.VITE_SENTRY_DSN as string | undefined;
  if (!dsn) {
    return;
  }

  Sentry.init({
    dsn,
    integrations: [
      Sentry.browserTracingIntegration(),
      Sentry.replayIntegration({
        maskAllText: true,
        blockAllMedia: true
      })
    ],
    tracesSampleRate: 0.2,
    replaysSessionSampleRate: 0.1,
    replaysOnErrorSampleRate: 1.0,
    environment: import.meta.env.MODE || "development",
    beforeSend(event) {
      if (event.request?.url) {
        event.request.url = event.request.url.replace(/#tgWebAppData=[^&]*/g, "#tgWebAppData=[FILTERED]");
      }
      return event;
    },
    beforeBreadcrumb(breadcrumb) {
      if (breadcrumb.data?.url && typeof breadcrumb.data.url === "string") {
        breadcrumb.data.url = breadcrumb.data.url.replace(/#tgWebAppData=[^&]*/g, "#tgWebAppData=[FILTERED]");
      }
      return breadcrumb;
    }
  });
}
