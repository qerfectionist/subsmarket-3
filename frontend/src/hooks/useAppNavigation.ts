import { useEffect, useRef, useState } from "react";
import type { Tab } from "../appTypes";
import type { FamilyType } from "../types";
import { formatError } from "../format";
import { getFamilyByInviteCode } from "../api";
import {
  setTelegramBackButton,
  getTelegramStartParam,
  triggerTelegramImpact
} from "../telegram";

export interface UseAppNavigationOptions {
  loadState: string;
  setBusy: (label: string | null) => void;
  setError: (err: string | null) => void;
}

export function useAppNavigation({
  loadState,
  setBusy,
  setError
}: UseAppNavigationOptions) {
  const [familyType, setFamilyType] = useState<FamilyType>("subscription");
  const [tab, setTab] = useState<Tab>(() => {
    try {
      const searchParams = new URLSearchParams(window.location.search);
      const showcaseParam = searchParams.get("showcase");
      if (showcaseParam === "1" || showcaseParam === "true") return "cards-showcase";

      const targetParam = searchParams.get("tab") || searchParams.get("screen");
      if (targetParam === "cards" || targetParam === "showcase") return "cards-showcase";
      if (targetParam === "actions" || targetParam === "requests") return "requests";
      if (targetParam === "my" || targetParam === "mine") return "mine";
      if (targetParam === "market" || targetParam === "home") return "home";
      if (import.meta.env.DEV && targetParam === "pro") return "pro";
      if (targetParam === "create") return "create";
      if (searchParams.has("actions_tab")) return "requests";
    } catch {}
    return "home";
  });

  const [accountEntryId, setAccountEntryId] = useState<string | null>(null);
  const [gigabytesEntryId, setGigabytesEntryId] = useState<string | null>(null);
  const [accountsBackTab, setAccountsBackTab] = useState<Tab>("home");
  const [gigabytesBackTab, setGigabytesBackTab] = useState<Tab>("home");
  const [createBackTab, setCreateBackTab] = useState<Tab>("home");
  const [createdFamilyId, setCreatedFamilyId] = useState<string | null>(null);
  const [profileTarget, setProfileTarget] = useState<
    { mode: "me" } | { mode: "public"; publicName: string } | null
  >(null);
  const [profileBackTab, setProfileBackTab] = useState<Tab>("home");
  const [proBackTab, setProBackTab] = useState<Tab>("home");

  useEffect(() => {
    if (tab !== "accounts" && !(tab === "profile" && profileBackTab === "accounts")) {
      setAccountEntryId(null);
    }
    if (tab !== "gigabytes" && !(tab === "profile" && profileBackTab === "gigabytes")) {
      setGigabytesEntryId(null);
    }
  }, [profileBackTab, tab]);

  const [gigabytesEntryMode, setGigabytesEntryMode] = useState<"catalog" | "create" | "mine">("catalog");
  const [accountsEntryMode, setAccountsEntryMode] = useState<"catalog" | "create" | "mine">("catalog");
  const [actionsTab, setActionsTab] = useState<"inbox" | "outbox" | null>(() => {
    try {
      const searchParams = new URLSearchParams(window.location.search);
      const act = searchParams.get("actions_tab");
      if (act === "inbox" || act === "outbox") return act;
    } catch {}
    return null;
  });
  const [marketResetToken, setMarketResetToken] = useState(0);
  const [selectedFamilyId, setSelectedFamilyId] = useState<string | null>(null);
  const [familyBackTab, setFamilyBackTab] = useState<Tab>("home");
  const [myProductScope, setMyProductScope] = useState<"families" | "accounts" | "gigabytes">("families");

  const startParamHandled = useRef(false);

  function openFamily(familyId: string, backTab: Tab = tab) {
    triggerTelegramImpact("light");
    setSelectedFamilyId(familyId);
    setFamilyBackTab(backTab === "family" ? "home" : backTab);
    setTab("family");
  }

  function openMyProfile(backTab: Tab = tab) {
    triggerTelegramImpact("light");
    setProfileTarget({ mode: "me" });
    setProfileBackTab(backTab === "profile" ? "home" : backTab);
    setTab("profile");
  }

  function openPublicProfile(publicName: string, backTab: Tab = tab) {
    if (!publicName.trim()) return;
    triggerTelegramImpact("light");
    setProfileTarget({ mode: "public", publicName });
    setProfileBackTab(backTab === "profile" ? "home" : backTab);
    setTab("profile");
  }

  function openProScreen(backTab: Tab = tab) {
    if (!import.meta.env.DEV) return;
    triggerTelegramImpact("light");
    setProBackTab(backTab === "pro" ? "home" : backTab);
    setTab("pro");
  }

  async function openFamilyByInviteCode(code: string) {
    try {
      setBusy("invite-view");
      setError(null);
      const view = await getFamilyByInviteCode(code);
      setSelectedFamilyId(view.family.id);
      setFamilyBackTab("home");
      setTab("family");
    } catch (err) {
      setError(formatError(err));
    } finally {
      setBusy(null);
    }
  }

  useEffect(() => {
    if (loadState !== "ready" || startParamHandled.current) return;
    startParamHandled.current = true;
    const match = getTelegramStartParam().match(/^invite_(\d{6})$/);
    if (match) void openFamilyByInviteCode(match[1]);
  }, [loadState]);

  useEffect(() => {
    if (tab === "accounts" || tab === "gigabytes" || tab === "create" || tab === "created") return;
    return setTelegramBackButton(tab !== "home", () => {
      if (tab === "family") {
        setTab(familyBackTab);
        return;
      }
      if (tab === "profile") {
        setTab(profileBackTab);
        return;
      }
      setTab("home");
    });
  }, [familyBackTab, profileBackTab, tab]);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    document.querySelector<HTMLElement>(".app-shell, .market-shell")?.scrollTo({
      top: 0,
      left: 0,
      behavior: "auto"
    });
  }, [selectedFamilyId, tab, myProductScope, accountEntryId, gigabytesEntryId, profileTarget]);

  const isMarket = tab === "home" || tab === "search" || tab === "gigabytes" || tab === "accounts";
  const effectiveNavTab = tab === "profile" ? profileBackTab : tab;
  const bottomNavTab: Tab =
    tab === "profile" && profileTarget?.mode === "me" ? "profile" :
    effectiveNavTab === "mine" || (effectiveNavTab === "family" && familyBackTab === "mine") ? "mine" :
    effectiveNavTab === "requests" || (effectiveNavTab === "family" && familyBackTab === "requests") ? "requests" :
    effectiveNavTab === "create" || effectiveNavTab === "created" ? "create" :
    "home";
  const shellTitle =
    tab === "cards-showcase" ? "Варианты карточек" :
    tab === "profile" ? "Профиль" :
    tab === "pro" ? "SubsMarket PRO" :
    tab === "search" ? (familyType === "tariff" ? "Семейные тарифы" : "Семейные подписки") :
    tab === "create" ? "Создать семью" :
    tab === "created" ? "Семья создана" :
    tab === "mine" ? "Мои" :
    tab === "requests" ? "Заявки" :
    tab === "family" ? "Семья" :
    tab === "gigabytes" ? "Гигабайты" :
    tab === "accounts" ? "Аккаунты" :
    "SubsMarket";

  return {
    familyType,
    setFamilyType,
    tab,
    setTab,
    accountEntryId,
    setAccountEntryId,
    gigabytesEntryId,
    setGigabytesEntryId,
    accountsBackTab,
    setAccountsBackTab,
    gigabytesBackTab,
    setGigabytesBackTab,
    createBackTab,
    setCreateBackTab,
    createdFamilyId,
    setCreatedFamilyId,
    gigabytesEntryMode,
    setGigabytesEntryMode,
    accountsEntryMode,
    setAccountsEntryMode,
    actionsTab,
    setActionsTab,
    marketResetToken,
    setMarketResetToken,
    selectedFamilyId,
    setSelectedFamilyId,
    familyBackTab,
    setFamilyBackTab,
    profileTarget,
    profileBackTab,
    proBackTab,
    myProductScope,
    setMyProductScope,
    openFamily,
    openMyProfile,
    openPublicProfile,
    openProScreen,
    openFamilyByInviteCode,
    isMarket,
    bottomNavTab,
    shellTitle
  };
}
