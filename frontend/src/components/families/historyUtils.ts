import type { FamilyAuditLog } from "../../types";
import type { SystemSymbolName } from "../SystemSymbol";

export type AuditFilterType = "all" | "members" | "payments" | "settings";

export interface AuditMonthGroup {
  month: string;
  logs: FamilyAuditLog[];
}

export interface AuditMonthOption {
  key: string;
  label: string;
  shortLabel: string;
  count: number;
}

const MONTH_NAMES = [
  "Январь",
  "Февраль",
  "Март",
  "Апрель",
  "Май",
  "Июнь",
  "Июль",
  "Август",
  "Сентябрь",
  "Октябрь",
  "Ноябрь",
  "Декабрь"
];

const SHORT_MONTHS = [
  "янв",
  "фев",
  "мар",
  "апр",
  "мая",
  "июн",
  "июл",
  "авг",
  "сен",
  "окт",
  "ноя",
  "дек"
];

export function getMonthTitle(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "";
  return `${MONTH_NAMES[date.getMonth()]} ${date.getFullYear()}`;
}

export function formatAuditTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const day = date.getDate();
  const month = SHORT_MONTHS[date.getMonth()];
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${day} ${month}, ${hours}:${minutes}`;
}

export function formatDayShort(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  const day = date.getDate();
  const month = SHORT_MONTHS[date.getMonth()];
  return `${day} ${month}`;
}

export function getAvailableAuditMonths(logs: FamilyAuditLog[]): AuditMonthOption[] {
  const map = new Map<string, number>();
  for (const log of logs) {
    const ym = log.created_at.slice(0, 7);
    if (ym && ym.length === 7) {
      map.set(ym, (map.get(ym) ?? 0) + 1);
    }
  }

  const result: AuditMonthOption[] = [];
  for (const [ym, count] of map.entries()) {
    const [y, m] = ym.split("-").map(Number);
    const date = new Date(y, m - 1, 1);
    const monthName = MONTH_NAMES[date.getMonth()];
    const shortName = SHORT_MONTHS[date.getMonth()];
    result.push({
      key: `month:${ym}`,
      label: `${monthName} ${y}`,
      shortLabel: `${shortName} ${y}`,
      count
    });
  }
  return result;
}

export function getAuditCategoryCounts(logs: FamilyAuditLog[]) {
  const payments = logs.filter(
    (l) => l.action.includes("payment") || l.action.includes("prepayment") || l.action.includes("price")
  ).length;
  const members = logs.filter(
    (l) =>
      l.action.includes("member") ||
      l.action.includes("request") ||
      l.action.includes("invite") ||
      l.action.includes("access") ||
      l.action === "family_became_full"
  ).length;
  const settings = logs.filter(
    (l) =>
      l.action.includes("search_visibility") ||
      l.action.includes("availability") ||
      l.action.includes("description") ||
      l.action.includes("chat") ||
      l.action.includes("closing") ||
      l.action === "family_created" ||
      l.action === "family_closed"
  ).length;
  return { all: logs.length, payments, members, settings };
}

export function buildCategoryMenuOptions(logs: FamilyAuditLog[]) {
  const counts = getAuditCategoryCounts(logs);
  return [
    { value: "all", label: "Все", count: counts.all },
    { value: "payments", label: "Платежи", count: counts.payments, disabled: counts.payments === 0 },
    { value: "members", label: "Участники", count: counts.members, disabled: counts.members === 0 },
    { value: "settings", label: "Настройки", count: counts.settings, disabled: counts.settings === 0 }
  ];
}

export function buildDateMenuOptions(logs: FamilyAuditLog[]) {
  const months = getAvailableAuditMonths(logs);
  return [
    { value: "all", label: "Все даты", count: logs.length },
    ...months.map((m) => ({
      value: m.key,
      label: m.label,
      count: m.count
    })),
    { value: "__custom_date__", label: "Календарь..." }
  ];
}

export function filterAuditLogs(
  logs: FamilyAuditLog[],
  categoryFilter: AuditFilterType,
  dateFilter: string
): FamilyAuditLog[] {
  let result = logs;

  if (categoryFilter !== "all") {
    if (categoryFilter === "payments") {
      result = result.filter(
        (log) =>
          log.action.includes("payment") ||
          log.action.includes("prepayment") ||
          log.action.includes("price")
      );
    } else if (categoryFilter === "members") {
      result = result.filter(
        (log) =>
          log.action.includes("member") ||
          log.action.includes("request") ||
          log.action.includes("invite") ||
          log.action.includes("access") ||
          log.action === "family_became_full"
      );
    } else if (categoryFilter === "settings") {
      result = result.filter(
        (log) =>
          log.action.includes("search_visibility") ||
          log.action.includes("availability") ||
          log.action.includes("description") ||
          log.action.includes("chat") ||
          log.action.includes("closing") ||
          log.action === "family_created" ||
          log.action === "family_closed"
      );
    }
  }

  if (dateFilter !== "all") {
    if (dateFilter.startsWith("month:")) {
      const targetMonth = dateFilter.slice(6);
      result = result.filter((log) => log.created_at.slice(0, 7) === targetMonth);
    } else if (dateFilter.startsWith("day:")) {
      const targetDay = dateFilter.slice(4);
      result = result.filter((log) => log.created_at.slice(0, 10) === targetDay);
    }
  }

  return result;
}

export function groupAuditLogsByMonth(logs: FamilyAuditLog[]): AuditMonthGroup[] {
  // Sort logs strictly descending by date to prevent fragmented duplicate month sections
  const sorted = [...logs].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  const groupMap = new Map<string, AuditMonthGroup>();

  for (const log of sorted) {
    const month = getMonthTitle(log.created_at);
    let group = groupMap.get(month);
    if (!group) {
      group = { month, logs: [] };
      groupMap.set(month, group);
    }
    group.logs.push(log);
  }

  return Array.from(groupMap.values());
}

export function getAuditActionSummary(log: FamilyAuditLog): string {
  if (log.action === "family_search_visibility_updated") {
    if (log.details?.new_is_search_visible === true) return "Показывается в Маркете";
    if (log.details?.new_is_search_visible === false) return "Скрыта из Маркета";
    return "Видимость в Маркете";
  }
  if (log.action === "family_price_updated" && log.details?.new_total_price_kzt) {
    return `Стоимость: ${Number(log.details.new_total_price_kzt).toLocaleString("ru-KZ")} ₸`;
  }
  if (log.action === "family_payment_day_updated" && log.details?.new_payment_day) {
    return `День оплаты: ${log.details.new_payment_day}-е число`;
  }
  return auditActionLabel(log.action);
}

function auditActionLabel(action: string): string {
  const labels: Record<string, string> = {
    family_created: "Создание семьи",
    family_search_visibility_updated: "Видимость в Маркете",
    family_invite_created: "Создан инвайт-код",
    family_invite_rotated: "Инвайт-код обновлён",
    family_invite_disabled: "Инвайт-код отключён",
    family_availability_confirmed: "Места подтверждены",
    family_request_created: "Новая заявка",
    family_request_cancelled: "Заявка отозвана",
    family_request_approved: "Заявка одобрена",
    family_request_rejected: "Заявка отклонена",
    family_request_expired: "Срок заявки истёк",
    family_request_cancelled_family_full: "Заявка закрыта (мест нет)",
    family_became_full: "Семья заполнена",
    family_access_provided: "Доступ выдан",
    family_access_confirmation_reminded: "Напоминание о доступе",
    family_access_confirmed: "Доступ подтверждён",
    family_access_issue_reported: "Проблема с доступом",
    family_payment_reported: "Перевод отправлен",
    family_payment_confirmed: "Оплата подтверждена",
    family_payment_not_received: "Оплата не поступила",
    family_prepayment_recorded: "Предоплата учтена",
    family_payment_day_updated: "День оплаты изменён",
    family_description_updated: "Описание обновлено",
    family_price_updated: "Стоимость изменена",
    family_chat_updated: "Чат семьи обновлён",
    family_member_left: "Участник покинул семью",
    family_member_removed: "Участник исключён",
    family_closing_started: "Закрытие семьи",
    family_closing_acknowledged: "Закрытие подтверждено",
    family_closed: "Семья закрыта"
  };

  if (labels[action]) return labels[action];

  return action
    .replace(/^family_/, "")
    .replace(/_/g, " ")
    .replace(/^\w/, (c) => c.toUpperCase());
}

export function getAuditIconConfig(
  action: string,
  details?: Record<string, unknown>
): {
  icon: SystemSymbolName;
  tone: "success" | "warning" | "danger" | "info" | "neutral";
} {
  if (
    action === "family_availability_confirmed" ||
    action === "family_access_confirmed" ||
    action === "family_payment_confirmed"
  ) {
    return { icon: "verified.check", tone: "success" };
  }
  if (action === "family_created" || action === "family_request_approved") {
    return { icon: "checkmark", tone: "success" };
  }
  if (action === "family_search_visibility_updated") {
    if (details?.new_is_search_visible === false) {
      return { icon: "pause.circle", tone: "neutral" };
    }
    return { icon: "eye", tone: "info" };
  }
  if (action.startsWith("family_invite")) {
    return { icon: "key", tone: action.includes("disabled") ? "warning" : "info" };
  }
  if (action === "family_request_created") {
    return { icon: "person.2.badge.plus", tone: "info" };
  }
  if (action === "family_became_full" || action === "family_member_left") {
    return { icon: "person.2", tone: "neutral" };
  }
  if (action.includes("rejected") || action.includes("closed") || action.includes("removed")) {
    return { icon: "xmark.circle", tone: "danger" };
  }
  if (action.includes("issue") || action.includes("not_received")) {
    return { icon: "exclamationmark.circle", tone: "danger" };
  }
  if (action === "family_payment_day_updated") {
    return { icon: "calendar", tone: "info" };
  }
  if (action === "family_price_updated") {
    return { icon: "sparkles", tone: "warning" };
  }
  if (action === "family_description_updated") {
    return { icon: "pencil", tone: "neutral" };
  }
  if (action.includes("access")) {
    return { icon: "bell", tone: "warning" };
  }
  return { icon: "clock", tone: "neutral" };
}
