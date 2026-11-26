import type { FamilyCreate } from "../types";

export type SavedPayoutRequisites = {
  payment_bank: FamilyCreate["payment_bank"];
  payment_phone: string;
  payment_recipient_name: string;
};

export const HINT_LABEL_CREATION_LIMIT = 3;

const VALID_BANKS = new Set<FamilyCreate["payment_bank"]>(["kaspi", "halyk", "freedom"]);

const storageKey = (userId: string) => `subsmarket.savedPayout.${userId}`;
const createdCountKey = (userId: string) => `subsmarket.createdFamilyCount.${userId}`;

function isValidSavedPayout(value: unknown): value is SavedPayoutRequisites {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<SavedPayoutRequisites>;
  if (!candidate.payment_bank || !VALID_BANKS.has(candidate.payment_bank)) return false;
  if (typeof candidate.payment_phone !== "string") return false;
  const digits = candidate.payment_phone.replace(/\D/g, "");
  if (digits.length !== 11 || !digits.startsWith("7")) return false;
  if (
    candidate.payment_recipient_name !== undefined &&
    typeof candidate.payment_recipient_name !== "string"
  ) {
    return false;
  }
  return true;
}

export function readSavedPayout(userId: string | null): SavedPayoutRequisites | null {
  if (!userId || typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isValidSavedPayout(parsed)) return null;
    return {
      payment_bank: parsed.payment_bank,
      payment_phone: parsed.payment_phone,
      payment_recipient_name: parsed.payment_recipient_name ?? ""
    };
  } catch {
    return null;
  }
}

export function writeSavedPayout(
  userId: string | null,
  data: SavedPayoutRequisites
): void {
  if (!userId || typeof window === "undefined") return;
  try {
    if (!isValidSavedPayout(data)) return;
    window.localStorage.setItem(storageKey(userId), JSON.stringify(data));
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}

export function clearSavedPayout(userId: string | null): void {
  if (!userId || typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(storageKey(userId));
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}

export function readCreatedFamilyCount(userId: string | null): number {
  if (!userId || typeof window === "undefined") return 0;
  try {
    const raw = window.localStorage.getItem(createdCountKey(userId));
    const parsed = raw === null ? 0 : Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export function incrementCreatedFamilyCount(userId: string | null): number {
  const next = readCreatedFamilyCount(userId) + 1;
  if (!userId || typeof window === "undefined") return next;
  try {
    window.localStorage.setItem(createdCountKey(userId), String(next));
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
  return next;
}
