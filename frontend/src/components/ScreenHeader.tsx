import {
  forwardRef,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type ReactNode
} from "react";
import { canUseTelegramBackButton, triggerTelegramImpact } from "../telegram";
import { FilterMenuOptions, FilterMenuSurface, type FilterMenuOption } from "./FilterMenu";
import { SystemSymbol, type SystemSymbolName } from "./SystemSymbol";

/** Picks the largest title that fits beside the actions: it depends on the phone's font, not only its width. */
function fitTitle(header: HTMLElement | null) {
  const title = header?.querySelector<HTMLElement>(".screen-header-title");
  if (!header || !title) return;
  for (const level of ["0", "1", "2"]) {
    header.dataset.fit = level;
    if (title.scrollWidth <= title.clientWidth) return;
  }
}

/**
 * The one top line of every screen: the title on the left, round actions on the right.
 * Inside Telegram its own «Назад» brings people back, so the arrow shows only without it.
 */
export function ScreenHeader({
  title,
  count,
  onBack,
  backTestId,
  className,
  children
}: {
  title: string;
  count?: number;
  onBack?: () => void;
  backTestId?: string;
  className?: string;
  children?: ReactNode;
}) {
  const [nativeBack] = useState(canUseTelegramBackButton);
  const headerRef = useRef<HTMLElement | null>(null);

  // The actions beside the title come and go, so every render may change the room it has.
  useLayoutEffect(() => fitTitle(headerRef.current));
  useEffect(() => {
    const header = headerRef.current;
    if (!header || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => fitTitle(header));
    observer.observe(header);
    return () => observer.disconnect();
  }, []);

  return (
    <header ref={headerRef} className={["screen-header", className ?? ""].filter(Boolean).join(" ")}>
      {onBack && !nativeBack ? (
        <HeaderButton icon="chevron.backward" label="Назад" data-testid={backTestId} onClick={onBack} />
      ) : null}
      <h1 className="screen-header-title">
        {title}
        {count ? <span className="screen-header-count">{count}</span> : null}
      </h1>
      {children ? <div className="screen-header-actions">{children}</div> : null}
    </header>
  );
}

/** A round header action; `isActive` marks an open panel or a filter that is on. */
export const HeaderButton = forwardRef<
  HTMLButtonElement,
  Omit<ComponentPropsWithoutRef<"button">, "children"> & {
    icon: SystemSymbolName;
    label: string;
    isActive?: boolean;
    children?: ReactNode;
  }
>(function HeaderButton({ icon, label, isActive = false, className, onClick, children, ...props }, ref) {
  return (
    <button
      {...props}
      ref={ref}
      type="button"
      className={["my-screen-context-action", isActive ? "is-active" : "", className ?? ""].filter(Boolean).join(" ")}
      aria-label={label}
      title={label}
      onClick={(event) => {
        triggerTelegramImpact("light");
        onClick?.(event);
      }}
    >
      <SystemSymbol name={icon} size={20} />
      {children}
    </button>
  );
});

export type HeaderFilterGroup = {
  label: string;
  options: readonly FilterMenuOption[];
  value: string;
  testIdPrefix: string;
  onSelect: (value: string) => void;
};

/** All filters of a screen behind one button; «all» is the resting value of every group. */
export function HeaderFilterButton({
  groups,
  testId
}: {
  groups: readonly HeaderFilterGroup[];
  testId: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const chosen = groups
    .filter((group) => group.value !== "all")
    .map((group) => group.options.find((option) => option.value === group.value)?.label ?? group.value);

  return (
    <div className="screen-header-filter">
      <HeaderButton
        icon="tuning"
        label={chosen.length > 0 ? `Фильтр: ${chosen.join(", ")}` : "Фильтр"}
        isActive={chosen.length > 0}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        data-testid={testId}
        onClick={() => setOpen((current) => !current)}
      />
      <FilterMenuSurface id={id} label="Фильтр" open={open} onClose={() => setOpen(false)}>
        {groups.map((group) => (
          <div key={group.label} className="sm-market-filter-menu-group" role="group" aria-label={group.label}>
            {groups.length > 1 ? <span className="sm-market-filter-menu-caption">{group.label}</span> : null}
            <FilterMenuOptions
              options={group.options}
              selectedValue={group.value}
              testIdPrefix={group.testIdPrefix}
              onSelect={(value) => {
                group.onSelect(value);
                setOpen(false);
              }}
            />
          </div>
        ))}
      </FilterMenuSurface>
    </div>
  );
}
