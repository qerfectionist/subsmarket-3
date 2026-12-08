import type {
  AccountDelivery,
  AccountListingCreate,
  AccountPlan,
  AccountService
} from "../../types";

/** Mirrors backend account_catalog.py so the preview matches the published title. */
export const DELIVERY_OPTIONS: { value: AccountDelivery; label: string; helper: string }[] = [
  {
    value: "own_account",
    label: "На действующий аккаунт",
    helper: "Подписка оформляется на действующий аккаунт покупателя"
  },
  {
    value: "ready_account",
    label: "Готовый аккаунт",
    helper: "Покупатель получает готовый аккаунт с подпиской"
  }
];

const DELIVERY_TITLES: Record<AccountDelivery, string> = {
  own_account: "на аккаунт покупателя",
  ready_account: "готовый аккаунт"
};

export function periodTitle(months: number) {
  if (months === 12) return "1 год";
  const mod10 = months % 10;
  const mod100 = months % 100;
  const word =
    mod10 === 1 && mod100 !== 11
      ? "месяц"
      : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
        ? "месяца"
        : "месяцев";
  return `${months} ${word}`;
}

export function shortPeriodTitle(months: number) {
  return months === 12 ? "1 год" : `${months} мес`;
}

/**
 * Splits «Netflix Premium 4K · 1 месяц, на аккаунт покупателя» into:
 * - short card title («Netflix Premium 4K») that doesn't truncate on narrow screens;
 * - visually-hidden suffix so screen readers and E2E full-title assertions still match;
 * - subtitle with period («Подписка на 1 месяц» / «Подписка на 1 год»).
 */
export function formatAccountCardHeader(listing: {
  title: string;
  period_months?: number | null;
}) {
  const match = listing.title.match(
    /^(.*?)(?:(\s*·\s*(?:\d+\s+(?:месяц(?:а|ев)?|год(?:а)?|лет)))(,\s*(?:на аккаунт покупателя|готовый аккаунт))?|(,\s*(?:на аккаунт покупателя|готовый аккаунт)))$/i
  );
  const visibleTitle = match ? match[1] : listing.title;
  const hiddenSuffix = match ? `${match[2] ?? ""}${match[3] ?? match[4] ?? ""}` : "";
  const parsedPeriod = match?.[2]?.replace(/^\s*·\s*/, "").trim();
  const periodLabel =
    listing.period_months && listing.period_months > 0
      ? periodTitle(listing.period_months)
      : parsedPeriod || null;
  const subtitle = periodLabel ? `Подписка на ${periodLabel}` : "Подписка";

  return { visibleTitle, hiddenSuffix, subtitle };
}

const PAREN_PERIOD_RE = /^(.*?)\s*\((\d+\s+(?:месяц(?:а|ев)?|мес\.?|год(?:а)?|лет))\)\s*$/i;

/**
 * Splits a trailing parenthetical period like «Canva Pro (1 месяц)» into
 * main title («Canva Pro») and muted period label («1 месяц»).
 */
export function splitTitlePeriod(title: string): { main: string; period: string | null } {
  const match = title.match(PAREN_PERIOD_RE);
  if (!match) return { main: title, period: null };
  return { main: match[1].trim(), period: match[2].trim() };
}

export function planPeriodsLabel(plan: AccountPlan) {
  return plan.periods.map(periodTitle).join(" или ");
}

/** Curated 2–3 core plans per service so the tariff slider stays spacious on mobile. */
export function visiblePlansForService(
  service: AccountService | undefined,
  currentPlanCode?: string | null
): { code: string; label: string; plan: AccountPlan }[] {
  const plans = service?.plans ?? [];
  if (!service || plans.length === 0) return [];

  if (service.slug === "chatgpt") {
    const proCode =
      currentPlanCode === "pro-100" || currentPlanCode === "pro-500" ? currentPlanCode : "pro-200";
    const defs = [
      { code: "go", label: "Go" },
      { code: "plus", label: "Plus" },
      { code: proCode, label: proCode === "pro-200" ? "Pro" : proCode === "pro-100" ? "Pro 100" : "Pro 500" },
      { code: "business", label: "Business" }
    ];
    const mapped = defs
      .map((def) => {
        const plan = plans.find((item) => item.code === def.code);
        return plan ? { code: plan.code, label: def.label, plan } : null;
      })
      .filter((item): item is { code: string; label: string; plan: AccountPlan } => item !== null);
    if (mapped.length > 0) return mapped;
  }

  if (service.slug === "grok") {
    const superCode =
      currentPlanCode === "supergrok-lite" || currentPlanCode === "supergrok-heavy"
        ? currentPlanCode
        : "supergrok";
    const defs = [superCode, "x-premium", "x-premium-plus"];
    const mapped = defs
      .map((code) => plans.find((item) => item.code === code))
      .filter((item): item is AccountPlan => Boolean(item))
      .map((plan) => ({ code: plan.code, label: plan.name, plan }));
    if (mapped.length > 0) return mapped;
  }

  return plans.map((plan) => ({ code: plan.code, label: plan.name, plan }));
}

export function deliveryTitle(delivery: AccountDelivery) {
  return DELIVERY_TITLES[delivery];
}

export function findPlan(service: AccountService | undefined, code: string | null | undefined) {
  return service?.plans?.find((plan) => plan.code === code);
}

/** «ChatGPT Plus · 1 месяц, на аккаунт покупателя». */
export function accountListingTitle(
  service: AccountService,
  plan: AccountPlan,
  months: number,
  delivery: AccountDelivery
) {
  const title = `${plan.full_name} · ${periodTitle(months)}`;
  return (service.deliveries ?? []).length > 1 ? `${title}, ${DELIVERY_TITLES[delivery]}` : title;
}

/** Default core plan, its first period and a delivery the service allows. */
export function selectionForService(
  form: AccountListingCreate,
  service: AccountService
): AccountListingCreate {
  const visible = visiblePlansForService(service);
  const plan =
    (service.slug === "chatgpt" ? service.plans?.find((item) => item.code === "plus") : undefined) ??
    visible[0]?.plan ??
    service.plans?.[0];
  const deliveries = service.deliveries ?? [];
  return {
    ...form,
    service_slug: service.slug,
    plan_code: plan?.code ?? "",
    period_months: plan?.periods[0] ?? 1,
    delivery: deliveries.includes(form.delivery) ? form.delivery : (deliveries[0] ?? "own_account")
  };
}

export function selectionForPlan(form: AccountListingCreate, plan: AccountPlan): AccountListingCreate {
  return {
    ...form,
    plan_code: plan.code,
    period_months: plan.periods.includes(form.period_months) ? form.period_months : plan.periods[0]
  };
}

function normalize(value: string) {
  return value.toLowerCase().replace(/ё/g, "е").trim();
}

/** Search by name, slug or Russian keywords: «чат» finds ChatGPT. */
export function matchesServiceSearch(service: AccountService, term: string) {
  const query = normalize(term);
  if (!query) return true;
  const haystack = [service.name, service.slug, ...(service.keywords ?? [])].map(normalize);
  return haystack.some((value) => value.includes(query) || (value.length > 1 && query.startsWith(value)));
}
