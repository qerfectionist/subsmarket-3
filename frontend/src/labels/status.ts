export type StatusTone = "success" | "warning" | "danger" | "info" | "neutral";

const statusToneMap: Record<string, StatusTone> = {
  active: "success",
  paid: "success",
  approved: "success",
  pending_review: "warning",
  pending: "warning",
  awaiting_access: "warning",
  awaiting_confirmation: "warning",
  due: "warning",
  payment_due: "warning",
  payment_reported: "info",
  overdue: "danger",
  rejected: "danger",
  closing: "warning",
  full: "neutral",
  closed: "neutral",
  cancelled: "neutral",
  expired: "neutral",
  left: "neutral",
  removed: "neutral",
  cancelled_before_access: "neutral"
};

export function statusTone(status: string): StatusTone {
  return statusToneMap[status] ?? "neutral";
}

export const statusLabels: Record<string, string> = {
  active: "Активна",
  full: "Заполнена",
  closing: "Закрывается",
  closed: "Закрыта",
  pending: "Ждёт ответа",
  approved: "Принята",
  pending_review: "На проверке",
  rejected: "Отклонена",
  cancelled: "Отменена",
  expired: "Срок истёк",
  awaiting_access: "Нужен доступ",
  awaiting_confirmation: "Проверяет доступ",
  due: "К оплате",
  payment_due: "Не оплачено",
  payment_reported: "На проверке",
  paid: "Оплачено",
  overdue: "Просрочено",
  left: "Вышел",
  removed: "Удалён",
  cancelled_before_access: "Отменено до доступа"
};