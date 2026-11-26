import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent
} from "react";
import { ServiceLogo } from "./branding";
import { SystemSymbol } from "./SystemSymbol";
import { triggerTelegramSelection } from "../telegram";
import type { CreateCategory } from "./CreateCategoryPicker";
import type { CreateHomeItem } from "./createHomeItems";
import type { QuickRepeatTarget } from "./CreateQuickRepeatSheet";

type RecentFilter = "all" | CreateCategory;

const FILTERS: { value: RecentFilter; label: string }[] = [
  { value: "all", label: "Все" },
  { value: "subscription", label: "Подписки" },
  { value: "tariff", label: "Тарифы" },
  { value: "accounts", label: "Аккаунты" },
  { value: "gigabytes", label: "Гигабайты" }
];

const DRAG_THRESHOLD_PX = 6;
const MAX_RECENT_ITEMS = 10;
const MAX_VISIBLE_DOTS = 5;
const DOT_STEP_PX = 10;

/**
 * Horizontal swipeable «Повторить» rail with silky iOS-style momentum deceleration,
 * nearest-card snapping, smooth wheel glide, and finger swipe support.
 */
export function CreateRecentSection({
  items,
  onQuickRepeat
}: {
  items: CreateHomeItem[];
  onQuickRepeat?: (target: QuickRepeatTarget) => void;
}) {
  const [filter, setFilter] = useState<RecentFilter>("all");
  const [isDragging, setIsDragging] = useState(false);
  const [isAnimating, setIsAnimating] = useState(false);
  const [currentDot, setCurrentDot] = useState(0);
  const railRef = useRef<HTMLDivElement | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const wheelTargetRef = useRef<number | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startScrollLeft: number;
    lastX: number;
    lastTime: number;
    velocityX: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);

  const countOf = (value: RecentFilter) =>
    value === "all" ? items.length : items.filter((item) => item.kind === value).length;
  const active = countOf(filter) > 0 ? filter : "all";
  const availableFilters = FILTERS.filter((option) => option.value === "all" || countOf(option.value) > 0);
  const activeIndex = availableFilters.findIndex((option) => option.value === active);
  const nextFilter = availableFilters[(activeIndex + 1) % availableFilters.length]?.value ?? "all";
  const shown = (active === "all" ? items : items.filter((item) => item.kind === active)).slice(0, MAX_RECENT_ITEMS);
  const activeLabel = FILTERS.find((option) => option.value === active)?.label ?? "Все";
  const firstKey = shown[0]?.key ?? "";

  const stopAnimation = () => {
    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    wheelTargetRef.current = null;
    setIsAnimating(false);
  };

  useEffect(() => () => stopAnimation(), []);

  useLayoutEffect(() => {
    stopAnimation();
    const rail = railRef.current;
    if (!rail) return;

    const updateTailPadding = () => {
      const pills = rail.querySelectorAll<HTMLElement>(".create-recent-pill");
      if (pills.length <= 1) {
        rail.style.removeProperty("--create-recent-tail");
        return;
      }
      const padLeft = parseFloat(window.getComputedStyle(rail).paddingLeft) || 16;
      const lastWidth = pills[pills.length - 1].offsetWidth;
      // Leave trailing space after the last pill so it snaps flush-left just like every earlier card.
      const tail = Math.max(padLeft, Math.ceil(rail.clientWidth - padLeft - lastWidth));
      rail.style.setProperty("--create-recent-tail", `${tail}px`);
    };

    updateTailPadding();
    rail.scrollLeft = 0;
    setCurrentDot(0);

    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(updateTailPadding);
    observer.observe(rail);
    return () => observer.disconnect();
  }, [active, firstKey, shown.length]);

  const getCardStops = (rail: HTMLDivElement): number[] => {
    const maxScroll = Math.max(0, rail.scrollWidth - rail.clientWidth);
    const pills = Array.from(rail.querySelectorAll<HTMLElement>(".create-recent-pill"));
    if (pills.length <= 1 || maxScroll <= 1) return pills.map(() => 0);

    const railLeft = rail.getBoundingClientRect().left;
    const padLeft = parseFloat(window.getComputedStyle(rail).paddingLeft) || 16;

    // Align every snapped pill flush with the rail's left padding edge using exact visual bounds.
    return pills.map((pill, index) => {
      if (index === 0) return 0;
      const target = rail.scrollLeft + (pill.getBoundingClientRect().left - railLeft - padLeft);
      return Math.min(maxScroll, Math.max(0, target));
    });
  };

  const findNearestIndex = (stops: number[], scrollLeft: number) => {
    let bestIndex = 0;
    let bestDist = Infinity;
    for (let i = 0; i < stops.length; i += 1) {
      const dist = Math.abs(stops[i] - scrollLeft);
      if (dist < bestDist) {
        bestDist = dist;
        bestIndex = i;
      }
    }
    return bestIndex;
  };

  const syncActiveDot = () => {
    const rail = railRef.current;
    if (!rail) return;
    const stops = getCardStops(rail);
    if (stops.length === 0) return;
    const nearest = findNearestIndex(stops, rail.scrollLeft);
    setCurrentDot((prev) => (prev === nearest ? prev : nearest));
  };

  const animateScrollTo = (targetLeft: number, durationMs = 340) => {
    const rail = railRef.current;
    if (!rail) return;
    stopAnimation();

    const maxScroll = Math.max(0, rail.scrollWidth - rail.clientWidth);
    const clampedTarget = Math.min(maxScroll, Math.max(0, targetLeft));
    const startLeft = rail.scrollLeft;
    const distance = clampedTarget - startLeft;
    if (Math.abs(distance) < 1) {
      rail.scrollLeft = clampedTarget;
      syncActiveDot();
      return;
    }

    const reducedMotion =
      typeof window !== "undefined" &&
      Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
    if (reducedMotion) {
      rail.scrollLeft = clampedTarget;
      syncActiveDot();
      return;
    }

    setIsAnimating(true);
    const startTime = performance.now();
    const step = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      // Smooth quartic ease-out (Apple-like soft settle without bounce or snap jolt)
      const eased = 1 - Math.pow(1 - t, 4);
      rail.scrollLeft = startLeft + distance * eased;
      if (t < 1) {
        animFrameRef.current = requestAnimationFrame(step);
      } else {
        animFrameRef.current = null;
        wheelTargetRef.current = null;
        setIsAnimating(false);
        syncActiveDot();
      }
    };
    animFrameRef.current = requestAnimationFrame(step);
  };

  const snapTargetFor = (rail: HTMLDivElement, projectedLeft: number) => {
    const maxScroll = Math.max(0, rail.scrollWidth - rail.clientWidth);
    const clamped = Math.min(maxScroll, Math.max(0, projectedLeft));
    if (clamped <= 8) return 0;
    if (maxScroll - clamped <= 8) return maxScroll;

    const stops = getCardStops(rail);
    if (stops.length === 0) return clamped;
    return stops[findNearestIndex(stops, clamped)] ?? clamped;
  };

  const scrollToDot = (index: number) => {
    const rail = railRef.current;
    if (!rail) return;
    const stops = getCardStops(rail);
    const target = stops[index];
    if (target === undefined) return;
    triggerTelegramSelection();
    setCurrentDot(index);
    animateScrollTo(target, 360);
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "touch") return;
    if (event.button !== 0) return;
    const rail = railRef.current;
    if (!rail) return;
    stopAnimation();
    const now = performance.now();
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startScrollLeft: rail.scrollLeft,
      lastX: event.clientX,
      lastTime: now,
      velocityX: 0,
      moved: false
    };
    suppressClickRef.current = false;
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const rail = railRef.current;
    if (!drag || !rail || drag.pointerId !== event.pointerId) return;
    const deltaX = event.clientX - drag.startX;
    if (!drag.moved && Math.abs(deltaX) >= DRAG_THRESHOLD_PX) {
      drag.moved = true;
      suppressClickRef.current = true;
      setIsDragging(true);
      try {
        rail.setPointerCapture(event.pointerId);
      } catch {}
    }
    if (drag.moved) {
      const now = performance.now();
      const dt = Math.max(1, now - drag.lastTime);
      const instantVelocity = (event.clientX - drag.lastX) / dt;
      drag.velocityX = drag.velocityX * 0.6 + instantVelocity * 0.4;
      drag.lastX = event.clientX;
      drag.lastTime = now;
      rail.scrollLeft = drag.startScrollLeft - deltaX;
    }
  };

  const finishDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const rail = railRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (drag.moved) {
      setIsDragging(false);
      try {
        if (rail?.hasPointerCapture(event.pointerId)) {
          rail.releasePointerCapture(event.pointerId);
        }
      } catch {}
      if (rail) {
        const momentumProjection = rail.scrollLeft - drag.velocityX * 220;
        const target = snapTargetFor(rail, momentumProjection);
        animateScrollTo(target, 360);
      }
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
    }
  };

  const handleWheel = (event: ReactWheelEvent<HTMLDivElement>) => {
    const rail = railRef.current;
    if (!rail || rail.scrollWidth <= rail.clientWidth) return;
    if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
      const base = wheelTargetRef.current ?? rail.scrollLeft;
      const next = base + event.deltaY;
      wheelTargetRef.current = next;
      animateScrollTo(snapTargetFor(rail, next), 320);
    }
  };

  return (
    <section className="create-recent" aria-labelledby="create-recent-title" data-testid="create-recent">
      <div className="sm-market-section-heading">
        <div className="sm-market-section-heading-copy">
          <h2 id="create-recent-title">Повторить</h2>
          <span className="sm-market-section-count" data-testid="create-recent-count">
            {shown.length}
          </span>
        </div>
        {availableFilters.length > 2 ? (
          <div className="sm-market-filter-actions">
            <button
              type="button"
              data-testid="create-recent-filter"
              className={`sm-market-filter-chip${active !== "all" ? " is-active" : ""}`}
              aria-pressed={active !== "all"}
              aria-label={`Фильтр повтора: ${activeLabel}. Нажмите для переключения`}
              onClick={() => {
                triggerTelegramSelection();
                setFilter(nextFilter);
              }}
            >
              <SystemSymbol name="sort" size={14} />
              <span>{activeLabel}</span>
            </button>
          </div>
        ) : null}
      </div>

      <div className="create-recent-rail-wrap">
        <div
          ref={railRef}
          className={`create-recent-rail${isDragging ? " is-dragging" : ""}${isAnimating ? " is-animating" : ""}`}
          data-testid="create-recent-list"
          data-scrollable="true"
          onDragStart={(event) => event.preventDefault()}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          onWheel={handleWheel}
          onScroll={syncActiveDot}
        >
          {shown.map((item) => (
            <button
              key={item.key}
              type="button"
              className="create-recent-pill"
              data-testid={`create-row-${item.key}`}
              aria-label={`${item.title}, ${item.subtitle}`}
              onClick={() => {
                if (suppressClickRef.current) return;
                triggerTelegramSelection();
                if (item.quickRepeat && onQuickRepeat) {
                  onQuickRepeat(item.quickRepeat);
                  return;
                }
                item.open();
              }}
            >
              <ServiceLogo
                serviceSlug={item.logoSlug}
                serviceName={item.title}
                familyType={item.tariffLogo ? "tariff" : "subscription"}
                size={40}
              />
              <span className="create-recent-pill-copy">
                <strong>{item.title}</strong>
                <span>{item.shortSubtitle ?? item.subtitle}</span>
              </span>
              <span className="create-recent-pill-icon" aria-hidden="true">
                <SystemSymbol name="plus" size={14} />
              </span>
            </button>
          ))}
        </div>
      </div>

      {shown.length > 1 ? (() => {
        const clampedActive = Math.min(currentDot, shown.length - 1);
        const isWindowed = shown.length > MAX_VISIBLE_DOTS;
        const maxWindowStart = Math.max(0, shown.length - MAX_VISIBLE_DOTS);
        const windowStart = isWindowed
          ? Math.max(0, Math.min(maxWindowStart, clampedActive - Math.floor(MAX_VISIBLE_DOTS / 2)))
          : 0;
        const windowEnd = windowStart + MAX_VISIBLE_DOTS - 1;

        return (
          <div
            className={`create-recent-dots${isWindowed ? " is-windowed" : ""}`}
            data-testid="create-recent-dots"
            role="tablist"
            aria-label="Карточки повтора"
          >
            <div
              className="create-recent-dots-track"
              style={isWindowed ? { transform: `translate3d(${-windowStart * DOT_STEP_PX}px, 0, 0)` } : undefined}
            >
              {shown.map((item, index) => {
                const isCurrent = index === clampedActive;
                const isEdge =
                  isWindowed &&
                  ((index === windowStart && windowStart > 0) ||
                    (index === windowEnd && windowEnd < shown.length - 1));
                return (
                  <button
                    key={item.key}
                    type="button"
                    role="tab"
                    aria-selected={isCurrent}
                    aria-label={`${index + 1} из ${shown.length}: ${item.title}`}
                    className={`create-recent-dot${isCurrent ? " is-active" : ""}${isEdge ? " is-edge" : ""}`}
                    onClick={() => scrollToDot(index)}
                  />
                );
              })}
            </div>
          </div>
        );
      })() : null}
    </section>
  );
}
