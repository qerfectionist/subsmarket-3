import { useEffect, useRef } from "react";
import { usePopoverPresence } from "../hooks/usePopoverPresence";
import { SystemSymbol } from "./SystemSymbol";
import { triggerTelegramSelection } from "../telegram";

export type FilterMenuOption = {
  value: string;
  label: string;
  count?: number;
  disabled?: boolean;
};

export type FilterMenuProps = {
  id: string;
  label: string;
  options: FilterMenuOption[];
  selectedValue: string;
  open?: boolean;
  testIdPrefix?: string;
  align?: "right" | "left";
  onSelect: (value: string) => void;
  onClose?: () => void;
};

export function FilterMenu({
  id,
  label,
  options,
  selectedValue,
  open = true,
  testIdPrefix,
  align = "right",
  onSelect,
  onClose
}: FilterMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const rendered = usePopoverPresence(menuRef, open, align);

  useEffect(() => {
    if (!onClose || !open) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node) || menuRef.current?.contains(target)) {
        return;
      }
      // Let the trigger button's click handler toggle the already-open menu closed cleanly
      // instead of closing on pointerdown and immediately re-opening on click.
      if (
        target instanceof Element &&
        target.closest(`[aria-controls="${CSS.escape(id)}"], [aria-haspopup="menu"][aria-expanded="true"]`)
      ) {
        return;
      }
      onClose();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [id, onClose, open]);

  if (!rendered) return null;

  const handleSelect = (value: string) => {
    triggerTelegramSelection();
    onSelect(value);
  };

  return (
    <div
      ref={menuRef}
      id={id}
      className={`sm-market-filter-menu${align === "left" ? " sm-market-filter-menu-left" : ""}`}
      role="menu"
      aria-label={label}
      aria-hidden={!open || undefined}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="menuitemradio"
          aria-checked={option.value === selectedValue}
          data-testid={testIdPrefix ? `${testIdPrefix}-${option.value}` : undefined}
          disabled={option.disabled}
          onClick={() => handleSelect(option.value)}
        >
          <span className="sm-market-filter-menu-label">{option.label}</span>
          {typeof option.count === "number" ? (
            <span className="sm-market-filter-menu-count">{option.count}</span>
          ) : null}
          {option.value === selectedValue ? (
            <SystemSymbol name="checkmark" size={16} />
          ) : null}
        </button>
      ))}
    </div>
  );
}
