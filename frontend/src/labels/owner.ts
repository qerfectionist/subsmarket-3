import type { FamilyMemberRemovalReason } from "../types";

export const memberRemovalReasonLabels: Record<FamilyMemberRemovalReason, string> = {
  no_payment: "Не оплатил",
  no_response: "Нет связи",
  access_issue: "Проблема с доступом",
  mutual_agreement: "По договорённости",
  other: "Другое"
};

export function ownerMemberHint(status: string) {
  const hints: Record<string, string> = {
    awaiting_access: "Добавьте участника в подписку и нажмите «Доступ выдан»",
    awaiting_confirmation: "Участник проверяет приглашение и подтвердит доступ",
    payment_due: "Доступ подтверждён — осталось получить перевод",
    payment_reported: "Участник отметил перевод — проверьте поступление",
    active: "Доступ активен, оплата подтверждена",
  };
  return hints[status] ?? "Проверьте статус участника";
}