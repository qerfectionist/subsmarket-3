import { useEffect, useMemo, useState } from "react";
import { formatDate } from "../format";
import type { FamilyRequest, MyFamily } from "../types";
import {
  MAX_MARKET_BANNERS,
  formatKzt,
  pluralRu,
  type MarketBanner
} from "../components/market";
import { isRequestExpired } from "../components/actions/useRequestTimeRemaining";
import { useAccountRequests, useMarketplaceRequests } from "./useApi";
import {
  DEV_CARDS_UPDATE_EVENT,
  createEmptyDevCardsState,
  loadDevCards,
  type DevTestCardsState
} from "../utils/devCardsStore";
import { buildTradeRequestBanners, formatRelativeMinutes } from "./marketBannerBuilders";

export interface UseMarketBannersOptions {
  myFamilies: MyFamily[];
  myRequests: FamilyRequest[];
  marketplaceSalesActionCount?: number;
  marketplacePurchaseActionCount?: number;
  accountSalesActionCount?: number;
  accountPurchaseActionCount?: number;
}

export function useMarketBanners({
  myFamilies,
  myRequests,
  marketplaceSalesActionCount = 0,
  marketplacePurchaseActionCount = 0,
  accountSalesActionCount = 0,
  accountPurchaseActionCount = 0
}: UseMarketBannersOptions): MarketBanner[] {
  const sellerGbQuery = useMarketplaceRequests("seller", true);
  const buyerGbQuery = useMarketplaceRequests("buyer", true);
  const sellerAccountQuery = useAccountRequests("seller", true);
  const buyerAccountQuery = useAccountRequests("buyer", true);

  const [devCards, setDevCards] = useState<DevTestCardsState>(() =>
    import.meta.env.DEV ? loadDevCards() : createEmptyDevCardsState()
  );

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const handleUpdate = () => setDevCards(loadDevCards());
    window.addEventListener(DEV_CARDS_UPDATE_EVENT, handleUpdate);
    window.addEventListener("storage", handleUpdate);
    return () => {
      window.removeEventListener(DEV_CARDS_UPDATE_EVENT, handleUpdate);
      window.removeEventListener("storage", handleUpdate);
    };
  }, []);

  const approvedFamilyRequests = useMemo(
    () =>
      myRequests.filter(request => {
        if (request.status !== "approved") return false;
        if (isRequestExpired(request.status, request.created_at, request.expires_at)) return false;
        const memberItem = myFamilies.find(item => item.family.id === request.family_id);
        if (memberItem && memberItem.membership.status !== "awaiting_access") {
          return false;
        }
        return true;
      }),
    [myFamilies, myRequests]
  );

  return useMemo<MarketBanner[]>(() => {
    const items: MarketBanner[] = [];
    const ownerRequestCount = myFamilies.reduce((total, item) => total + item.pending_requests_count, 0);
    const outgoingRequests = myRequests.filter(
      request =>
        request.status === "pending" &&
        !isRequestExpired(request.status, request.created_at, request.expires_at)
    );
    const accessToCheck = myFamilies.filter(item => item.membership.status === "awaiting_confirmation");
    const accessWaiting = myFamilies.filter(
      item =>
        item.membership.status === "awaiting_access" &&
        !approvedFamilyRequests.some(request => request.family_id === item.family.id)
    );
    const openPayments = myFamilies.flatMap(item =>
      item.payments
        .filter(payment => ["due", "overdue"].includes(payment.status))
        .map(payment => ({ family: item.family, payment }))
    );
    const reportedPayments = myFamilies.flatMap(item =>
      item.payments
        .filter(payment => payment.status === "payment_reported")
        .map(payment => ({ family: item.family, payment }))
    );
    const overduePayment = openPayments.find(item => item.payment.status === "overdue");
    const duePayment = overduePayment ?? openPayments[0];
    const sellerActionCount = marketplaceSalesActionCount + accountSalesActionCount;
    const buyerActionCount = marketplacePurchaseActionCount + accountPurchaseActionCount;

    if (duePayment) {
      const dueDateText = formatDate(duePayment.payment.due_at);
      const amountText = formatKzt(duePayment.payment.amount_kzt);
      const ownerName = duePayment.family.owner.avatar_name;
      const moreCount = openPayments.length > 1 ? `, ещё ${openPayments.length - 1}` : "";
      const famName = duePayment.family.service_name;
      items.push({
        id: "payment-due",
        priority: overduePayment ? 0 : 1,
        title: overduePayment ? "Оплата просрочена" : `Оплата до ${dueDateText}`,
        headline: famName,
        detail: `${famName}, ${amountText}`,
        detailNote: `${overduePayment ? "Требуется оплата" : "Срок оплаты"}${moreCount}`,
        bodyParts: ["Переведите ", { bold: ownerName }],
        meta: overduePayment ? "Просрочено" : `до ${dueDateText}`,
        timeLabel: overduePayment ? "просрочено" : `до ${dueDateText}`,
        priceLabel: amountText,
        personName: ownerName,
        personPhotoUrl: duePayment.family.owner.photo_url,
        serviceName: duePayment.family.service_name,
        serviceSlug: duePayment.family.service_slug,
        icon: overduePayment ? "alert" : "clock",
        tone: overduePayment ? "danger" : "warning",
        pulse: overduePayment ? "error" : undefined,
        targetTab: "outbox",
        targetFamilyId: duePayment.family.id
      });
    }
    if (accessToCheck.length > 0) {
      const family = accessToCheck[0].family;
      const ownerName = family.owner.avatar_name;
      items.push({
        id: "access-check",
        priority: 1,
        title: "Проверьте доступ",
        headline: family.service_name,
        detail: family.service_name,
        detailNote: "Оплата пока не нужна",
        bodyParts: [{ bold: ownerName }, ", оплата после входа"],
        meta: "Сейчас",
        timeLabel: "сейчас",
        personName: ownerName,
        personPhotoUrl: family.owner.photo_url,
        serviceName: family.service_name,
        serviceSlug: family.service_slug,
        icon: "shield",
        tone: "success",
        pulse: "notification",
        targetTab: "outbox",
        targetFamilyId: family.id
      });
    }
    if (reportedPayments.length > 0) {
      const { family, payment } = reportedPayments[0];
      const amountText = formatKzt(payment.amount_kzt);
      const ownerName = family.owner.avatar_name;
      items.push({
        id: "payment-reported",
        priority: 2,
        title: "Оплата ждёт подтверждения",
        headline: family.service_name,
        detail: `${family.service_name}, ${amountText}`,
        detailNote: `Ждём подтверждения${reportedPayments.length > 1 ? `, ещё ${reportedPayments.length - 1}` : ""}`,
        bodyParts: [
          "Ждёт ",
          { bold: ownerName }
        ],
        meta: "Ожидает",
        timeLabel: "ожидает",
        priceLabel: amountText,
        personName: ownerName,
        personPhotoUrl: family.owner.photo_url,
        serviceName: family.service_name,
        serviceSlug: family.service_slug,
        icon: "payment",
        tone: "info",
        pulse: "notification",
        targetTab: "inbox",
        targetFamilyId: family.id
      });
    }
    if (ownerRequestCount > 0) {
      const family = myFamilies.find(item => item.pending_requests_count > 0)?.family;
      const countText = `${ownerRequestCount} ${pluralRu(ownerRequestCount, "заявка", "заявки", "заявок")}`;
      items.push({
        id: "owner-requests",
        priority: 1,
        title: ownerRequestCount === 1 ? "Новая заявка в семью" : "Новые заявки в семьи",
        headline: family ? family.service_name : "Заявка в семью",
        detail: `${family ? family.service_name + ", " : ""}${countText} ждут ответа`,
        detailNote: "Нужен ваш ответ",
        bodyParts:
          ownerRequestCount === 1
            ? ["Участник ждёт ответа"]
            : [{ bold: countText }, " ждут ответа"],
        meta: "Новая",
        timeLabel: ownerRequestCount === 1 ? "новая" : countText,
        serviceName: family?.service_name,
        serviceSlug: family?.service_slug,
        icon: "request",
        tone: "warning",
        pulse: "new-request",
        targetTab: "inbox",
        targetFamilyId: family?.id
      });
    }
    if (approvedFamilyRequests.length > 0) {
      const request = approvedFamilyRequests[0];
      const variant = request.service_variant ?? request.plan_name;
      const serviceTitle = [request.service_name, variant].filter(Boolean).join(", ");
      const ownerHandle = request.owner_username?.replace(/^@/, "");
      items.push({
        id: "family-request-approved",
        priority: 1,
        title: approvedFamilyRequests.length === 1 ? "Заявка принята" : "Заявки приняты",
        headline: request.service_name,
        detail: `${serviceTitle}${approvedFamilyRequests.length > 1 ? `, ещё ${approvedFamilyRequests.length - 1}` : ""}`,
        detailNote: "Напишите владельцу",
        bodyParts: ownerHandle
          ? [{ bold: ownerHandle }, ", проверьте доступ"]
          : ["Откройте, чтобы получить доступ"],
        meta: "Принято",
        timeLabel: formatRelativeMinutes(request.decided_at) ?? "принято",
        personName: ownerHandle ?? null,
        serviceName: request.service_name,
        icon: "payment",
        tone: "success",
        pulse: "accepted",
        targetTab: "outbox",
        targetRequestId: request.id,
        targetFamilyId: request.family_id
      });
    }
    const tradeBanners = buildTradeRequestBanners({
      sellerGb: [...devCards.sellerGb, ...(sellerGbQuery.data ?? [])],
      buyerGb: [...devCards.buyerGb, ...(buyerGbQuery.data ?? [])],
      sellerAccounts: [...devCards.sellerAccounts, ...(sellerAccountQuery.data ?? [])],
      buyerAccounts: [...devCards.buyerAccounts, ...(buyerAccountQuery.data ?? [])],
      candidates: devCards.candidates,
      buyerFamilies: devCards.buyerFamilies
    });

    if (sellerActionCount > 0 && !tradeBanners.hasSellerTradeBanners) {
      const details =
        marketplaceSalesActionCount > 0 && accountSalesActionCount > 0
          ? "Гигабайты и аккаунты"
          : marketplaceSalesActionCount > 0
            ? "Гигабайты"
            : "Аккаунты";
      items.push({
        id: "marketplace-sales",
        priority: 1,
        title: sellerActionCount === 1 ? "Заявка на объявление" : "Заявки на объявления",
        headline: sellerActionCount === 1 ? "Новая заявка" : "Новые заявки",
        detail: details,
        detailNote: "Нужен ваш ответ",
        bodyParts: [details],
        meta: "Новая",
        timeLabel: `${sellerActionCount} ${pluralRu(sellerActionCount, "заказ", "заказа", "заказов")}`,
        icon: "message",
        tone: "warning",
        pulse: "new-request",
        targetTab: "inbox"
      });
    }
    if (buyerActionCount > 0 && !tradeBanners.hasBuyerTradeBanners) {
      const details =
        marketplacePurchaseActionCount > 0 && accountPurchaseActionCount > 0
          ? "Гигабайты и аккаунты"
          : marketplacePurchaseActionCount > 0
            ? "Гигабайты"
            : "Аккаунты";
      items.push({
        id: "marketplace-purchases",
        priority: 3,
        title: buyerActionCount === 1 ? "Заявка принята" : "Заявки приняты",
        headline: buyerActionCount === 1 ? "Заказ принят" : "Заказы приняты",
        detail: details,
        detailNote: "Напишите продавцу",
        bodyParts: [details, ", напишите в чат"],
        meta: "Принято",
        timeLabel: "принято",
        icon: "message",
        tone: "success",
        pulse: "accepted",
        targetTab: "outbox"
      });
    }
    items.push(...tradeBanners.items);
    if (outgoingRequests.length > 0) {
      const request = outgoingRequests[0];
      const variant = request.service_variant ?? request.plan_name;
      const ownerHandle = request.owner_username?.replace(/^@/, "");
      items.push({
        id: "family-request",
        priority: 2,
        title: "Заявка отправлена",
        headline: request.service_name,
        detail: `${[request.service_name, variant].filter(Boolean).join(", ")}${outgoingRequests.length > 1 ? `, ещё ${outgoingRequests.length - 1}` : ""}`,
        detailNote: "На рассмотрении",
        bodyParts: ownerHandle
          ? ["У\u00A0", { bold: ownerHandle }, ", ждём ответ"]
          : ["Ждём ответ владельца"],
        meta: "Ждём ответа",
        timeLabel: formatRelativeMinutes(request.created_at) ?? "ожидает",
        personName: ownerHandle ?? null,
        serviceName: request.service_name,
        icon: "send",
        tone: "info",
        targetTab: "outbox",
        targetRequestId: request.id,
        targetFamilyId: request.family_id
      });
    }
    if (accessWaiting.length > 0) {
      const family = accessWaiting[0].family;
      const ownerName = family.owner.avatar_name;
      items.push({
        id: "access-waiting",
        priority: 2,
        title: "Доступ ещё не выдан",
        headline: family.service_name,
        detail: family.service_name,
        detailNote: `Ожидайте доступа${accessWaiting.length > 1 ? `, ещё ${accessWaiting.length - 1}` : ""}`,
        bodyParts: [
          { bold: ownerName },
          " скоро откроет доступ"
        ],
        meta: "Ожидает",
        timeLabel: "ожидает",
        personName: ownerName,
        personPhotoUrl: family.owner.photo_url,
        serviceName: family.service_name,
        serviceSlug: family.service_slug,
        icon: "shield",
        tone: "info",
        targetTab: "outbox",
        targetFamilyId: family.id
      });
    }
    const seenIds = new Set<string>();
    return items
      .filter(item => {
        if (seenIds.has(item.id)) return false;
        seenIds.add(item.id);
        return true;
      })
      .map((item, index) => ({ item, index }))
      .sort((left, right) => left.item.priority - right.item.priority || left.index - right.index)
      .slice(0, MAX_MARKET_BANNERS)
      .map(({ item }) => item);
  }, [
    accountPurchaseActionCount,
    accountSalesActionCount,
    approvedFamilyRequests,
    buyerAccountQuery.data,
    buyerGbQuery.data,
    devCards,
    marketplacePurchaseActionCount,
    marketplaceSalesActionCount,
    myFamilies,
    myRequests,
    sellerAccountQuery.data,
    sellerGbQuery.data
  ]);
}
