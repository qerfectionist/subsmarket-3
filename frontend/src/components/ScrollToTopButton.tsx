import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type RefObject } from "react";
import { triggerTelegramImpact } from "../telegram";

export interface ScrollToTopButtonProps {
  onClick?: () => void;
  containerRef?: RefObject<HTMLElement | null>;
  label?: string;
  testId?: string;
  className?: string;
  /** Kept in the DOM but faded out and out of the tab order, so it can animate in. */
  hidden?: boolean;
  style?: CSSProperties;
  /** Optional card/row selector when automatically calculating list end reach */
  rowSelector?: string;
}

const DEFAULT_ROW_SELECTOR =
  ".create-row, .sm-listing, .my-expandable-card, .my-family-preview, .my-trade-request, .actions-archive-card, .my-account-listing-preview, .my-gb-listing-preview";

export function ScrollToTopButton({
  onClick,
  containerRef,
  label = "Наверх",
  testId = "scroll-to-top-btn",
  className = "",
  hidden,
  style,
  rowSelector = DEFAULT_ROW_SELECTOR
}: ScrollToTopButtonProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [autoReached, setAutoReached] = useState(false);
  const [autoOffset, setAutoOffset] = useState<number | null>(null);

  useEffect(() => {
    if (hidden !== undefined) return;

    const findContainer = (): HTMLElement | null => {
      if (containerRef?.current) return containerRef.current;
      const wrap = wrapRef.current;
      if (!wrap) return null;
      return (
        wrap.parentElement?.querySelector<HTMLElement>(
          ".my-feed-scroll, .actions-tab-content, .sm-market-home-feed-scroll, .sm-market-catalog-swipe-pane, .actions-archive-content"
        ) ??
        wrap.closest<HTMLElement>(
          ".my-feed-scroll, .actions-tab-content, .sm-market-home-feed-scroll, .sm-market-catalog-swipe-pane, .actions-archive-content, .subs-screen-scroll, .app-shell"
        ) ??
        (wrap.previousElementSibling instanceof HTMLElement ? wrap.previousElementSibling : null) ??
        wrap.parentElement
      );
    };

    const container = findContainer();
    if (!container) return;

    const check = () => {
      const rows = Array.from(container.querySelectorAll<HTMLElement>(rowSelector));
      if (rows.length < 3 || container.scrollTop <= 0) {
        setAutoReached(false);
        return;
      }
      const box = container.getBoundingClientRect();
      const first = rows.findIndex((row) => row.getBoundingClientRect().bottom > box.top + 8);
      const dock = document.querySelector(".subs-dock");
      const visibleBottom = Math.min(box.bottom, dock ? dock.getBoundingClientRect().top : Infinity);
      const lastBottom = rows[rows.length - 1].getBoundingClientRect().bottom;
      // 40px button with at least 12px clear above and below it.
      const roomForButton = visibleBottom - lastBottom >= 64;
      const atScrollBottom =
        container.scrollHeight - container.clientHeight - container.scrollTop <= 48;
      const atEnd =
        (first >= rows.length - 2 || (atScrollBottom && first >= rows.length - 3)) &&
        roomForButton;
      setAutoReached(atEnd);
      if (!atEnd) return;
      const centre = (lastBottom + visibleBottom) / 2;
      const wrapBottom = (
        wrapRef.current?.parentElement ??
        container.parentElement ??
        container
      ).getBoundingClientRect().bottom;
      setAutoOffset(Math.round(wrapBottom - centre - 20));
    };

    check();
    container.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    const observer = new MutationObserver(check);
    observer.observe(container, { childList: true, subtree: true });
    const resizeObserver =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(check) : null;
    resizeObserver?.observe(container);
    if (container.firstElementChild) {
      resizeObserver?.observe(container.firstElementChild);
    }

    return () => {
      container.removeEventListener("scroll", check);
      window.removeEventListener("resize", check);
      observer.disconnect();
      resizeObserver?.disconnect();
    };
  }, [hidden, containerRef, rowSelector]);

  const isHidden = hidden !== undefined ? hidden : !autoReached;
  const computedStyle: CSSProperties = {
    ...style,
    ...(hidden === undefined && autoOffset !== null ? { bottom: `${autoOffset}px` } : {})
  };

  const handleClick = (e: MouseEvent<HTMLButtonElement>) => {
    triggerTelegramImpact("light");
    if (onClick) {
      onClick();
      return;
    }
    if (containerRef?.current) {
      containerRef.current.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    // Auto-discover nearest scrollable ancestor container
    const button = e.currentTarget;
    let curr = button.parentElement;
    while (curr) {
      if (
        curr.classList.contains("my-feed-scroll") ||
        curr.classList.contains("sm-market-home-feed-scroll") ||
        curr.classList.contains("sm-market-catalog-swipe-pane") ||
        curr.classList.contains("sm-market-catalog-feed-scroll") ||
        curr.classList.contains("actions-tab-content") ||
        curr.classList.contains("actions-archive-content") ||
        curr.classList.contains("subs-screen-scroll") ||
        curr.classList.contains("app-shell")
      ) {
        curr.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      const { overflowY } = window.getComputedStyle(curr);
      if ((overflowY === "auto" || overflowY === "scroll") && curr.scrollHeight > curr.clientHeight) {
        curr.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      curr = curr.parentElement;
    }

    // Fallback: window smooth scroll
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div
      ref={wrapRef}
      className={`scroll-to-top-wrap ${className}`.trim()}
      style={computedStyle}
      data-visible={String(!isHidden)}
      aria-hidden={isHidden ? true : undefined}
    >
      <button
        tabIndex={isHidden ? -1 : undefined}
        type="button"
        className="scroll-to-top-btn actions-scroll-to-top-btn"
        data-testid={testId}
        onClick={handleClick}
        aria-label={label}
      >
        <svg
          className="scroll-to-top-icon actions-scroll-to-top-icon"
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 19V5M5 12l7-7 7 7" />
        </svg>
        <span className="scroll-to-top-text actions-scroll-to-top-text">{label}</span>
      </button>
    </div>
  );
}
