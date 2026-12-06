import {
  formatTradeGb,
  formatTradeKzt,
  isRequestExpired,
  parseTimestamp,
  resolveRequestExpiresAt
} from "../components/actions/useRequestTimeRemaining";
import type { MarketBanner } from "../components/market";
import type {
  AccountRequest,
  Family,
  FamilyRequest,
  MarketplaceListingRequest,
  OwnerFamilyRequest
} from "../types";

export function formatRelativeMinutes(iso?: string | null): string | undefined {
  if (!iso) return undefined;
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return undefined;
  const diffMin = Math.max(0, Math.floor((Date.now() - parsed) / 60_000));
  if (diffMin < 1) return "сейчас";
  if (diffMin < 60) return `${diffMin} мин`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} ч`;
  return `${Math.floor(diffHours / 24)} дн.`;
}

function cleanHandle(username?: string | null): string | null {
  if (!username) return null;
  const cleaned = username.replace(/^@/, "").trim();
  return cleaned || null;
}

export interface BuildTradeRequestBannersInput {
  sellerGb: MarketplaceListingRequest[];
  buyerGb: MarketplaceListingRequest[];
  sellerAccounts: AccountRequest[];
  buyerAccounts: AccountRequest[];
  candidates?: Array<{ family: Family; request: OwnerFamilyRequest }>;
  buyerFamilies?: FamilyRequest[];
}

export function buildTradeRequestBanners({
  sellerGb,
  buyerGb,
  sellerAccounts,
  buyerAccounts,
  candidates = [],
  buyerFamilies = []
}: BuildTradeRequestBannersInput): {
  items: MarketBanner[];
  hasSellerTradeBanners: boolean;
  hasBuyerTradeBanners: boolean;
} {
  const items: MarketBanner[] = [];
  let hasSellerTradeBanners = false;
  let hasBuyerTradeBanners = false;

  const isTradeActive = (r: { status: string; created_at?: string | null }) =>
    !isRequestExpired(r.status, r.created_at) &&
    (r.status === "pending" || r.status === "accepted");

  const isPendingTradeTimedOut = (r: { id: string; status: string; created_at?: string | null }) => {
    if (r.status !== "pending") return false;
    const expiresIso = resolveRequestExpiresAt(r.created_at, null, r.id);
    return Boolean(expiresIso && parseTimestamp(expiresIso) <= Date.now());
  };

  for (const { family, request } of candidates) {
    if (
      request.status !== "pending" ||
      isRequestExpired(request.status, request.created_at, request.expires_at)
    ) {
      continue;
    }
    const candidateHandle = cleanHandle(request.candidate?.username);
    const candidateName = request.candidate?.first_name || candidateHandle || "Кандидат";
    items.push({
      id: `cand-${request.id}`,
      priority: 1,
      title: "Новая заявка",
      headline: family.service_name,
      detail: `${candidateName} хочет в вашу семью`,
      detailNote: "",
      bodyParts: [{ bold: candidateName }, " хочет в\u00A0вашу семью"],
      meta: "Новая",
      timeLabel: formatRelativeMinutes(request.created_at) ?? "новая",
      expiresAt: request.expires_at,
      personName: candidateHandle ?? candidateName,
      personPhotoUrl: request.candidate?.photo_url,
      serviceName: family.service_name,
      serviceSlug: family.service_slug,
      icon: "request",
      tone: "warning",
      pulse: "new-request",
      targetTab: "inbox",
      targetRequestId: request.id,
      targetFamilyId: family.id
    });
  }

  for (const req of buyerGb.filter(isTradeActive)) {
    hasBuyerTradeBanners = true;
    const handle = cleanHandle(req.counterparty_username);
    const gbTitle = `${formatTradeGb(req.amount_gb)} ГБ`;
    const priceText = formatTradeKzt(req.total_price_kzt);
    const isAccepted = req.status === "accepted";
    const isTimedOut = isPendingTradeTimedOut(req);
    items.push({
      id: `buyer-gb-${req.id}`,
      priority: isAccepted ? 1 : 2,
      title: isAccepted
        ? "Можно написать"
        : isTimedOut
          ? "Продавец не ответил"
          : "Заявка отправлена",
      headline: `${gbTitle} ${req.operator_name}`,
      detail: `${gbTitle}, ${priceText}`,
      detailNote: isAccepted
        ? "Напишите продавцу"
        : isTimedOut
          ? "Можно выбрать другое"
          : "Ждём ответа",
      bodyParts: isAccepted
        ? handle
          ? [{ bold: handle }]
          : ["Напишите продавцу"]
        : isTimedOut
          ? handle
            ? [{ bold: handle }]
            : ["Срок ответа истёк"]
          : handle
            ? ["У\u00A0", { bold: handle }]
            : ["Ждём ответ продавца"],
      meta: isAccepted ? "Принято" : isTimedOut ? "Истекло" : "Ожидает",
      timeLabel: formatRelativeMinutes(req.created_at) ?? (isAccepted ? "принято" : "ожидает"),
      priceLabel: priceText,
      personName: handle,
      serviceName: req.operator_name,
      serviceSlug: req.operator_slug,
      icon: isAccepted ? "message" : isTimedOut ? "alert" : "send",
      tone: isAccepted ? "success" : isTimedOut ? "danger" : "info",
      pulse: isAccepted ? "accepted" : undefined,
      targetTab: "outbox",
      targetRequestId: req.id
    });
  }

  for (const req of buyerAccounts.filter(isTradeActive)) {
    hasBuyerTradeBanners = true;
    const handle = cleanHandle(req.counterparty_username);
    const priceText = formatTradeKzt(req.price_kzt);
    const isAccepted = req.status === "accepted";
    const isTimedOut = isPendingTradeTimedOut(req);
    items.push({
      id: `buyer-acc-${req.id}`,
      priority: isAccepted ? 1 : 2,
      title: isAccepted
        ? "Заявка принята"
        : isTimedOut
          ? "Продавец не ответил"
          : "Заявка отправлена",
      headline: req.service_name,
      detail: `${req.service_name}, ${priceText}`,
      detailNote: isAccepted
        ? "Напишите продавцу"
        : isTimedOut
          ? "Можно выбрать другое"
          : "Ждём ответа",
      bodyParts: isAccepted
        ? handle
          ? [{ bold: handle }]
          : ["Напишите продавцу"]
        : isTimedOut
          ? handle
            ? [{ bold: handle }]
            : ["Срок ответа истёк"]
          : handle
            ? ["У\u00A0", { bold: handle }]
            : ["Ждём ответ продавца"],
      meta: isAccepted ? "Принято" : isTimedOut ? "Истекло" : "Ожидает",
      timeLabel: formatRelativeMinutes(req.created_at) ?? (isAccepted ? "принято" : "ожидает"),
      priceLabel: priceText,
      personName: handle,
      serviceName: req.service_name,
      serviceSlug: req.service_slug,
      icon: isAccepted ? "payment" : isTimedOut ? "alert" : "send",
      tone: isAccepted ? "success" : isTimedOut ? "danger" : "info",
      pulse: isAccepted ? "accepted" : undefined,
      targetTab: "outbox",
      targetRequestId: req.id
    });
  }

  for (const req of sellerGb.filter(isTradeActive)) {
    if (isPendingTradeTimedOut(req)) continue;
    hasSellerTradeBanners = true;
    const handle = cleanHandle(req.counterparty_username);
    const gbTitle = `${formatTradeGb(req.amount_gb)} ГБ`;
    const priceText = formatTradeKzt(req.total_price_kzt);
    const isPending = req.status === "pending";
    items.push({
      id: `seller-gb-${req.id}`,
      priority: isPending ? 1 : 2,
      title: isPending ? "Заявка на гигабайты" : "Сделка открыта",
      headline: `${gbTitle} ${req.operator_name}`,
      detail: `${gbTitle}, ${priceText}`,
      detailNote: isPending ? "Нужен ваш ответ" : "Напишите покупателю",
      bodyParts: handle ? [{ bold: handle }] : ["Покупатель ждёт"],
      meta: isPending ? "Новая" : "В работе",
      timeLabel: formatRelativeMinutes(req.created_at) ?? (isPending ? "новая" : "в работе"),
      priceLabel: priceText,
      personName: handle,
      serviceName: req.operator_name,
      serviceSlug: req.operator_slug,
      icon: isPending ? "request" : "message",
      tone: isPending ? "warning" : "success",
      pulse: isPending ? "new-request" : undefined,
      targetTab: "inbox",
      targetRequestId: req.id
    });
  }

  for (const req of sellerAccounts.filter(isTradeActive)) {
    if (isPendingTradeTimedOut(req)) continue;
    hasSellerTradeBanners = true;
    const handle = cleanHandle(req.counterparty_username);
    const priceText = formatTradeKzt(req.price_kzt);
    const isPending = req.status === "pending";
    items.push({
      id: `seller-acc-${req.id}`,
      priority: isPending ? 1 : 2,
      title: isPending ? "Заявка на аккаунт" : "Сделка открыта",
      headline: req.service_name,
      detail: `${req.service_name}, ${priceText}`,
      detailNote: isPending ? "Нужен ваш ответ" : "Напишите покупателю",
      bodyParts: handle ? [{ bold: handle }] : ["Покупатель ждёт"],
      meta: isPending ? "Новая" : "В работе",
      timeLabel: formatRelativeMinutes(req.created_at) ?? (isPending ? "новая" : "в работе"),
      priceLabel: priceText,
      personName: handle,
      serviceName: req.service_name,
      serviceSlug: req.service_slug,
      icon: isPending ? "request" : "message",
      tone: isPending ? "warning" : "success",
      pulse: isPending ? "new-request" : undefined,
      targetTab: "inbox",
      targetRequestId: req.id
    });
  }

  for (const req of buyerFamilies) {
    if (
      isRequestExpired(req.status, req.created_at, req.expires_at) ||
      (req.status !== "pending" && req.status !== "approved")
    ) {
      continue;
    }
    const handle = cleanHandle(req.owner_username);
    const isApproved = req.status === "approved";
    items.push({
      id: `buyer-fam-${req.id}`,
      priority: isApproved ? 1 : 2,
      title: isApproved ? "Заявка принята" : "Заявка отправлена",
      headline: req.service_name,
      detail: [req.service_name, req.service_variant ?? req.plan_name].filter(Boolean).join(", "),
      detailNote: isApproved ? "Напишите владельцу" : "На рассмотрении",
      bodyParts: isApproved
        ? handle
          ? [{ bold: handle }, ", проверьте доступ"]
          : ["Откройте, чтобы получить доступ"]
        : handle
          ? ["У\u00A0", { bold: handle }, ", ждём ответ"]
          : ["Ждём ответ владельца"],
      meta: isApproved ? "Принято" : "Ждём ответа",
      timeLabel: formatRelativeMinutes(req.decided_at ?? req.created_at) ?? "ожидает",
      personName: handle,
      serviceName: req.service_name,
      icon: isApproved ? "payment" : "send",
      tone: isApproved ? "success" : "info",
      pulse: isApproved ? "accepted" : undefined,
      targetTab: "outbox",
      targetRequestId: req.id,
      targetFamilyId: req.family_id
    });
  }

  return { items, hasSellerTradeBanners, hasBuyerTradeBanners };
}
