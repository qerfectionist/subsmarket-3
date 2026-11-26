import type { FamilyCreate } from "../../types";

const GENITIVE_MONTHS = [
  "января",
  "февраля",
  "марта",
  "апреля",
  "мая",
  "июня",
  "июля",
  "августа",
  "сентября",
  "октября",
  "ноября",
  "декабря"
] as const;

/** Formats a member creation timestamp into "на сервисе с марта 2026". */
export function formatMemberSince(iso: string | null | undefined, compact = false): string {
  if (!iso) return compact ? "на сервисе" : "На сервисе";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return compact ? "на сервисе" : "На сервисе";
  const month = GENITIVE_MONTHS[parsed.getMonth()] ?? "";
  return compact
    ? `с ${month} ${parsed.getFullYear()}`
    : `На сервисе с ${month} ${parsed.getFullYear()}`;
}

function pluralRu(count: number, one: string, few: string, many: string): string {
  const abs = Math.abs(count) % 100;
  const rem = abs % 10;
  if (abs > 10 && abs < 20) return many;
  if (rem === 1) return one;
  if (rem >= 2 && rem <= 4) return few;
  return many;
}

export function formatRatingsLabel(count: number): string {
  if (count <= 0) return "пока нет оценок";
  return `${count} ${pluralRu(count, "оценка", "оценки", "оценок")}`;
}

export function formatDealsLabel(count: number): string {
  if (count <= 0) return "сделок завершено";
  return pluralRu(count, "сделка завершена", "сделки завершены", "сделок завершено");
}

const HERO_PALETTES = [
  ["rgba(110, 185, 255, 0.50)", "rgba(135, 205, 255, 0.42)", "#243854", "#141c2b"],
  ["rgba(16, 163, 127, 0.44)", "rgba(250, 204, 21, 0.24)", "#1a2e2b", "#131b1c"],
  ["rgba(225, 29, 98, 0.36)", "rgba(168, 85, 247, 0.26)", "#2a1929", "#15121a"],
  ["rgba(252, 63, 29, 0.38)", "rgba(255, 179, 64, 0.26)", "#341e18", "#181312"],
  ["rgba(99, 102, 241, 0.44)", "rgba(56, 189, 248, 0.34)", "#212546", "#131523"]
] as const;

export function getHeroCoverGradient(seed: string): string {
  const normalized = (seed || "subsmarket").trim().toLowerCase();
  let hash = 0;
  for (let i = 0; i < normalized.length; i++) {
    hash = (hash << 5) - hash + normalized.charCodeAt(i);
    hash |= 0;
  }
  const [c1, c2, mid, deep] = HERO_PALETTES[Math.abs(hash) % HERO_PALETTES.length];
  return [
    `radial-gradient(58% 50% at 30% 36%, ${c1} 0%, transparent 66%)`,
    `radial-gradient(52% 48% at 72% 34%, ${c2} 0%, transparent 62%)`,
    `radial-gradient(95% 85% at 50% 20%, ${mid} 0%, ${deep} 58%, var(--app-bg) 100%)`
  ].join(", ");
}

export function formatMaskedPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("7")) {
    return `+7 ${digits.slice(1, 4)} ••• ${digits.slice(7, 9)} ${digits.slice(9, 11)}`;
  }
  return phone;
}

export const BANK_NAMES: Record<FamilyCreate["payment_bank"], string> = {
  kaspi: "Kaspi",
  halyk: "Halyk",
  freedom: "Freedom",
  jusan: "Jusan"
};
