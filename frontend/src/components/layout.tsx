import { forwardRef, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { useSegmentSwitchSwipe } from "../hooks/useSegmentSwitchSwipe";

import {
  Button as AppButton,
  Typography
} from "./ui";
import { ScreenHeader } from "./ScreenHeader";
import { SystemSymbol } from "./SystemSymbol";

export { BottomNav, setNavStylePreference, type NavStyle } from "./BottomNav";

export { DevUserSwitch } from "./DevControls";

export function Panel({
  title,
  description,
  action,
  children
}: {
  title?: string;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="app-panel">
      {title && !description ? (
        <ScreenHeader title={title}>{action}</ScreenHeader>
      ) : title || description || action ? (
        <div className="app-panel-head">
          <div>
            {title ? (
              <Typography as="h1" variant="heading" level={4}>
                {title}
              </Typography>
            ) : null}
            {description ? (
              <Typography as="p" variant="body" level={3}>
                {description}
              </Typography>
            ) : null}
          </div>
          {action ? <div className="app-panel-action">{action}</div> : null}
        </div>
      ) : null}
      <div className="app-panel-body">{children}</div>
    </section>
  );
}

export function EmptyState({
  title,
  children,
  icon,
  className
}: {
  title: string;
  children: ReactNode;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <div className={["empty-state", className ?? ""].filter(Boolean).join(" ")}>
      {icon ? <div className="empty-state-icon" aria-hidden="true">{icon}</div> : null}
      <Typography as="strong" variant="subtitle" level={2}>
        {title}
      </Typography>
      <div className="empty-state-body">{children}</div>
    </div>
  );
}

/**
 * Full-height editorial empty state with two-tone display typography and
 * an optional bottom directional cue aligned above the target tab in BottomNav.
 */
export function EditorialEmptyState({
  lead,
  body,
  cueLabel,
  cueAlign = "create",
  cueTestId,
  onCueClick,
  action,
  className
}: {
  lead: string;
  body: string;
  cueLabel?: string;
  cueAlign?: "create" | "market" | "center";
  cueTestId?: string;
  onCueClick?: () => void;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={["editorial-empty-state", className ?? ""].filter(Boolean).join(" ")}>
      <div className="editorial-empty-center">
        <p className="editorial-empty-copy">
          <span className="editorial-empty-lead">{lead}</span>
          <span className="editorial-empty-body">{body}</span>
        </p>
        {action ? <div className="editorial-empty-action">{action}</div> : null}
      </div>

      {cueLabel && onCueClick ? (
        <div className="editorial-empty-cue-bar" data-align={cueAlign}>
          <button
            type="button"
            className="editorial-empty-cue-btn"
            data-testid={cueTestId}
            onClick={onCueClick}
          >
            <span>{cueLabel}</span>
            <SystemSymbol name="chevron.down" size={16} className="editorial-empty-cue-arrow" />
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function Badge({ children }: { children: ReactNode }) {
  return <span className="legacy-badge">{children}</span>;
}

export function Shell({
  children,
  title,
  appearance = "default"
}: {
  children: ReactNode;
  title: string;
  appearance?: "default" | "market";
}) {
  return (
    <main
      className={
        appearance === "market"
          ? "market-shell"
          : "app-shell"
      }
      aria-label={title}
    >
      {children}
    </main>
  );
}

const myProductScopes = ["families", "accounts", "gigabytes"] as const;

/** The number beside the open segment; the button keeps its plain name for screen readers. */
export function SegmentCount({ count }: { count?: number }) {
  return count ? <span className="segment-count" aria-hidden="true">{count}</span> : null;
}

export const ProductScopeSwitch = forwardRef<HTMLDivElement, {
  value?: "families" | "accounts" | "gigabytes";
  onChange?: (value: "families" | "accounts" | "gigabytes") => void;
  familiesLabel?: string;
  badges?: Partial<Record<"families" | "accounts" | "gigabytes", number>>;
  /** How many items the open section holds, next to its name. */
  count?: number;
  dragPosition?: number;
  activateOnPointerDown?: boolean;
  /**
   * Капсулой управляет внешний контроллер (свайп-пейджер), поэтому React не
   * пишет --scope-position: иначе ре-рендер во время анимации затирает её, и
   * капсула на кадр прыгает в начало.
   */
  imperativePosition?: boolean;
}>(function ProductScopeSwitch({
  value = "families",
  onChange,
  familiesLabel = "Семьи",
  badges,
  count,
  dragPosition,
  activateOnPointerDown = false,
  imperativePosition = false
}, ref) {
  const position = dragPosition ?? myProductScopes.indexOf(value);
  const innerRef = useRef<HTMLDivElement | null>(null);

  const switchSwipe = useSegmentSwitchSwipe<"families" | "accounts" | "gigabytes">({
    items: myProductScopes,
    value,
    onChange: (nextValue) => onChange?.(nextValue),
    onPositionChange: (pos, dragging) => {
      const node = innerRef.current;
      if (!node) return;
      node.style.setProperty("--scope-position", String(pos));
      if (dragging) {
        node.dataset.scopeDragging = "true";
      } else {
        delete node.dataset.scopeDragging;
      }
    }
  });

  const setRef = (node: HTMLDivElement | null) => {
    innerRef.current = node;
    switchSwipe.switchRef.current = node;
    if (typeof ref === "function") ref(node);
    else if (ref) ref.current = node;
  };

  const handlePointerDown = (nextValue: "families" | "accounts" | "gigabytes") => {
    if (activateOnPointerDown && nextValue !== value) onChange?.(nextValue);
  };
  const handleClick = (nextValue: "families" | "accounts" | "gigabytes") => {
    if (activateOnPointerDown && nextValue === value) return;
    onChange?.(nextValue);
  };
  const style = imperativePosition ? undefined : ({ "--scope-position": position } as CSSProperties);

  return (
    <div ref={setRef} className="product-scope-switch" role="group" aria-label="Разделы" style={style} {...switchSwipe.handlers}>
      <AppButton
        type="button"
        size="sm"
        data-testid="product-scope-families"
        aria-pressed={value === "families"}
        variant={value === "families" ? "primary" : "tertiary"}
        onPointerDown={() => handlePointerDown("families")}
        onClick={() => handleClick("families")}
      >
        {familiesLabel}
        {value === "families" ? <SegmentCount count={count} /> : null}
        {badges?.families ? (
          <span className="actions-tab-badge">{badges.families}</span>
        ) : null}
      </AppButton>
      <AppButton
        type="button"
        size="sm"
        data-testid="product-scope-accounts"
        aria-pressed={value === "accounts"}
        variant={value === "accounts" ? "primary" : "tertiary"}
        onPointerDown={() => handlePointerDown("accounts")}
        onClick={() => handleClick("accounts")}
      >
        Аккаунты
        {value === "accounts" ? <SegmentCount count={count} /> : null}
        {badges?.accounts ? (
          <span className="actions-tab-badge">{badges.accounts}</span>
        ) : null}
      </AppButton>
      <AppButton
        type="button"
        size="sm"
        data-testid="product-scope-gigabytes"
        aria-pressed={value === "gigabytes"}
        variant={value === "gigabytes" ? "primary" : "tertiary"}
        onPointerDown={() => handlePointerDown("gigabytes")}
        onClick={() => handleClick("gigabytes")}
      >
        ГБ
        {value === "gigabytes" ? <SegmentCount count={count} /> : null}
        {badges?.gigabytes ? (
          <span className="actions-tab-badge">{badges.gigabytes}</span>
        ) : null}
      </AppButton>
    </div>
  );
});
