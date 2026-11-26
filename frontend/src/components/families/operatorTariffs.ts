import type { FamilyService } from "../../types";

export interface OperatorTariffTier {
  name: string;
  lineup: string;
  minMembers: number;
  maxMembers: number;
  defaultMembers: number;
  priceKzt: number;
}

export const OPERATOR_TARIFF_CATALOG: Record<string, OperatorTariffTier[]> = {
  "altel-family-tariff": [
    { name: "Моя семья 3", lineup: "altel-my-family", minMembers: 2, maxMembers: 3, defaultMembers: 3, priceKzt: 11990 },
    { name: "Моя семья 5", lineup: "altel-my-family", minMembers: 4, maxMembers: 5, defaultMembers: 5, priceKzt: 14290 },
    { name: "Моя семья 7", lineup: "altel-my-family", minMembers: 6, maxMembers: 7, defaultMembers: 7, priceKzt: 19490 },
    { name: "Супер Семья", lineup: "altel-super", minMembers: 2, maxMembers: 5, defaultMembers: 5, priceKzt: 14290 }
  ],
  "beeline-family-tariff": [
    { name: "Премиум Семья х2", lineup: "beeline-premium", minMembers: 2, maxMembers: 2, defaultMembers: 2, priceKzt: 15999 },
    { name: "Премиум Семья х4", lineup: "beeline-premium", minMembers: 3, maxMembers: 4, defaultMembers: 4, priceKzt: 19999 },
    { name: "Премиум Семья х6", lineup: "beeline-premium", minMembers: 5, maxMembers: 6, defaultMembers: 6, priceKzt: 23999 },
    { name: "Семья 2", lineup: "beeline-family", minMembers: 2, maxMembers: 2, defaultMembers: 2, priceKzt: 13999 },
    { name: "Семья 4", lineup: "beeline-family", minMembers: 3, maxMembers: 4, defaultMembers: 4, priceKzt: 16999 },
    { name: "Семья 6", lineup: "beeline-family", minMembers: 5, maxMembers: 6, defaultMembers: 6, priceKzt: 19999 }
  ],
  "tele2-family-tariff": [
    { name: "Выгоднее вместе", lineup: "tele2-vygodnee", minMembers: 2, maxMembers: 2, defaultMembers: 2, priceKzt: 12790 },
    { name: "Выгоднее вместе 4", lineup: "tele2-vygodnee", minMembers: 3, maxMembers: 4, defaultMembers: 4, priceKzt: 16790 },
    { name: "Семейный 2+", lineup: "tele2-family-plus", minMembers: 2, maxMembers: 3, defaultMembers: 3, priceKzt: 12990 },
    { name: "Семейный + 4 SIM", lineup: "tele2-family-sim", minMembers: 2, maxMembers: 4, defaultMembers: 4, priceKzt: 15490 },
    { name: "Семейный 5+", lineup: "tele2-family-plus", minMembers: 4, maxMembers: 6, defaultMembers: 5, priceKzt: 14490 },
    { name: "Семейный + 6 SIM", lineup: "tele2-family-sim", minMembers: 5, maxMembers: 6, defaultMembers: 6, priceKzt: 17490 }
  ],
  "activ-family-tariff": [
    { name: "Семейный 3", lineup: "activ-family", minMembers: 2, maxMembers: 3, defaultMembers: 3, priceKzt: 12690 },
    { name: "Семейный 5+", lineup: "activ-family", minMembers: 4, maxMembers: 5, defaultMembers: 5, priceKzt: 14690 },
    { name: "Семейный 7+", lineup: "activ-family", minMembers: 6, maxMembers: 7, defaultMembers: 7, priceKzt: 19690 },
    { name: "Только Семья 3", lineup: "activ-only", minMembers: 2, maxMembers: 3, defaultMembers: 3, priceKzt: 12690 },
    { name: "Только Семья 5", lineup: "activ-only", minMembers: 4, maxMembers: 5, defaultMembers: 5, priceKzt: 14690 }
  ]
};

export function findOperatorTariff(
  slug: string | undefined,
  planName: string | null | undefined
): OperatorTariffTier | null {
  if (!slug || !planName) return null;
  const normalized = planName.trim();
  const tiers = OPERATOR_TARIFF_CATALOG[slug];
  if (!tiers) return null;
  return tiers.find((tier) => tier.name === normalized) ?? null;
}

/** Max allowed seats for the chosen tariff lineup, or the operator maximum for custom plans. */
export function getTariffMaxMembers(
  service: Pick<FamilyService, "slug" | "max_members" | "family_type"> | null,
  planName: string | null | undefined
): number {
  if (!service) return 8;
  if (service.family_type !== "tariff") return service.max_members;
  const tier = findOperatorTariff(service.slug, planName);
  if (!tier) return service.max_members;
  const lineupTiers = OPERATOR_TARIFF_CATALOG[service.slug]?.filter(
    (item) => item.lineup === tier.lineup
  ) ?? [tier];
  const lineupMax = Math.max(...lineupTiers.map((item) => item.maxMembers));
  return Math.min(service.max_members, lineupMax);
}

/** Switches to the matching tier within the same operator tariff lineup when member count changes. */
export function resolveTariffChangeForMembers(
  slug: string,
  planName: string | null | undefined,
  nextMembers: number
): OperatorTariffTier | null {
  const current = findOperatorTariff(slug, planName);
  if (!current || !Number.isFinite(nextMembers)) return null;
  const tiers = OPERATOR_TARIFF_CATALOG[slug] ?? [];
  return (
    tiers.find(
      (tier) =>
        tier.lineup === current.lineup &&
        nextMembers >= tier.minMembers &&
        nextMembers <= tier.maxMembers
    ) ?? null
  );
}
