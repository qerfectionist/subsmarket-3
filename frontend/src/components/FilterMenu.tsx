import { useEffect, useRef, type ReactNode } from "react";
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

/** The popover itself: opens from its trigger, closes on an outside tap or Escape. */
export function FilterMenuSurface({
  id,
  label,
  open,
  align = "right",
  onClose,
  children
}: {
  id: string;
  label: string;
  open: boolean;
  align?: "right" | "left";
  onClose?: () => void;
  children: ReactNode;
}) {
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

  return (
    <div
      ref={menuRef}
      id={id}
      className={`sm-market-filter-menu${align === "left" ? " sm-market-filter-menu-left" : ""}`}
      role="menu"
      aria-label={label}
      aria-hidden={!open || undefined}
    >
      {children}
    </div>
  );
}

export function FilterMenuOptions({
  options,
  selectedValue,
  testIdPrefix,
  onSelect
}: {
  options: readonly FilterMenuOption[];
  selectedValue: string;
  testIdPrefix?: string;
  onSelect: (value: string) => void;
}) {
  return (
    <>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="menuitemradio"
          aria-checked={option.value === selectedValue}
          data-testid={testIdPrefix ? `${testIdPrefix}-${option.value}` : undefined}
          disabled={option.disabled}
          onClick={() => {
            triggerTelegramSelection();
            onSelect(option.value);
          }}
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
    </>
  );
}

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
  return (
    <FilterMenuSurface id={id} label={label} open={open} align={align} onClose={onClose}>
      <FilterMenuOptions
        options={options}
        selectedValue={selectedValue}
        testIdPrefix={testIdPrefix}
        onSelect={onSelect}
      />
    </FilterMenuSurface>
  );
}
