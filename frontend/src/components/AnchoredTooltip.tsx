import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject
} from "react";
import { createPortal } from "react-dom";
import { isScrollFadeSuppressed } from "../utils/scrollIntoViewAboveDock";

const TOOLTIP_DEFAULT_MAX_WIDTH = 248;
const TOOLTIP_EDGE_MARGIN = 12;
const TOOLTIP_CLOSE_ANIM_MS = 200;

interface TooltipPlacement {
  top: number;
  left: number;
  arrowLeft: number;
  above: boolean;
}

function computeTooltipPlacement(
  anchorRect: DOMRect,
  maxWidth: number
): TooltipPlacement {
  const vw = typeof window !== "undefined" ? window.innerWidth : 390;
  const vh = typeof window !== "undefined" ? window.innerHeight : 844;
  const width = Math.min(maxWidth, vw - TOOLTIP_EDGE_MARGIN * 2);
  const anchorCenterX = anchorRect.left + anchorRect.width / 2;
  const preferredLeft =
    anchorRect.width <= 44
      ? anchorCenterX - Math.min(width * 0.42, 72)
      : anchorRect.left;
  const left = Math.max(
    TOOLTIP_EDGE_MARGIN,
    Math.min(vw - width - TOOLTIP_EDGE_MARGIN, preferredLeft)
  );
  const arrowLeft = Math.max(16, Math.min(width - 16, anchorCenterX - left));
  const above = anchorRect.bottom + 132 > vh && anchorRect.top > 132;
  const top = above ? anchorRect.top - 8 : anchorRect.bottom + 8;
  return { top, left, arrowLeft, above };
}

export interface AnchoredTooltipProps {
  /** Trigger element rect; pass null when closed. */
  anchorRect: DOMRect | null;
  /** Optional key that resets the auto-dismiss timer when switching triggers. */
  contentKey?: string | number;
  /** Trigger element/container ref so clicking it toggles cleanly without double-firing. */
  anchorContainerRef?: RefObject<HTMLElement | null>;
  /** Called once the tooltip closes (timeout, outside tap, scroll, resize, Esc, or self-tap). */
  onClose: () => void;
  /** Auto-dismiss delay in milliseconds (default 3000ms). Pass 0 to disable. */
  autoHideMs?: number;
  /** Max width of tooltip bubble in pixels (default 248px). */
  maxWidth?: number;
  id?: string;
  testId?: string;
  children: ReactNode;
}

/**
 * Compact Walt P2P–style anchored tooltip bubble rendered in a body portal
 * with a directional pointer arrow and smooth 3-second auto-dismiss.
 */
export function AnchoredTooltip({
  anchorRect,
  contentKey,
  anchorContainerRef,
  onClose,
  autoHideMs = 3000,
  maxWidth = TOOLTIP_DEFAULT_MAX_WIDTH,
  id,
  testId,
  children
}: AnchoredTooltipProps) {
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [isClosing, setIsClosing] = useState(false);

  // Auto-dismiss after autoHideMs with a smooth 200ms fade-out
  useEffect(() => {
    if (!anchorRect) {
      setIsClosing(false);
      return;
    }
    setIsClosing(false);
    if (!autoHideMs || autoHideMs <= 0) return;

    const fadeDelay = Math.max(0, autoHideMs - TOOLTIP_CLOSE_ANIM_MS);
    const fadeTimer = window.setTimeout(() => {
      setIsClosing(true);
    }, fadeDelay);
    const closeTimer = window.setTimeout(() => {
      onCloseRef.current();
    }, autoHideMs);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(closeTimer);
    };
  }, [anchorRect, contentKey, autoHideMs]);

  // Immediate dismiss on outside tap, user scroll, resize, or Escape
  useEffect(() => {
    if (!anchorRect) return;
    const openedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (
        tooltipRef.current?.contains(target) ||
        anchorContainerRef?.current?.contains(target)
      ) {
        return;
      }
      onCloseRef.current();
    };
    const handleScroll = (event: Event) => {
      const now = typeof performance !== "undefined" ? performance.now() : Date.now();
      if (now - openedAt < 180) return;
      const target = event.target;
      if (target instanceof HTMLElement && isScrollFadeSuppressed(target)) {
        return;
      }
      onCloseRef.current();
    };
    const handleDismiss = () => onCloseRef.current();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseRef.current();
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", handleDismiss);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", handleDismiss);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [anchorRect, anchorContainerRef]);

  if (!anchorRect || typeof document === "undefined") return null;

  const placement = computeTooltipPlacement(anchorRect, maxWidth);

  return createPortal(
    <div
      ref={tooltipRef}
      id={id}
      role="tooltip"
      data-testid={testId}
      data-open="true"
      className={`sm-badge-tooltip${placement.above ? " is-above" : ""}${isClosing ? " is-closing" : ""}`}
      style={
        {
          top: `${placement.top}px`,
          left: `${placement.left}px`,
          maxWidth: `${maxWidth}px`,
          "--arrow-left": `${placement.arrowLeft}px`
        } as CSSProperties
      }
      onClick={(e) => {
        e.stopPropagation();
        onCloseRef.current();
      }}
    >
      <span className="sm-badge-tooltip-arrow" aria-hidden="true" />
      {children}
    </div>,
    document.body
  );
}
