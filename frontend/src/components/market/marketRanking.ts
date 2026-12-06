import type { AccountListing, Family, MarketplaceListing } from "../../types";
import type { MarketFilter, Offer } from "./types";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function offerFreshnessMs(offer: Offer): number {
  const iso =
    offer.kind === "family"
      ? (offer.item.availability_confirmed_at ?? offer.item.created_at)
      : (offer.item.published_at ?? offer.item.created_at);
  if (!iso) return 0;
  const ms = new Date(iso).getTime();
  return Number.isNaN(ms) ? 0 : ms;
}

function offerUnitPrice(offer: Offer): number {
  if (offer.kind === "family") return offer.item.member_share_kzt;
  if (offer.kind === "gigabytes") {
    const { sale_mode, bundle_price_kzt, max_gb, price_per_gb_kzt } = offer.item;
    if (sale_mode === "bundle" && bundle_price_kzt && max_gb && max_gb > 0) {
      return bundle_price_kzt / max_gb;
    }
    return price_per_gb_kzt;
  }
  return offer.item.price_kzt;
}

function offerPriceGroupKey(offer: Offer): string {
  if (offer.kind === "family") {
    return `family:${offer.item.family_type}:${offer.item.service_slug}`;
  }
  if (offer.kind === "gigabytes") {
    return `gb:${offer.item.operator.slug}`;
  }
  return `acc:${offer.item.service.slug}:${offer.item.period_months ?? 1}`;
}

function offerDiversityKey(offer: Offer): string {
  if (offer.kind === "family") {
    return `family:${offer.item.family_type}:${offer.item.service_slug}`;
  }
  if (offer.kind === "gigabytes") {
    return `gb:${offer.item.operator.slug}`;
  }
  return `acc:${offer.item.service.slug}`;
}

function buildMedianPrices(offers: Offer[]): Map<string, number> {
  const buckets = new Map<string, number[]>();
  for (const offer of offers) {
    const price = offerUnitPrice(offer);
    if (!Number.isFinite(price) || price <= 0) continue;
    const key = offerPriceGroupKey(offer);
    const list = buckets.get(key);
    if (list) list.push(price);
    else buckets.set(key, [price]);
  }
  const medians = new Map<string, number>();
  for (const [key, prices] of buckets) {
    if (prices.length < 2) continue;
    prices.sort((a, b) => a - b);
    const mid = Math.floor(prices.length / 2);
    const median =
      prices.length % 2 === 0 ? (prices[mid - 1] + prices[mid]) / 2 : prices[mid];
    if (median > 0) medians.set(key, median);
  }
  return medians;
}

/**
 * Computes the «Живые и выгодные» ranking score for an active Market offer:
 * trust & rating (up to +45) + freshness & activity (up to +33) + fair price vs peers (up to +20).
 */
export function computeOfferRankScore(
  offer: Offer,
  medianPrices: Map<string, number>,
  nowMs: number = Date.now()
): number {
  let score = 0;

  // 1. Trust & reputation (real backend signals)
  const owner = offer.item.owner;
  if (owner.is_trusted_organizer) {
    score += 20;
  }
  if (owner.rating_avg != null && (owner.ratings_count ?? 0) > 0) {
    const confidence = Math.min(1, (owner.ratings_count ?? 0) / 3);
    score += (owner.rating_avg - 3.0) * 10 * confidence;
  }
  if (offer.kind === "family" && offer.item.payment_verified) {
    score += 5;
  }

  // 2. Freshness & activity (alive listings float up, stale ones sink)
  const freshnessMs = offerFreshnessMs(offer);
  if (freshnessMs > 0) {
    const ageMs = Math.max(0, nowMs - freshnessMs);
    if (ageMs <= DAY_MS) score += 25;
    else if (ageMs <= 3 * DAY_MS) score += 18;
    else if (ageMs <= 7 * DAY_MS) score += 10;
    else if (ageMs <= 14 * DAY_MS) score += 5;
  }
  if (offer.kind === "family" && offer.item.active_members_count > 1) {
    score += 6;
  }
  if (offer.kind !== "family" && offer.item.views_count > 0) {
    score += Math.min(6, Math.log2(offer.item.views_count + 1) * 2);
  }

  // 3. Fair price relative to peers in the same service/operator
  const median = medianPrices.get(offerPriceGroupKey(offer));
  if (median && median > 0) {
    const unitPrice = offerUnitPrice(offer);
    const relativeSavings = clamp((median - unitPrice) / median, -0.25, 0.35);
    score += relativeSavings * 57;
  } else {
    score += 8;
  }

  return score;
}

function rankBucket(
  offers: Offer[],
  medianPrices: Map<string, number>,
  nowMs: number
): Offer[] {
  return [...offers]
    .map((offer) => ({
      offer,
      score: computeOfferRankScore(offer, medianPrices, nowMs),
      freshness: offerFreshnessMs(offer)
    }))
    .sort((a, b) => b.score - a.score || b.freshness - a.freshness)
    .map((entry) => entry.offer);
}

/**
 * Builds the ranked, category-balanced feed for «Популярное сейчас» without
 * hardcoded service bias, favoring trusted/fresh/fair-priced offers and diverse services.
 */
export function buildRankedMarketOffers({
  subscriptionFamilies,
  tariffFamilies,
  marketplaceListings,
  accountListings,
  marketFilter = "all",
  limit,
  nowMs = Date.now()
}: {
  subscriptionFamilies: Family[];
  tariffFamilies: Family[];
  marketplaceListings: MarketplaceListing[];
  accountListings: AccountListing[];
  marketFilter?: MarketFilter;
  limit?: number;
  nowMs?: number;
}): Offer[] {
  const subOffers: Offer[] = subscriptionFamilies.map((item) => ({ kind: "family", item }));
  const tariffOffers: Offer[] = tariffFamilies.map((item) => ({ kind: "family", item }));
  const gbOffers: Offer[] = marketplaceListings.map((item) => ({ kind: "gigabytes", item }));
  const accOffers: Offer[] = accountListings.map((item) => ({ kind: "account", item }));

  const allPool = [...subOffers, ...tariffOffers, ...gbOffers, ...accOffers];
  const medianPrices = buildMedianPrices(allPool);

  const buckets: Offer[][] = [];
  if (marketFilter === "all" || marketFilter === "families") {
    buckets.push(rankBucket(subOffers, medianPrices, nowMs));
    buckets.push(rankBucket(tariffOffers, medianPrices, nowMs));
  }
  if (marketFilter === "all" || marketFilter === "gigabytes") {
    buckets.push(rankBucket(gbOffers, medianPrices, nowMs));
  }
  if (marketFilter === "all" || marketFilter === "accounts") {
    buckets.push(rankBucket(accOffers, medianPrices, nowMs));
  }

  const targetLimit = limit ?? allPool.length;
  const result: Offer[] = [];
  const usedKeys = new Set<string>();
  const pickedIds = new Set<string>();

  const offerId = (offer: Offer) => `${offer.kind}:${offer.item.id}`;

  // Pass 1: round-robin picking highest-ranked offer of an unseen service/operator
  let progressed = true;
  while (result.length < targetLimit && progressed) {
    progressed = false;
    for (const bucket of buckets) {
      if (result.length >= targetLimit) break;
      const next = bucket.find(
        (offer) => !pickedIds.has(offerId(offer)) && !usedKeys.has(offerDiversityKey(offer))
      );
      if (next) {
        result.push(next);
        pickedIds.add(offerId(next));
        usedKeys.add(offerDiversityKey(next));
        progressed = true;
      }
    }
  }

  // Pass 2: fill any remaining slots round-robin with highest-ranked leftover offers
  progressed = true;
  while (result.length < targetLimit && progressed) {
    progressed = false;
    for (const bucket of buckets) {
      if (result.length >= targetLimit) break;
      const next = bucket.find((offer) => !pickedIds.has(offerId(offer)));
      if (next) {
        result.push(next);
        pickedIds.add(offerId(next));
        progressed = true;
      }
    }
  }

  return result;
}
