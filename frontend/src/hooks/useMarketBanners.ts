import { useMemo } from "react";
import { formatDate } from "../format";
import type { FamilyRequest, MyFamily } from "../types";
import {
  MAX_MARKET_BANNERS,
  DEV_BANNER_ITEMS,
  familyLabel,
  formatKzt,
  pluralRu,
  type MarketBanner
} from "../components/market";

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
  const approvedFamilyRequests = useMemo(
    () =>
      myRequests.filter(request => {
        if (request.status !== "approved") return false;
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
    const outgoingRequests = myRequests.filter(request => request.status === "pending");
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
      items.push({
        id: "payment-due",
        priority: overduePayment ? 0 : 1,
        title: overduePayment ? "Оплата просрочена" : `Оплата до ${formatDate(duePayment.payment.due_at)}`,
        detail: `${familyLabel(duePayment.family)} · ${formatKzt(duePayment.payment.amount_kzt)}`,
        detailNote: `${overduePayment ? "Требуется оплата" : "Срок оплаты"}${openPayments.length > 1 ? ` · ещё ${openPayments.length - 1}` : ""}`,
        meta: overduePayment ? "Важно" : "Срок",
        serviceName: duePayment.family.service_name,
        serviceSlug: duePayment.family.service_slug,
        icon: overduePayment ? "alert" : "clock",
        tone: overduePayment ? "danger" : "warning",
        pulse: overduePayment ? "error" : undefined,
        targetTab: "outbox"
      });
    }
    if (accessToCheck.length > 0) {
      const family = accessToCheck[0].family;
      items.push({
        id: "access-check",
        priority: 1,
        title: "Проверьте доступ",
        detail: familyLabel(family),
        detailNote: "Оплата пока не нужна",
        meta: "Сейчас",
        serviceName: family.service_name,
        serviceSlug: family.service_slug,
        icon: "shield",
        tone: "warning",
        pulse: "notification",
        targetTab: "outbox"
      });
    }
    if (reportedPayments.length > 0) {
      const { family, payment } = reportedPayments[0];
      items.push({
        id: "payment-reported",
        priority: 2,
        title: "Оплата ждёт подтверждения",
        detail: `${familyLabel(family)} · ${formatKzt(payment.amount_kzt)}`,
        detailNote: `Ждём подтверждения${reportedPayments.length > 1 ? ` · ещё ${reportedPayments.length - 1}` : ""}`,
        meta: "Ожидает",
        serviceName: family.service_name,
        serviceSlug: family.service_slug,
        icon: "payment",
        tone: "info",
        pulse: "notification",
        targetTab: "inbox"
      });
    }
    if (ownerRequestCount > 0) {
      const family = myFamilies.find(item => item.pending_requests_count > 0)?.family;
      items.push({
        id: "owner-requests",
        priority: 1,
        title: ownerRequestCount === 1 ? "Новая заявка в семью" : "Новые заявки в семьи",
        detail: `${family ? familyLabel(family) + " · " : ""}${ownerRequestCount} ${pluralRu(ownerRequestCount, "заявка", "заявки", "заявок")} ждут ответа`,
        detailNote: "Нужен ваш ответ",
        meta: "Новая",
        serviceName: family?.service_name,
        serviceSlug: family?.service_slug,
        icon: "request",
        tone: "warning",
        pulse: "new-request",
        targetTab: "inbox"
      });
    }
    if (approvedFamilyRequests.length > 0) {
      const request = approvedFamilyRequests[0];
      const variant = request.service_variant ?? request.plan_name;
      items.push({
        id: "family-request-approved",
        priority: 1,
        title: approvedFamilyRequests.length === 1 ? "Заявка принята" : "Заявки приняты",
        detail: `${[request.service_name, variant].filter(Boolean).join(" · ")}${approvedFamilyRequests.length > 1 ? ` · ещё ${approvedFamilyRequests.length - 1}` : ""}`,
        detailNote: "Напишите владельцу",
        meta: "Принято",
        serviceName: request.service_name,
        icon: "payment",
        tone: "success",
        pulse: "accepted",
        targetTab: "outbox"
      });
    }
    if (sellerActionCount > 0) {
      const details = [
        marketplaceSalesActionCount > 0 ? `Гигабайты: ${marketplaceSalesActionCount}` : null,
        accountSalesActionCount > 0 ? `Аккаунты: ${accountSalesActionCount}` : null
      ]
        .filter(Boolean)
        .join(" · ");
      items.push({
        id: "marketplace-sales",
        priority: 1,
        title: sellerActionCount === 1 ? "Заявка на объявление" : "Заявки на объявления",
        detail: details,
        detailNote: "Нужен ваш ответ",
        meta: "Новая",
        icon: "message",
        tone: "warning",
        pulse: "new-request",
        targetTab: "inbox"
      });
    }
    if (buyerActionCount > 0) {
      const details = [
        marketplacePurchaseActionCount > 0 ? `Гигабайты: ${marketplacePurchaseActionCount}` : null,
        accountPurchaseActionCount > 0 ? `Аккаунты: ${accountPurchaseActionCount}` : null
      ]
        .filter(Boolean)
        .join(" · ");
      items.push({
        id: "marketplace-purchases",
        priority: 3,
        title: buyerActionCount === 1 ? "Заявка принята" : "Заявки приняты",
        detail: details,
        detailNote: "Напишите продавцу",
        meta: "Принято",
        icon: "message",
        tone: "success",
        pulse: "accepted",
        targetTab: "outbox"
      });
    }
    if (outgoingRequests.length > 0) {
      const request = outgoingRequests[0];
      const variant = request.service_variant ?? request.plan_name;
      items.push({
        id: "family-request",
        priority: 2,
        title: "Заявка отправлена",
        detail: `${[request.service_name, variant].filter(Boolean).join(" · ")}${outgoingRequests.length > 1 ? ` · ещё ${outgoingRequests.length - 1}` : ""}`,
        detailNote: "На рассмотрении",
        meta: "Ждём ответа",
        serviceName: request.service_name,
        icon: "send",
        tone: "info",
        targetTab: "outbox"
      });
    }
    if (accessWaiting.length > 0) {
      const family = accessWaiting[0].family;
      items.push({
        id: "access-waiting",
        priority: 2,
        title: "Доступ ещё не выдан",
        detail: familyLabel(family),
        detailNote: `Ожидайте доступа${accessWaiting.length > 1 ? ` · ещё ${accessWaiting.length - 1}` : ""}`,
        meta: "Ожидает",
        serviceName: family.service_name,
        serviceSlug: family.service_slug,
        icon: "shield",
        tone: "info",
        targetTab: "outbox"
      });
    }
    if (import.meta.env.DEV) items.push(...DEV_BANNER_ITEMS);
    return items
      .map((item, index) => ({ item, index }))
      .sort((left, right) => left.item.priority - right.item.priority || left.index - right.index)
      .slice(0, MAX_MARKET_BANNERS)
      .map(({ item }) => item);
  }, [
    accountPurchaseActionCount,
    accountSalesActionCount,
    approvedFamilyRequests,
    marketplacePurchaseActionCount,
    marketplaceSalesActionCount,
    myFamilies,
    myRequests
  ]);
}
