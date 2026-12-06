import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { SystemSymbol } from "../SystemSymbol";
import { triggerTelegramImpact } from "../../telegram";
import { scrollElementAboveDock } from "../../utils/scrollIntoViewAboveDock";
import { parseTimestamp } from "./useRequestTimeRemaining";

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit"
});

const TIME_FORMATTER = new Intl.DateTimeFormat("ru-RU", {
  hour: "2-digit",
  minute: "2-digit"
});

/** Formats an ISO/SQL timestamp as "29 ноября, 22:18" without dot separators. */
export function formatTradeRequestDateTime(value?: string | null): string | null {
  if (!value) return null;
  const ms = parseTimestamp(value);
  if (!ms || Number.isNaN(ms)) return null;
  return DATE_TIME_FORMATTER.format(new Date(ms));
}

/** Formats an ISO/SQL timestamp as local time "22:41". */
export function formatTradeDeadlineTime(value?: string | null): string | null {
  if (!value) return null;
  const ms = parseTimestamp(value);
  if (!ms || Number.isNaN(ms)) return null;
  return TIME_FORMATTER.format(new Date(ms));
}

export function TradeRequestFactRow({
  label,
  value
}: {
  label: string;
  value: ReactNode;
}) {
  return (
    <div className="my-expandable-fact-row">
      <span className="my-expandable-fact-label">{label}</span>
      <span className="my-expandable-fact-value">{value}</span>
    </div>
  );
}

function scrollTradeCardAboveDock(card: HTMLElement, body: HTMLElement | null) {
  const cardRect = card.getBoundingClientRect();
  const panel = card.querySelector<HTMLElement>(".my-expandable-card-panel");
  const panelHeight = panel?.getBoundingClientRect().height ?? 0;
  const bodyHeight = body?.scrollHeight ?? 0;
  const pendingPanelGrowth = Math.max(0, bodyHeight - panelHeight);

  scrollElementAboveDock(card, {
    expectedBottom: cardRect.bottom + pendingPanelGrowth,
    cardSelector: ".my-expandable-card"
  });
}

export interface ExpandableTradeRequestShellProps {
  testId: string;
  requestId: string;
  expanded?: boolean;
  isDimmed?: boolean;
  isArchiving?: boolean;
  hasActions?: boolean;
  onToggle?: () => void;
  header: ReactNode;
  footerLeft: ReactNode;
  footerStatus: ReactNode;
  details: ReactNode;
  actions?: ReactNode;
}

/**
 * Shared expandable accordion wrapper for request cards in «Заявки».
 * Reuses the canonical `.my-expandable-card` transitions, chevron, and dock-safe scroll.
 */
export function ExpandableTradeRequestShell({
  testId,
  requestId,
  expanded: controlledExpanded,
  isDimmed = false,
  isArchiving = false,
  hasActions = false,
  onToggle,
  header,
  footerLeft,
  footerStatus,
  details,
  actions
}: ExpandableTradeRequestShellProps) {
  const [uncontrolledExpanded, setUncontrolledExpanded] = useState(false);
  const expanded = onToggle ? Boolean(controlledExpanded) : uncontrolledExpanded;
  const cardRef = useRef<HTMLElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!expanded) return;
    const card = cardRef.current;
    if (!card) return;
    const frame = requestAnimationFrame(() => {
      scrollTradeCardAboveDock(card, bodyRef.current);
    });
    const panel = card.querySelector<HTMLElement>(".my-expandable-card-panel");
    const onTransitionEnd = (event: TransitionEvent) => {
      if (event.target === panel && event.propertyName === "grid-template-rows") {
        scrollTradeCardAboveDock(card, bodyRef.current);
      }
    };
    panel?.addEventListener("transitionend", onTransitionEnd);
    return () => {
      cancelAnimationFrame(frame);
      panel?.removeEventListener("transitionend", onTransitionEnd);
    };
  }, [expanded]);

  const handleToggle = () => {
    triggerTelegramImpact("light");
    if (onToggle) {
      onToggle();
    } else {
      setUncontrolledExpanded((prev) => !prev);
    }
  };

  const handleDimmedCapture = isDimmed && onToggle
    ? (event: MouseEvent<HTMLElement>) => {
        event.preventDefault();
        event.stopPropagation();
        triggerTelegramImpact("light");
        onToggle();
      }
    : undefined;

  return (
    <article
      ref={cardRef}
      className={`sm-listing my-trade-request my-expandable-card${expanded ? " is-expanded" : ""}${isArchiving ? " is-archiving-out" : ""}${hasActions ? " has-footer-action" : ""}`}
      data-testid={testId}
      data-request-id={requestId}
      data-expanded={expanded ? "true" : "false"}
      onClickCapture={handleDimmedCapture}
    >
      <button
        type="button"
        className="my-expandable-card-trigger"
        data-testid={`${testId}-trigger`}
        aria-expanded={expanded}
        onClick={handleToggle}
      >
        <span className="sm-listing-main">{header}</span>
        <span className="sm-listing-footer">
          {footerLeft}
          <span className="my-trade-request-status-wrap">
            {footerStatus}
            <SystemSymbol
              name="chevron.down"
              size={14}
              className="my-expandable-card-chevron"
            />
          </span>
        </span>
      </button>

      <div
        className="my-expandable-card-panel"
        data-open={expanded || undefined}
        aria-hidden={!expanded}
        inert={!expanded}
      >
        <div className="my-expandable-card-clip">
          <div ref={bodyRef} className="my-expandable-card-body my-trade-expand-body">
            {details}
          </div>
        </div>
      </div>

      {actions}
    </article>
  );
}
