import type { ReactNode } from "react";
import { ScreenHeader } from "./ScreenHeader";

export type CreateCategory = "subscription" | "tariff" | "accounts" | "gigabytes";

export const CREATE_TITLES: Record<CreateCategory, string> = {
  subscription: "Семейная подписка",
  tariff: "Семейный тариф",
  accounts: "Продать аккаунт",
  gigabytes: "Продать гигабайты"
};

/** A form opened from «Создать»: its own title and a way back to the menu. */
export function CreateShell({
  title,
  onBack,
  testId,
  className,
  children
}: {
  title: string;
  onBack: () => void;
  testId?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={["create-screen", "create-form-screen", className ?? ""].filter(Boolean).join(" ")}
      data-testid={testId}
    >
      <ScreenHeader title={title} className="create-form-header" onBack={onBack} backTestId="create-form-back" />
      {children}
    </div>
  );
}
