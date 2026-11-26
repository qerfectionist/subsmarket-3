import { formatKzt, matchesServiceQuery } from "./families/createFamilyForm";
import { matchesServiceSearch } from "./marketplace/accountPlans";
import type {
  AccountListingCreate,
  AccountService,
  FamilyService,
  MarketplaceListingCreate,
  MarketplaceOperator
} from "../types";

export type SmartCreateMatch =
  | {
      kind: "gigabytes";
      title: string;
      subtitle: string;
      logoSlug: string;
      tariffLogo: true;
      operator: MarketplaceOperator;
      payload: MarketplaceListingCreate;
      canPublishDirect: boolean;
      ctaLabel: string;
    }
  | {
      kind: "accounts";
      title: string;
      subtitle: string;
      logoSlug: string;
      tariffLogo: false;
      service: AccountService;
      payload: AccountListingCreate;
      canPublishDirect: boolean;
      ctaLabel: string;
    }
  | {
      kind: "family";
      title: string;
      subtitle: string;
      logoSlug: string;
      tariffLogo: boolean;
      service: FamilyService;
      maxMembers: number;
      totalPriceKzt: number | null;
      ctaLabel: string;
    };

// Unicode-safe boundaries (JS \b only matches ASCII word characters, not Cyrillic).
const GB_RE = /(\d{1,3})\s*(?:гб|gb)(?=$|[\s,.;:!?()₸])/i;
const SEATS_RE = /(\d{1,2})\s*(?:мест[ао]?|чел(?:овек)?)(?=$|[\s,.;:!?()])/i;
const STANDALONE_NUM_RE = /(?:^|[\s,.;:!?()])(\d+)(?=$|[\s,.;:!?()₸])/g;

function extractStandaloneNumbers(text: string): number[] {
  const nums: number[] = [];
  for (const match of text.matchAll(STANDALONE_NUM_RE)) {
    nums.push(Number(match[1]));
  }
  return nums;
}

/**
 * Strips numeric tokens and unit words from a smart query so the remaining text
 * can be matched against known operators, account services, and family services.
 */
function extractTextNeedle(raw: string): string {
  return raw
    .replace(GB_RE, " ")
    .replace(SEATS_RE, " ")
    .replace(/(?:^|\s)\d+(?=$|[\s,.;:!?()₸])/g, " ")
    .replace(/(?:^|\s)(?:₸|тг|кзт|kzt|за|по|на|до|мес(?:яц|яца|яцев)?)(?=$|[\s,.;:!?()])/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function matchesOperator(operator: MarketplaceOperator, needle: string): boolean {
  const lower = needle.toLocaleLowerCase("ru-RU");
  const aliases: Record<string, string[]> = {
    tele2: ["tele2", "теле2", "теле 2"],
    beeline: ["beeline", "билайн"],
    activ: ["activ", "актив", "kcell", "кселл"],
    altel: ["altel", "алтел"]
  };
  const extra = aliases[operator.slug] ?? [];
  return [operator.name, operator.slug, ...extra].some((value) => {
    const candidate = value.toLocaleLowerCase("ru-RU");
    return candidate.includes(lower) || lower.includes(candidate);
  });
}

function seatsWord(count: number): string {
  return count >= 2 && count <= 4 ? "места" : "мест";
}

/**
 * Invisible smart parser for the «Создать» search bar.
 * Activates only when the user types numbers alongside a recognized operator/service
 * (e.g. "tele2 10 гб 180", "chatgpt 3990", "яндекс 4 места 3600").
 */
export function parseSmartCreateQuery(
  rawQuery: string,
  data: {
    services: FamilyService[];
    accountServices: AccountService[];
    operators: MarketplaceOperator[];
  }
): SmartCreateMatch | null {
  const trimmed = rawQuery.trim();
  if (!trimmed || !/\d/.test(trimmed)) return null;

  const needle = extractTextNeedle(trimmed);
  if (needle.length < 2) return null;

  const gbMatch = trimmed.match(GB_RE);
  const seatsMatch = trimmed.match(SEATS_RE);

  // 1. Gigabytes: operator + "N гб" (+ optional price per GB)
  if (gbMatch) {
    const operator = data.operators.find((op) => matchesOperator(op, needle));
    if (operator) {
      const minGb = Math.max(1, Math.ceil(Number(operator.min_lot_gb ?? 1)));
      const maxGb = Math.min(1000, Math.max(minGb, Number(gbMatch[1])));
      const restNums = extractStandaloneNumbers(trimmed.replace(gbMatch[0], " "));
      const explicitPrice = restNums.find((n) => n >= 20 && n <= 10_000) ?? null;
      const pricePerGb = explicitPrice ?? 180;
      const canPublishDirect = explicitPrice !== null;

      return {
        kind: "gigabytes",
        title: `${operator.name} · до ${maxGb} ГБ`,
        subtitle: canPublishDirect
          ? `${formatKzt(pricePerGb)} за 1 ГБ · на 7 дней`
          : "Гигабайты · укажите цену на следующем шаге",
        logoSlug: `${operator.slug}-family-tariff`,
        tariffLogo: true,
        operator,
        payload: {
          operator_slug: operator.slug,
          sale_mode: "per_gb",
          price_per_gb_kzt: pricePerGb,
          bundle_price_kzt: null,
          max_gb: maxGb,
          description: null
        },
        canPublishDirect,
        ctaLabel: canPublishDirect ? `Опубликовать ${maxGb} ГБ` : "Перейти к цене"
      };
    }
  }

  // 2. Family subscription/tariff: service + seats or total price
  const matchedFamily = data.services.find((service) => matchesServiceQuery(service, needle));
  if (matchedFamily && (seatsMatch || !gbMatch)) {
    const seats = seatsMatch
      ? Math.max(2, Math.min(matchedFamily.max_members, Number(seatsMatch[1])))
      : matchedFamily.max_members;
    const priceText = seatsMatch ? trimmed.replace(seatsMatch[0], " ") : trimmed;
    const totalPrice = extractStandaloneNumbers(priceText).find((n) => n >= 200) ?? null;
    const hasAccountMatch = data.accountServices.some((s) => matchesServiceSearch(s, needle));

    if (seatsMatch || (totalPrice !== null && !hasAccountMatch)) {
      const share = totalPrice ? Math.round(totalPrice / seats) : null;
      return {
        kind: "family",
        title: `${matchedFamily.name} · ${seats} ${seatsWord(seats)}`,
        subtitle: share
          ? `${formatKzt(share)} за место (из ${formatKzt(totalPrice!)})`
          : matchedFamily.family_type === "tariff"
            ? "Семейный тариф"
            : "Семейная подписка",
        logoSlug: matchedFamily.slug,
        tariffLogo: matchedFamily.family_type === "tariff",
        service: matchedFamily,
        maxMembers: seats,
        totalPriceKzt: totalPrice,
        ctaLabel: "Продолжить создание"
      };
    }
  }

  // 3. Account listing: service + price (e.g. "chatgpt 3990")
  const matchedAccount = data.accountServices.find((service) => matchesServiceSearch(service, needle));
  if (matchedAccount && matchedAccount.plans?.length) {
    const priceKzt = extractStandaloneNumbers(trimmed).find((n) => n >= 100 && n <= 1_000_000) ?? null;
    if (priceKzt !== null) {
      const plan = matchedAccount.plans[0];
      const periodMonths = plan.periods[0] ?? 1;
      const delivery = matchedAccount.deliveries?.[0] ?? "own_account";
      const displayTitle = plan.name.toLocaleLowerCase("ru-RU").startsWith(matchedAccount.name.toLocaleLowerCase("ru-RU"))
        ? plan.name
        : `${matchedAccount.name} · ${plan.name}`;
      return {
        kind: "accounts",
        title: displayTitle,
        subtitle: `${formatKzt(priceKzt)} · ${periodMonths} мес · на 30 дней`,
        logoSlug: matchedAccount.slug,
        tariffLogo: false,
        service: matchedAccount,
        payload: {
          service_slug: matchedAccount.slug,
          plan_code: plan.code,
          period_months: periodMonths,
          delivery,
          price_kzt: priceKzt
        },
        canPublishDirect: true,
        ctaLabel: `Опубликовать за ${formatKzt(priceKzt)}`
      };
    }
  }

  return null;
}
