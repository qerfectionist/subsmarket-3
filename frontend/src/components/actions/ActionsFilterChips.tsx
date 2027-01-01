import { SystemSymbol } from "../SystemSymbol";
import { triggerTelegramSelection } from "../../telegram";
import {
  type ActionsCategoryFilter,
  actionsCategoryFilterOptions,
  type ActionsStatusFilter,
  actionsStatusFilterOptions,
  type ActionsArchiveFilter,
  actionsArchiveFilterOptions
} from "./actionsFilterTypes";

export function ActionsArchiveFilterChip({
  value,
  onChange
}: {
  value: ActionsArchiveFilter;
  onChange: (value: ActionsArchiveFilter) => void;
}) {
  const activeOption =
    actionsArchiveFilterOptions.find((option) => option.value === value) ??
    actionsArchiveFilterOptions[0];
  const activeIndex = actionsArchiveFilterOptions.findIndex(
    (option) => option.value === activeOption.value
  );

  return (
    <div className="my-family-filter-actions">
      <button
        type="button"
        className={`sm-market-filter-chip${value !== "all" ? " is-active" : ""}`}
        aria-pressed={value !== "all"}
        aria-label={`Статус архива: ${activeOption.label}. Нажмите для переключения`}
        data-testid="actions-archive-filter-chip"
        onClick={() => {
          triggerTelegramSelection();
          onChange(
            actionsArchiveFilterOptions[
              (activeIndex + 1) % actionsArchiveFilterOptions.length
            ].value
          );
        }}
      >
        <SystemSymbol name={activeOption.icon} size={14} />
        <span data-testid="actions-archive-filter-label">{activeOption.label}</span>
      </button>
    </div>
  );
}
