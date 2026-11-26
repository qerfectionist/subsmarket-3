import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { SystemSymbol } from "../SystemSymbol";
import { triggerTelegramImpact, triggerTelegramSelection } from "../../telegram";
import type { FamilyAuditLog } from "../../types";

const WEEKDAY_NAMES = ["пн", "вт", "ср", "чт", "пт", "сб", "вс"];
const PAGE_GAP = 5;

function getMonday(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay();
  const diff = (day === 0 ? -6 : 1) - day;
  d.setDate(d.getDate() + diff);
  return d;
}

function formatDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

interface DragState {
  id: number;
  startX: number;
  startY: number;
  dx: number;
  isDragging: boolean;
  startTime: number;
}

interface HistoryCalendarProps {
  logs: FamilyAuditLog[];
  selectedDateFilter: string;
  onSelectDate: (filter: string) => void;
  onClose?: () => void;
  serviceSlug?: string | null;
  serviceName?: string | null;
  familyType?: "subscription" | "tariff";
}

export function HistoryCalendar({
  logs,
  selectedDateFilter,
  onSelectDate,
  onClose,
  serviceSlug,
  serviceName,
  familyType
}: HistoryCalendarProps) {
  // Pre-aggregate event count per calendar day
  const eventsByDay = useMemo(() => {
    const map = new Map<string, number>();
    for (const log of logs) {
      if (log.created_at && log.created_at.length >= 10) {
        const day = log.created_at.slice(0, 10);
        map.set(day, (map.get(day) ?? 0) + 1);
      }
    }
    return map;
  }, [logs]);

  // Initial Monday from selected filter, latest event, or today
  const initialMonday = useMemo(() => {
    if (selectedDateFilter.startsWith("day:")) {
      const parts = selectedDateFilter.slice(4).split("-").map(Number);
      return getMonday(new Date(parts[0], parts[1] - 1, parts[2]));
    }
    if (selectedDateFilter.startsWith("month:")) {
      const parts = selectedDateFilter.slice(6).split("-").map(Number);
      return getMonday(new Date(parts[0], parts[1] - 1, 1));
    }
    if (logs.length > 0 && logs[0].created_at) {
      const d = new Date(logs[0].created_at);
      return getMonday(d);
    }
    return getMonday(new Date());
  }, [selectedDateFilter, logs]);

  const [visibleMonday, setVisibleMonday] = useState<Date>(initialMonday);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const isAnimatingRef = useRef(false);
  const suppressClickRef = useRef(false);

  const todayKey = useMemo(() => formatDateKey(new Date()), []);

  // 3 weeks for seamless infinite carousel (previous, current, next)
  const threeWeeks = useMemo(() => {
    const weeks = [];
    for (let offset = -1; offset <= 1; offset++) {
      const mon = new Date(visibleMonday);
      mon.setDate(mon.getDate() + offset * 7);
      const days = [];
      for (let i = 0; i < 7; i++) {
        const d = new Date(mon);
        d.setDate(d.getDate() + i);
        const dateKey = formatDateKey(d);
        days.push({
          date: d,
          dateKey,
          dayNum: d.getDate(),
          isToday: dateKey === todayKey,
          eventCount: eventsByDay.get(dateKey) ?? 0
        });
      }
      weeks.push({
        offset,
        mondayKey: formatDateKey(mon),
        days
      });
    }
    return weeks;
  }, [visibleMonday, todayKey, eventsByDay]);

  // Midweek date determines visible month name and year (Thursday of ISO week)
  const midWeekDate = useMemo(() => {
    const d = new Date(visibleMonday);
    d.setDate(d.getDate() + 3);
    return d;
  }, [visibleMonday]);

  const monthName = midWeekDate.toLocaleDateString("ru-KZ", { month: "long" });
  const year = midWeekDate.getFullYear();

  const getStep = useCallback(() => {
    const width = viewportRef.current?.offsetWidth || 300;
    return width + PAGE_GAP;
  }, []);

  // Smooth slide to week with continuous transform and snap reset
  const slideToWeek = useCallback(
    (direction: 1 | -1 | 0) => {
      const track = trackRef.current;
      if (!track) return;
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const step = getStep();

      if (direction === 0) {
        track.style.transition = reduced ? "none" : "transform 240ms cubic-bezier(0.22, 1, 0.36, 1)";
        track.style.transform = `translate3d(${-step}px, 0, 0)`;
        return;
      }

      if (isAnimatingRef.current) return;
      isAnimatingRef.current = true;
      triggerTelegramImpact("light");

      const targetTransform =
        direction === 1
          ? `translate3d(${-2 * step}px, 0, 0)`
          : "translate3d(0px, 0, 0)";

      if (reduced) {
        setVisibleMonday((prev) => {
          const next = new Date(prev);
          next.setDate(next.getDate() + direction * 7);
          return next;
        });
        return;
      }

      track.style.transition = "transform 260ms cubic-bezier(0.22, 1, 0.36, 1)";
      track.style.transform = targetTransform;

      let finished = false;
      const cleanup = () => {
        if (finished) return;
        finished = true;
        track.removeEventListener("transitionend", onEnd);
        setVisibleMonday((prev) => {
          const next = new Date(prev);
          next.setDate(next.getDate() + direction * 7);
          return next;
        });
      };

      const onEnd = (e: TransitionEvent) => {
        if (e.target === track && e.propertyName === "transform") {
          cleanup();
        }
      };

      track.addEventListener("transitionend", onEnd);
      setTimeout(cleanup, 320);
    },
    [getStep]
  );

  // Synchronously reset track transform when visibleMonday updates (avoids frame flicker)
  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const step = getStep();
    track.style.transition = "none";
    track.style.transform = `translate3d(${-step}px, 0, 0)`;
    void track.offsetWidth;
    isAnimatingRef.current = false;
  }, [visibleMonday, getStep]);

  // Sync track position on mount and resize
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const applyPosition = () => {
      if (isAnimatingRef.current || dragRef.current?.isDragging) return;
      const w = viewport.offsetWidth;
      if (w > 0 && trackRef.current) {
        trackRef.current.style.transform = `translate3d(${-(w + PAGE_GAP)}px, 0, 0)`;
      }
    };
    applyPosition();
    const observer = new ResizeObserver(applyPosition);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);

  const handleResetToday = useCallback(() => {
    triggerTelegramImpact("light");
    setVisibleMonday(getMonday(new Date()));
    if (selectedDateFilter.startsWith("day:")) {
      onSelectDate("all");
    }
  }, [selectedDateFilter, onSelectDate]);

  const handleStepMonth = useCallback(
    (direction: 1 | -1) => {
      triggerTelegramImpact("light");
      setVisibleMonday((prev) => {
        const currentMid = new Date(prev);
        currentMid.setDate(currentMid.getDate() + 3);
        const targetYear = currentMid.getFullYear();
        const targetMonth = currentMid.getMonth() + direction;
        return getMonday(new Date(targetYear, targetMonth, 4));
      });
      if (selectedDateFilter.startsWith("day:")) {
        onSelectDate("all");
      }
    },
    [selectedDateFilter, onSelectDate]
  );

  const handleDayClick = (dateKey: string) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    triggerTelegramSelection();
    if (selectedDateFilter === `day:${dateKey}`) {
      onSelectDate("all");
    } else {
      onSelectDate(`day:${dateKey}`);
    }
  };

  const handleResetAll = () => {
    triggerTelegramSelection();
    onSelectDate("all");
  };

  // Pointer drag gestures for carousel swipe
  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary || event.button !== 0 || isAnimatingRef.current) return;
    suppressClickRef.current = false;
    dragRef.current = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      dx: 0,
      isDragging: false,
      startTime: performance.now()
    };
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== event.pointerId || isAnimatingRef.current) return;
    drag.dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;

    if (!drag.isDragging) {
      if (Math.abs(drag.dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dy) > Math.abs(drag.dx)) {
        dragRef.current = null;
        return;
      }
      drag.isDragging = true;
      suppressClickRef.current = true;
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {}
      if (trackRef.current) {
        trackRef.current.style.transition = "none";
      }
    }

    if (drag.isDragging && trackRef.current) {
      const step = getStep();
      trackRef.current.style.transform = `translate3d(${-step + drag.dx}px, 0, 0)`;
    }
  };

  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {}
    }
    if (!drag?.isDragging) return;

    const dt = Math.max(performance.now() - drag.startTime, 1);
    const velocity = drag.dx / dt;
    const width = viewportRef.current?.offsetWidth || 300;
    const threshold = Math.min(width * 0.22, 50);

    if (drag.dx <= -threshold || velocity <= -0.3) {
      slideToWeek(1);
    } else if (drag.dx >= threshold || velocity >= 0.3) {
      slideToWeek(-1);
    } else {
      slideToWeek(0);
    }
  };

  const onPointerCancel = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {}
    }
    const drag = dragRef.current;
    dragRef.current = null;
    if (drag?.isDragging) {
      slideToWeek(0);
    }
  };

  return (
    <section
      className="history-compact-calendar"
      data-testid="history-compact-calendar"
      aria-label="Компактный календарь истории"
    >
      <div className="history-compact-header">
        <div className="history-compact-month-pill" aria-label="Переключение месяца">
          <button
            type="button"
            className="history-compact-stepper-btn"
            onClick={() => handleStepMonth(-1)}
            aria-label="Предыдущий месяц"
            title="Предыдущий месяц"
          >
            <SystemSymbol name="chevron.backward" size={12} />
          </button>

          <button
            type="button"
            className="history-compact-month-btn"
            onClick={handleResetToday}
            title="Вернуться к текущему месяцу"
          >
            <span className="history-compact-month-name">{monthName}</span>
            <span className="history-compact-year">{year}</span>
          </button>

          <button
            type="button"
            className="history-compact-stepper-btn"
            onClick={() => handleStepMonth(1)}
            aria-label="Следующий месяц"
            title="Следующий месяц"
          >
            <SystemSymbol name="chevron.forward" size={12} />
          </button>
        </div>

        <div className="history-compact-nav-group">
          {selectedDateFilter !== "all" && (
            <button
              type="button"
              className="history-compact-reset-btn"
              onClick={handleResetAll}
            >
              Все даты
            </button>
          )}

          <button
            type="button"
            className="history-compact-nav-btn"
            onClick={() => slideToWeek(-1)}
            aria-label="Предыдущая неделя"
          >
            <SystemSymbol name="chevron.backward" size={14} />
          </button>

          <button
            type="button"
            className="history-compact-nav-btn"
            onClick={() => slideToWeek(1)}
            aria-label="Следующая неделя"
          >
            <SystemSymbol name="chevron.forward" size={14} />
          </button>

          {onClose && (
            <button
              type="button"
              className="history-compact-nav-btn is-close"
              onClick={onClose}
              aria-label="Закрыть календарь"
            >
              <SystemSymbol name="xmark" size={12} />
            </button>
          )}
        </div>
      </div>

      <div
        ref={viewportRef}
        className="history-compact-viewport"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
          onClickCapture={(event) => {
            if (!suppressClickRef.current) return;
            event.preventDefault();
            event.stopPropagation();
            suppressClickRef.current = false;
          }}
        >
          <div ref={trackRef} className="history-compact-track">
            {threeWeeks.map((week) => (
              <div key={week.offset} className="history-compact-page">
                <div className="history-compact-weekdays">
                  {WEEKDAY_NAMES.map((name) => (
                    <div key={name} className="history-compact-weekday">
                      {name}
                    </div>
                  ))}
                </div>

                <div className="history-compact-days-row">
                  {week.days.map((day) => {
                    const isSelected = selectedDateFilter === `day:${day.dateKey}`;
                    return (
                      <button
                        key={day.dateKey}
                        type="button"
                        className={`history-compact-day-cell${day.eventCount > 0 ? " has-events" : ""}${isSelected ? " is-selected" : ""}${day.isToday ? " is-today" : ""}`}
                        onClick={() => handleDayClick(day.dateKey)}
                        aria-label={`${day.dayNum} ${monthName}${day.eventCount ? `, ${day.eventCount} событий` : ""}`}
                        aria-pressed={isSelected}
                      >
                        {day.eventCount > 0 ? (
                          <span className="history-compact-badge" aria-hidden="true">
                            {day.eventCount}
                          </span>
                        ) : null}
                        <span className="history-compact-day-num">{day.dayNum}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
  );
}
