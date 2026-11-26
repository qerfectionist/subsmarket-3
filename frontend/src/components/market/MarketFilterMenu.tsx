import { useRef } from "react";
import { usePopoverPresence } from "../../hooks/usePopoverPresence";
import { SystemSymbol } from "../SystemSymbol";
import { triggerTelegramSelection } from "../../telegram";
import type { FilterMenuOption } from "./types";

export function MarketFilterMenu({
  id,
  label,
  options,
  selectedValue,
  open = true,
  testIdPrefix,
  onSelect
}: {
  id: string;
  label: string;
  options: FilterMenuOption[];
  selectedValue: string;
  open?: boolean;
  testIdPrefix: string;
  onSelect: (value: string) => void;
}) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const rendered = usePopoverPresence(menuRef, open, "right");

  if (!rendered) return null;

  const handleSelect = (value: string) => {
    triggerTelegramSelection();
    onSelect(value);
  };

  return (
    <div
      ref={menuRef}
      id={id}
      className="sm-market-filter-menu"
      role="menu"
      aria-label={label}
      aria-hidden={!open || undefined}
    >
      {options.map(option => (
        <button
          key={option.value}
          type="button"
          role="menuitemradio"
          aria-checked={option.value === selectedValue}
          data-testid={`${testIdPrefix}-${option.value}`}
          disabled={option.disabled}
          onClick={() => handleSelect(option.value)}
        >
          <span className="sm-market-filter-menu-label">{option.label}</span>
          {typeof option.count === "number" ? (
            <span className="sm-market-filter-menu-count">{option.count}</span>
          ) : null}
          {option.value === selectedValue ? <SystemSymbol name="checkmark" size={16} /> : null}
        </button>
      ))}
    </div>
  );
}
