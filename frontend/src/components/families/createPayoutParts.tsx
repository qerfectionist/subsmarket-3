import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from "react";
import { AnchoredTooltip } from "../AnchoredTooltip";
import { SystemSymbol } from "../SystemSymbol";
import { triggerTelegramImpact, triggerTelegramSelection } from "../../telegram";
import { scrollElementAboveDock } from "../../utils/scrollIntoViewAboveDock";
import type { FamilyCreate } from "../../types";

export const BANKS: FamilyCreate["payment_bank"][] = ["kaspi", "halyk", "freedom"];
export const bankLogo = (bank: string) => `${import.meta.env.BASE_URL}brand-assets/banks/${bank}.svg`;
export const chatLogo = (kind: string) => `${import.meta.env.BASE_URL}brand-assets/chats/${kind}.svg`;
export type ChatChoice = NonNullable<FamilyCreate["chat_kind"]> | "none";
export const CHAT_OPTIONS: { value: ChatChoice; label: string; icon?: string }[] = [
  { value: "telegram", label: "Telegram", icon: chatLogo("telegram") },
  { value: "whatsapp", label: "WhatsApp", icon: chatLogo("whatsapp") },
  { value: "none", label: "Без чата" }
];
export const PHONE_MASK = "___ ___ __ __";

/** A field as its own plate: the small label inside on top, the value under it. */
export function PayoutField({
  label,
  htmlFor,
  invalid,
  locked,
  ready,
  pulse,
  labelAction,
  onClear,
  clearLabel,
  clearTestId,
  children
}: {
  label: ReactNode;
  htmlFor: string;
  invalid?: boolean;
  /** Not its turn yet: shown, but greyed out and not editable. */
  locked?: boolean;
  ready?: boolean;
  pulse?: boolean;
  labelAction?: ReactNode;
  onClear?: () => void;
  clearLabel?: string;
  clearTestId?: string;
  children: ReactNode;
}) {
  const showClear = Boolean(onClear && !locked);
  return (
    <div
      className="create-payout-field"
      data-invalid={invalid || undefined}
      data-locked={locked || undefined}
      data-ready={ready || undefined}
      data-pulse={pulse || undefined}
      data-clearable={showClear || undefined}
    >
      {labelAction ? (
        <div className="create-payout-field-head">
          <label htmlFor={htmlFor}>{label}</label>
          {labelAction}
        </div>
      ) : (
        <label htmlFor={htmlFor}>{label}</label>
      )}
      {children}
      {showClear ? (
        <button
          type="button"
          className="create-payout-clear"
          data-testid={clearTestId}
          aria-label={clearLabel ?? "Очистить"}
          onMouseDown={(event) => event.preventDefault()}
          onClick={onClear}
        >
          <SystemSymbol name="xmark" size={11} />
        </button>
      ) : null}
    </div>
  );
}

/**
 * How far the person has been led through «Выплата»: 0 bank only, 1 + phone,
 * 2 + name, 3 + chat. `chat` is true once they picked a chat themselves.
 */
export type PayoutProgress = { stage: 0 | 1 | 2 | 3; chat: boolean };
export const PAYOUT_START: PayoutProgress = { stage: 1, chat: true };

/** The last step can be sent only when every block has been walked through. */
export const payoutDone = (progress: PayoutProgress) => progress.stage >= 2 && progress.chat;

/** One choice out of a few short names, as a segmented control; `null` = nothing picked yet. */
export function Segmented<T extends string>({
  label,
  className,
  options,
  value,
  testId,
  locked,
  onChange,
  onScrubChange
}: {
  label: string;
  className?: string;
  options: { value: T; label: string; icon?: string; iconNode?: ReactNode; disabled?: boolean }[];
  value: T | null;
  testId: (value: T) => string;
  /** Not its turn yet: shown, but greyed out and not pressable. */
  locked?: boolean;
  onChange: (value: T) => void;
  onScrubChange?: (value: T) => void;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const wasScrubbedRef = useRef(false);
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const count = options.length;
  const activeIndex = value === null ? -1 : options.findIndex((option) => option.value === value);
  const displayIndex = scrubIndex !== null ? scrubIndex : activeIndex;
  const hasDisabledOption = options.some((option) => option.disabled);

  const onSegmentedPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (locked || hasDisabledOption || e.button !== 0 || !trackRef.current || count <= 1) return;
    e.stopPropagation();
    const rect = trackRef.current.getBoundingClientRect();
    const startX = e.clientX;
    let moved = false;
    let lastIdx = activeIndex;
    const maxIdx = count - 1;

    const updateFromClientX = (clientX: number) => {
      const rel = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      const floatIdx = Math.max(0, Math.min(maxIdx, rel * count - 0.5));
      const snapIdx = Math.max(0, Math.min(maxIdx, Math.floor(rel * count)));
      setScrubIndex(floatIdx);
      if (snapIdx !== lastIdx) {
        lastIdx = snapIdx;
        triggerTelegramSelection();
        (onScrubChange ?? onChange)(options[snapIdx].value);
      }
    };

    const handleMove = (moveEv: PointerEvent) => {
      if (!moved && Math.abs(moveEv.clientX - startX) < 5) return;
      moved = true;
      wasScrubbedRef.current = true;
      updateFromClientX(moveEv.clientX);
    };

    const cleanup = () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleCancel);
      setScrubIndex(null);
    };

    const handleUp = () => {
      cleanup();
      window.setTimeout(() => {
        wasScrubbedRef.current = false;
      }, 0);
    };

    const handleCancel = () => {
      cleanup();
      wasScrubbedRef.current = false;
    };

    window.addEventListener("pointermove", handleMove, { passive: true });
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleCancel);
  };

  return (
    <div
      ref={trackRef}
      className={className ? `create-segment ${className}` : "create-segment"}
      role="radiogroup"
      aria-label={label}
      data-empty={value === null || undefined}
      data-locked={locked || undefined}
      style={{ "--segment-count": count } as CSSProperties}
      onPointerDown={onSegmentedPointerDown}
      onClickCapture={(e) => {
        if (!wasScrubbedRef.current) return;
        wasScrubbedRef.current = false;
        e.stopPropagation();
      }}
      onDragStart={(e) => e.preventDefault()}
    >
      {displayIndex >= 0 ? (
        <span
          className={`create-segment-glider${scrubIndex !== null ? " is-scrubbing" : ""}`}
          aria-hidden="true"
          style={{ transform: `translate3d(${displayIndex * 100}%, 0, 0)` }}
        />
      ) : null}
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          disabled={locked || option.disabled}
          data-testid={testId(option.value)}
          className="create-segment-option"
          onClick={() => {
            if (wasScrubbedRef.current) {
              wasScrubbedRef.current = false;
              return;
            }
            triggerTelegramSelection();
            onChange(option.value);
          }}
        >
          {option.iconNode ?? (option.icon ? <img src={option.icon} alt="" aria-hidden="true" draggable={false} /> : null)}
          <span>{option.label}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * Keeps a Kazakh number readable while it is typed: +7 700 123 45 67. The
 * country code is dropped when the text starts with «+» (our own format or a
 * paste), with 8, or has 11 digits; a bare 10-digit number is the number itself.
 */
export function formatPhoneInput(raw: string, previous: string) {
  let digits = raw.replace(/\D/g, "");
  // A backspace over a space would change nothing: take the digit before it.
  if (raw.length < previous.length && digits === previous.replace(/\D/g, "")) digits = digits.slice(0, -1);
  const hasCode =
    raw.trim().startsWith("+") || digits.startsWith("8") || (digits.length >= 11 && digits.startsWith("7"));
  const rest = (hasCode ? digits.slice(1) : digits).slice(0, 10);
  if (rest === "") return "";
  const parts = [rest.slice(0, 3), rest.slice(3, 6), rest.slice(6, 8), rest.slice(8, 10)].filter(Boolean);
  return ["+7", ...parts].join(" ");
}

/** «(!) Зачем …»: a quiet question that opens its answer in an InfoPanel. */
export function InfoToggle({
  open,
  controls,
  testId,
  label,
  iconOnly,
  buttonRef,
  children,
  onToggle
}: {
  open: boolean;
  controls: string;
  testId: string;
  label?: string;
  iconOnly?: boolean;
  buttonRef?: RefObject<HTMLButtonElement | null>;
  children: ReactNode;
  onToggle: () => void;
}) {
  return (
    <button
      ref={buttonRef}
      type="button"
      className="create-info-toggle"
      data-testid={testId}
      data-icon-only={iconOnly || undefined}
      aria-label={iconOnly ? label : undefined}
      aria-expanded={open}
      aria-controls={controls}
      // Keeps the keyboard and focus where they are: a question is not leaving the field.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onToggle}
    >
      <span className="create-info-mark" aria-hidden="true">
        !
      </span>
      {iconOnly ? null : children}
    </button>
  );
}

/**
 * The answer to an InfoToggle. Always rendered so it unfolds and folds
 * smoothly; closed, it takes no room and no focus.
 */
export function InfoPanel({
  open,
  id,
  testId,
  children
}: {
  open: boolean;
  id: string;
  testId: string;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const textRef = useRef<HTMLParagraphElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    if (!panel) return;
    const reveal = () => {
      const rect = panel.getBoundingClientRect();
      const textHeight = textRef.current?.scrollHeight ?? 0;
      scrollElementAboveDock(panel, {
        expectedBottom: Math.max(rect.bottom, rect.top + textHeight),
        clearance: 16
      });
    };
    const frame = requestAnimationFrame(reveal);
    const onTransitionEnd = (event: TransitionEvent) => {
      if (event.target === panel && event.propertyName === "grid-template-rows") {
        reveal();
      }
    };
    panel.addEventListener("transitionend", onTransitionEnd);
    return () => {
      cancelAnimationFrame(frame);
      panel.removeEventListener("transitionend", onTransitionEnd);
    };
  }, [open]);

  return (
    <div
      ref={panelRef}
      id={id}
      className="create-info-panel"
      data-testid={`${testId}-panel`}
      data-open={open || undefined}
      aria-hidden={!open}
      inert={!open}
    >
      <div className="create-info-clip">
        <p ref={textRef} className="create-info-text" data-testid={`${testId}-text`}>
          {children}
        </p>
      </div>
    </div>
  );
}

/**
 * A block caption with «(!) Зачем …» right after it; the answer opens in a
 * compact anchored tooltip bubble (same pattern as seller/family badges).
 */
export function CaptionInfo({
  question,
  testId,
  iconOnly,
  answer,
  children
}: {
  question: string;
  testId: string;
  iconOnly?: boolean;
  answer: ReactNode;
  children: ReactNode;
}) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null);
  const open = anchorRect !== null;

  return (
    <div>
      <div className="create-chat-head">
        {children}
        <InfoToggle
          buttonRef={triggerRef}
          open={open}
          controls={`${testId}-text`}
          testId={testId}
          label={question}
          iconOnly={iconOnly}
          onToggle={() => {
            triggerTelegramImpact("light");
            setAnchorRect((current) =>
              current ? null : (triggerRef.current?.getBoundingClientRect() ?? null)
            );
          }}
        >
          {question}
        </InfoToggle>
      </div>
      <AnchoredTooltip
        anchorRect={anchorRect}
        anchorContainerRef={triggerRef}
        id={`${testId}-text`}
        testId={`${testId}-panel`}
        autoHideMs={0}
        maxWidth={268}
        onClose={() => setAnchorRect(null)}
      >
        <p className="sm-badge-tooltip-text" data-testid={`${testId}-text`}>
          {answer}
        </p>
      </AnchoredTooltip>
    </div>
  );
}
