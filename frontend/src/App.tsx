import { useEffect, useState } from "react";
import { Agentation } from "agentation";
import { useQueryClient } from "@tanstack/react-query";

import {
  type DevTelegramUser,
  DEV_TELEGRAM_USERS,
  getActiveDevTelegramUser,
  isDevUserSwitchVisible,
  setActiveDevTelegramUser
} from "./api";
import { BottomNav, DevUserSwitch, Shell } from "./components/layout";
import { DevCardsConstructorModal } from "./components/dev/DevCardsConstructorModal";
import { AppLoadNotice } from "./components/AppLoadNotice";
import { ViewportMetrics } from "./components/ViewportMetrics";
import { useRefreshTelegramProfile } from "./hooks/useApi";
import { useAppQueries } from "./hooks/useAppQueries";
import { useAppScrollCapture } from "./hooks/useAppScrollCapture";
import { useDevCardsModal } from "./hooks/useDevCardsModal";
import { useTouchScrollLock } from "./hooks/useTouchScrollLock";
import { useFamilyActionHandlers } from "./hooks/useFamilyActionHandlers";
import { useAppNavigation } from "./hooks/useAppNavigation";
import { useCreateFlow } from "./hooks/useCreateFlow";
import { AppRouter } from "./components/AppRouter";

export function App() {
  const queryClient = useQueryClient();
  const [devUser, setDevUser] = useState<DevTelegramUser | null>(getActiveDevTelegramUser());
  const { isDevCardsModalOpen, setIsDevCardsModalOpen } = useDevCardsModal();
  useAppScrollCapture();
  useTouchScrollLock();

  const handlers = useFamilyActionHandlers();
  const { busy, setBusy, error, setError, setOwnerDetails, setRequisites, loadOwnerDetails } = handlers;

  const nav = useAppNavigation({
    loadState: "ready",
    setBusy,
    setError
  });

  const queries = useAppQueries(nav.tab, nav.familyType, nav.selectedFamilyId);

  const createFlow = useCreateFlow({
    user: queries.user ?? null,
    tab: nav.tab,
    familyType: nav.familyType,
    setFamilyType: nav.setFamilyType,
    setTab: nav.setTab,
    services: queries.services,
    typedServices: queries.typedServices,
    createBackTab: nav.createBackTab,
    setMyProductScope: nav.setMyProductScope,
    setCreatedFamilyId: nav.setCreatedFamilyId,
    busy,
    runMutation: handlers.runMutation
  });

  const refreshProfileMutation = useRefreshTelegramProfile();

  useEffect(() => {
    if (nav.tab === "family" && nav.selectedFamilyId && queries.selectedFamilyView?.my_membership?.role === "owner") {
      void loadOwnerDetails(nav.selectedFamilyId);
    }
  }, [nav.tab, nav.selectedFamilyId, queries.selectedFamilyView?.my_membership?.role, loadOwnerDetails]);

  async function switchDevUser(nextUserId: string) {
    const nextUser = DEV_TELEGRAM_USERS.find((u) => u.id === Number(nextUserId));
    if (!nextUser) return;
    setActiveDevTelegramUser(nextUser);
    setDevUser(nextUser);
    setOwnerDetails({});
    setRequisites({});
    nav.setSelectedFamilyId(null);
    nav.setActionsTab(null);
    try {
      window.sessionStorage.removeItem("subsmarket.marketViewState.v1");
    } catch {}
    nav.setMarketResetToken((current) => current + 1);
    nav.setTab("home");
    queryClient.clear();
  }

  if (queries.loadState !== "ready") {
    return (
      <AppLoadNotice
        loadState={queries.loadState}
        me={queries.me}
        meError={queries.meQuery.error}
        onRefreshProfile={() => void handlers.runMutation("refresh-profile", () => refreshProfileMutation.mutateAsync())}
        onRetry={() => void queries.meQuery.refetch()}
      />
    );
  }

  return (
    <Shell title={nav.shellTitle} appearance={nav.isMarket ? "market" : "default"}>
      {import.meta.env.DEV && (
        <ViewportMetrics
          devUser={devUser}
          onSwitchDevUser={(id) => void switchDevUser(id)}
          isProScreenOpen={nav.tab === "pro"}
          onOpenProScreen={() =>
            nav.tab === "pro" ? nav.setTab(nav.proBackTab) : nav.openProScreen(nav.tab)
          }
        />
      )}
      {isDevUserSwitchVisible() && devUser && !nav.isMarket && nav.tab !== "create" && nav.tab !== "created" && nav.tab !== "family" && nav.tab !== "profile" && nav.tab !== "pro" && (
        <DevUserSwitch value={devUser} onChange={(id) => void switchDevUser(id)} />
      )}

      {error && (
        <div className="inline-error" role="alert" aria-live="polite">
          {error}
        </div>
      )}

      <AppRouter
        nav={nav}
        createFlow={createFlow}
        queries={queries}
        handlers={handlers}
      />

      {nav.tab !== "pro" && (
        <BottomNav
          active={nav.bottomNavTab}
          onChange={(nextTab) => {
            if (nextTab === "home") {
              try {
                window.sessionStorage.removeItem("subsmarket.marketViewState.v1");
              } catch {}
              nav.setMarketResetToken((current) => current + 1);
            }
            if (nextTab === "requests") {
              nav.setActionsTab(null);
            }
            if (nextTab === "create") {
              nav.setCreateBackTab("home");
              createFlow.setCreateScope("home");
            }
            if (nextTab === "profile") {
              nav.openMyProfile(nav.tab === "profile" ? nav.profileBackTab : nav.tab);
              return;
            }
            nav.setTab(nextTab);
          }}
          onReselect={(selectedTab) => {
            if (selectedTab === "create") createFlow.setCreateScope("home");
            if (selectedTab === "home") {
              try {
                window.sessionStorage.removeItem("subsmarket.marketViewState.v1");
              } catch {}
              if (nav.tab !== "home") nav.setTab("home");
              nav.setMarketResetToken((current) => current + 1);
            }
          }}
          badges={{
            requests: queries.counts.familyPendingActionsCount + queries.counts.marketplacePendingActionsCount,
            mine: queries.myFamilies.filter(
              (item) =>
                item.pending_requests_count > 0 ||
                item.payments.some((p) => p.status === "payment_reported")
            ).length
          }}
        />
      )}

      {import.meta.env.DEV && nav.tab !== "cards-showcase" && (
        <DevCardsConstructorModal
          isOpen={isDevCardsModalOpen}
          onClose={() => setIsDevCardsModalOpen(false)}
          onOpenShowcase={() => nav.setTab("cards-showcase")}
        />
      )}

      {import.meta.env.DEV && <Agentation appName="SubsMarket 3.0" className="sm-agentation-dock" />}
    </Shell>
  );
}
