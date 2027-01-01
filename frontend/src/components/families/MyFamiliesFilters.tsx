import { HeaderButton } from "../ScreenHeader";
import { SystemSymbol, type SystemSymbolName } from "../SystemSymbol";
import { triggerTelegramImpact } from "../../telegram";
import type { MyProductScope } from "./MyProductScopePager";

export type MyFamilyRoleFilter = "all" | "member" | "owner";

export const myFamilyRoleFilterOptions: readonly {
  value: MyFamilyRoleFilter;
  label: string;
  icon: SystemSymbolName;
}[] = [
  {
    value: "all",
    label: "Все роли",
    icon: "person.2"
  },
  {
    value: "member",
    label: "Участвую",
    icon: "person.2"
  },
  {
    value: "owner",
    label: "Организую",
    icon: "person.2.badge.plus"
  }
];

export type MyFamilyFilter = "all" | "tariff" | "subscription";

export type CalendarFlowFilter = "all" | "expense" | "income";

export const calendarFlowFilterOptions: readonly {
  value: CalendarFlowFilter;
  label: string;
  icon: SystemSymbolName;
}[] = [
  { value: "all", label: "Все", icon: "round-sort-vertical" },
  { value: "expense", label: "Траты", icon: "chevron.up" },
  { value: "income", label: "Сборы", icon: "crown" }
];

export function CalendarFlowChip({
  value,
  onChange
}: {
  value: CalendarFlowFilter;
  onChange: (value: CalendarFlowFilter) => void;
}) {
  const activeIndex = calendarFlowFilterOptions.findIndex((option) => option.value === value);
  const activeOption = calendarFlowFilterOptions[activeIndex >= 0 ? activeIndex : 0];

  return (
    <button
      type="button"
      className={`sm-market-filter-chip${value !== "all" ? " is-active" : ""}`}
      aria-label={`Поток платежей: ${activeOption.label}. Нажмите для переключения`}
      data-testid="my-calendar-flow-chip"
      onClick={() => {
        triggerTelegramImpact("light");
        onChange(
          calendarFlowFilterOptions[(activeIndex + 1) % calendarFlowFilterOptions.length].value
        );
      }}
    >
      <SystemSymbol name={activeOption.icon} size={14} />
      <span>{activeOption.label}</span>
    </button>
  );
}

export function CalendarNearestChip({
  isAwayFromNearest,
  onJumpNearest
}: {
  isAwayFromNearest: boolean;
  onJumpNearest: () => void;
}) {
  return (
    <button
      type="button"
      className={`sm-market-filter-chip${isAwayFromNearest ? " is-active" : ""}`}
      aria-label="Вернуться к ближайшему платежу"
      data-testid="my-calendar-nearest-chip"
      disabled={!isAwayFromNearest}
      onClick={() => {
        triggerTelegramImpact("light");
        onJumpNearest();
      }}
    >
      <SystemSymbol name="calendar.mark" size={14} />
      <span>Ближайший</span>
    </button>
  );
}

export const myFamilyFilterOptions: readonly { value: MyFamilyFilter; label: string }[] = [
  { value: "all", label: "Все" },
  { value: "tariff", label: "Тарифы" },
  { value: "subscription", label: "Подписки" }
];

export function MyScreenContextAction({
  scope,
  isCalendarOpen,
  onToggleCalendar,
  isHistoryOpen,
  onToggleHistory,
  isArchiveOpen = false,
  onToggleArchive,
  hasEvents = false,
  hasUnreadArchive = false
}: {
  scope: MyProductScope;
  isCalendarOpen: boolean;
  onToggleCalendar: () => void;
  isHistoryOpen: boolean;
  onToggleHistory: () => void;
  isArchiveOpen?: boolean;
  onToggleArchive?: () => void;
  hasEvents?: boolean;
  hasUnreadArchive?: boolean;
}) {
  if (scope === "families") {
    return (
      <HeaderButton
        icon="calendar"
        label="Календарь"
        isActive={isCalendarOpen}
        aria-expanded={isCalendarOpen}
        aria-controls="my-family-calendar"
        data-testid="my-family-calendar-trigger"
        onClick={onToggleCalendar}
      >
        {hasEvents ? <span className="context-action-dot" aria-hidden="true" /> : null}
      </HeaderButton>
    );
  }

  return (
    <>
      <HeaderButton
        icon="clock"
        label="История"
        isActive={isHistoryOpen}
        aria-expanded={isHistoryOpen}
        aria-controls={scope === "accounts" ? "my-account-orders" : "my-gigabytes-orders"}
        data-testid={scope === "accounts" ? "my-accounts-orders-trigger" : "my-gigabytes-orders-trigger"}
        onClick={onToggleHistory}
      >
        {hasEvents ? <span className="context-action-dot" aria-hidden="true" /> : null}
      </HeaderButton>
      {onToggleArchive ? (
        <HeaderButton
          icon="archive"
          label="Архив"
          isActive={isArchiveOpen}
          aria-expanded={isArchiveOpen}
          aria-controls={scope === "accounts" ? "my-account-archive" : "my-gigabytes-archive"}
          data-testid={scope === "accounts" ? "my-accounts-archive-trigger" : "my-gigabytes-archive-trigger"}
          onClick={onToggleArchive}
        >
          {hasUnreadArchive ? <span className="context-action-dot" aria-hidden="true" /> : null}
        </HeaderButton>
      ) : null}
    </>
  );
}
