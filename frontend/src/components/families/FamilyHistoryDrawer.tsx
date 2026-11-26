import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { SystemSymbol } from "../SystemSymbol";
import { HistoryCalendar } from "./HistoryCalendar";
import { triggerTelegramImpact, triggerTelegramSelection } from "../../telegram";
import type { FamilyAuditLog } from "../../types";
import {
  type AuditFilterType,
  filterAuditLogs,
  getAuditActionSummary,
  getAuditCategoryCounts,
  getAuditIconConfig,
  formatAuditTime,
  groupAuditLogsByMonth
} from "./historyUtils";

const SHEET_EXIT_MS = 240;

interface FamilyHistoryDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  logs: FamilyAuditLog[];
  serviceSlug?: string | null;
  serviceName?: string | null;
  familyType?: "subscription" | "tariff";
}

export function FamilyHistoryDrawer({
  isOpen,
  onClose,
  logs,
  serviceSlug,
  serviceName,
  familyType
}: FamilyHistoryDrawerProps) {
  const [rendered, setRendered] = useState(isOpen);
  const [active, setActive] = useState(false);
  const [closing, setClosing] = useState(false);
  const [pull, setPull] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const [categoryFilter, setCategoryFilter] = useState<AuditFilterType>("all");
  const [dateFilter, setDateFilter] = useState<string>("all");
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [isScrolling, setIsScrolling] = useState(false);
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);

  const pullRef = useRef(0);
  const pullStartRef = useRef<number | null>(null);
  const exitTimerRef = useRef<number | null>(null);
  const scrollTimerRef = useRef<number | null>(null);
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const segmentedRef = useRef<HTMLDivElement | null>(null);
  const wasScrubbedRef = useRef(false);

  const handleClose = useCallback(() => {
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (isOpen) {
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
      setRendered(true);
      setClosing(false);
      const raf = window.requestAnimationFrame(() => {
        setActive(true);
      });
      return () => window.cancelAnimationFrame(raf);
    } else if (rendered) {
      setActive(false);
      setClosing(true);
      const delay =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
          ? 0
          : SHEET_EXIT_MS;

      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
      }
      exitTimerRef.current = window.setTimeout(() => {
        exitTimerRef.current = null;
        setRendered(false);
        setClosing(false);
        setPull(0);
      }, delay);
    }
  }, [isOpen, rendered]);

  useEffect(() => {
    return () => {
      if (exitTimerRef.current !== null) window.clearTimeout(exitTimerRef.current);
      if (scrollTimerRef.current !== null) window.clearTimeout(scrollTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!rendered) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        handleClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [handleClose, rendered]);

  const startDrag = (clientY: number, isDirectPull: boolean) => {
    pullStartRef.current = clientY;
    pullRef.current = 0;
    const initialScroll = timelineRef.current?.scrollTop ?? 0;

    const handlePointerMove = (moveEv: PointerEvent) => {
      if (pullStartRef.current === null) return;
      const delta = moveEv.clientY - pullStartRef.current;

      if (isDirectPull) {
        const pullDelta = Math.max(0, delta);
        pullRef.current = pullDelta;
        setPull(pullDelta);
      } else {
        if (delta > 0 && initialScroll <= 0) {
          pullRef.current = delta;
          setPull(delta);
        } else if (timelineRef.current && moveEv.pointerType === "mouse") {
          pullRef.current = 0;
          setPull(0);
          timelineRef.current.scrollTop = initialScroll - delta;
        }
      }
    };

    const handlePointerUp = () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
      document.body.style.cursor = "";
      setIsDragging(false);

      const finalPull = pullRef.current;
      pullStartRef.current = null;
      pullRef.current = 0;

      if (finalPull > 40) {
        handleClose();
      } else {
        setPull(0);
      }
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    document.body.style.cursor = "grabbing";
    setIsDragging(true);
  };

  const categoryCounts = useMemo(() => getAuditCategoryCounts(logs), [logs]);

  const filterOptions: { id: AuditFilterType; label: string; count: number }[] = [
    { id: "all", label: "Все", count: logs.length },
    { id: "payments", label: "Платежи", count: categoryCounts.payments },
    { id: "members", label: "Участники", count: categoryCounts.members },
    { id: "settings", label: "Настройки", count: categoryCounts.settings }
  ];
  const activeFilterIndex = Math.max(
    0,
    filterOptions.findIndex((opt) => opt.id === categoryFilter)
  );

  const onSegmentedPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || !segmentedRef.current) return;
    e.stopPropagation();
    const rect = segmentedRef.current.getBoundingClientRect();
    const startX = e.clientX;
    let moved = false;
    let lastIdx = activeFilterIndex;

    const updateFromClientX = (clientX: number) => {
      const rel = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      const floatIdx = Math.max(0, Math.min(3, rel * 4 - 0.5));
      const snapIdx = Math.max(0, Math.min(3, Math.floor(rel * 4)));
      setScrubIndex(floatIdx);
      if (snapIdx !== lastIdx) {
        lastIdx = snapIdx;
        triggerTelegramSelection();
        setCategoryFilter(filterOptions[snapIdx].id);
      }
    };

    const handleMove = (moveEv: PointerEvent) => {
      if (!moved && Math.abs(moveEv.clientX - startX) < 5) return;
      moved = true;
      wasScrubbedRef.current = true;
      updateFromClientX(moveEv.clientX);
    };

    const handleUp = () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      setScrubIndex(null);
      window.setTimeout(() => {
        wasScrubbedRef.current = false;
      }, 40);
    };

    window.addEventListener("pointermove", handleMove, { passive: true });
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
  };

  const onTopPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest(".history-close-btn, .history-calendar-toggle-btn, .history-filter-segmented, .history-filter-tab, .history-filter-anchor, .sm-market-filter-chip, .sm-market-filter-menu, .history-calendar-popover")) return;
    if (e.button !== 0) return;
    e.preventDefault();
    startDrag(e.clientY, true);
  };

  const onTimelinePointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const startX = e.clientX;
    const startY = e.clientY;
    const startIdx = activeFilterIndex;
    const initialScroll = timelineRef.current?.scrollTop ?? 0;
    let axis: "x" | "y" | null = null;
    let lastIdx = startIdx;

    const handleMove = (moveEv: PointerEvent) => {
      const dx = moveEv.clientX - startX;
      const dy = moveEv.clientY - startY;

      if (axis === null) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        axis = Math.abs(dx) > Math.abs(dy) * 1.15 ? "x" : "y";
        if (axis === "y" && moveEv.pointerType !== "touch" && initialScroll <= 0) {
          pullStartRef.current = startY;
          setIsDragging(true);
        }
      }

      if (axis === "x") {
        const floatIdx = Math.max(0, Math.min(3, startIdx + dx / 85));
        setScrubIndex(floatIdx);
        if (Math.abs(dx) > 36) {
          const steps = Math.trunc(dx / 85) || (dx > 0 ? 1 : -1);
          const nextIdx = Math.max(0, Math.min(3, startIdx + steps));
          if (nextIdx !== lastIdx) {
            lastIdx = nextIdx;
            triggerTelegramSelection();
            setCategoryFilter(filterOptions[nextIdx].id);
          }
        }
      } else if (axis === "y" && moveEv.pointerType !== "touch") {
        if (dy > 0 && initialScroll <= 0) {
          pullRef.current = dy;
          setPull(dy);
        } else if (timelineRef.current) {
          pullRef.current = 0;
          setPull(0);
          timelineRef.current.scrollTop = initialScroll - dy;
        }
      }
    };

    const handleUp = () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      setScrubIndex(null);
      if (axis === "y") {
        setIsDragging(false);
        const finalPull = pullRef.current;
        pullStartRef.current = null;
        pullRef.current = 0;
        if (finalPull > 40) {
          handleClose();
        } else {
          setPull(0);
        }
      }
    };

    window.addEventListener("pointermove", handleMove, { passive: true });
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
  };

  const filteredLogs = filterAuditLogs(logs, categoryFilter, dateFilter);
  const monthGroups = groupAuditLogsByMonth(filteredLogs);

  const portalTarget =
    typeof document !== "undefined"
      ? (document.querySelector(".app-shell") ?? document.body)
      : null;

  if (!rendered) {
    return null;
  }

  const sheet = (
    <div
      className={`history-drawer-overlay${active && !closing ? " is-active" : ""}${closing ? " is-closing" : ""}`}
      style={isDragging && pull > 0 ? { opacity: Math.max(0.15, 1 - pull / 350) } : undefined}
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="История семьи"
      data-testid="family-history-drawer"
    >
      <div
        className="history-drawer-sheet"
        style={isDragging && pull > 0 ? { transform: `translate3d(0, ${pull}px, 0)`, transition: "none" } : undefined}
      >
        <div className="history-top-zone" onPointerDown={onTopPointerDown}>
          <div className="history-handle" aria-hidden="true" />

          <div className="history-drawer-header">
            <div className="history-header-copy">
              <div className="history-title-row">
                <h2 className="history-title">История семьи</h2>
              </div>
              <p className="history-subtitle">{serviceName || "События, заявки и платежи"}</p>
            </div>

            <div className="history-header-actions">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  triggerTelegramSelection();
                  setCalendarOpen((prev) => !prev);
                }}
                className={`history-calendar-toggle-btn${calendarOpen ? " is-open" : ""}${dateFilter !== "all" ? " has-filter" : ""}`}
                aria-label={calendarOpen ? "Скрыть календарь" : "Открыть календарь"}
                aria-pressed={calendarOpen}
              >
                <SystemSymbol name="calendar" size={16} />
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleClose();
                }}
                className="history-close-btn"
                aria-label="Закрыть историю"
              >
                <SystemSymbol name="xmark" size={16} />
              </button>
            </div>
          </div>

          <div
            className={`history-calendar-collapse${calendarOpen ? " is-open" : ""}`}
            aria-hidden={!calendarOpen}
          >
            <HistoryCalendar
              logs={logs}
              selectedDateFilter={dateFilter}
              onSelectDate={(newFilter) => setDateFilter(newFilter)}
              serviceSlug={serviceSlug}
              serviceName={serviceName}
              familyType={familyType}
            />
          </div>
        </div>

        {logs.length > 0 && (
          <div
            className="history-filter-segmented"
            ref={segmentedRef}
            onPointerDown={onSegmentedPointerDown}
            role="tablist"
            aria-label="Фильтр событий"
          >
            <span
              className={`history-filter-glider${scrubIndex !== null ? " is-scrubbing" : ""}`}
              aria-hidden="true"
              style={{
                transform: `translate3d(${(scrubIndex ?? activeFilterIndex) * 100}%, 0, 0)`
              }}
            />
            {filterOptions.map((opt) => {
              const isSelected = categoryFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  className={`history-filter-tab${isSelected ? " is-active" : ""}${opt.count === 0 && opt.id !== "all" ? " is-empty" : ""}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (wasScrubbedRef.current) {
                      wasScrubbedRef.current = false;
                      return;
                    }
                    if (!isSelected) {
                      triggerTelegramSelection();
                      setCategoryFilter(opt.id);
                    }
                  }}
                >
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {filteredLogs.length === 0 ? (
          <div className="history-empty-state" onPointerDown={onTimelinePointerDown}>
            <p className="history-empty-text">
              {logs.length === 0
                ? "История появится после первых действий по семье."
                : "Нет событий в выбранной категории или за выбранный период."}
            </p>
            {logs.length > 0 && (categoryFilter !== "all" || dateFilter !== "all") && (
              <button
                type="button"
                className="sm-market-filter-chip is-active history-empty-reset"
                onClick={() => {
                  triggerTelegramImpact("light");
                  setCategoryFilter("all");
                  setDateFilter("all");
                }}
              >
                Показать все события ({logs.length})
              </button>
            )}
          </div>
        ) : (
          <div className={`history-timeline-wrap${isScrolling ? " is-scrolling" : ""}`}>
            <div
              className="history-events-timeline"
              ref={timelineRef}
              onPointerDown={onTimelinePointerDown}
              onScroll={() => {
                setIsScrolling(true);
                if (scrollTimerRef.current !== null) {
                  window.clearTimeout(scrollTimerRef.current);
                }
                scrollTimerRef.current = window.setTimeout(() => {
                  setIsScrolling(false);
                }, 140);
              }}
            >
              {monthGroups.map((group) => (
                <div className="history-month-section" key={group.month}>
                  <div className="history-month-divider">
                    <span className="history-month-label">{group.month}</span>
                    <span className="history-month-badge">{group.logs.length}</span>
                  </div>
                  <div className="history-month-events">
                    {group.logs.map((log) => {
                      const { icon, tone } = getAuditIconConfig(log.action, log.details);
                      const title = getAuditActionSummary(log);

                      return (
                        <div className="history-event-card" key={log.id}>
                          <div className={`history-event-icon-squircle is-${tone}`}>
                            <SystemSymbol name={icon} size={15} />
                          </div>
                          <div className="history-event-info">
                            <span className="history-event-title">{title}</span>
                          </div>
                          <span className="history-event-time">
                            {formatAuditTime(log.created_at)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
            <div className="history-timeline-scrim-bottom" aria-hidden="true" />
          </div>
        )}
      </div>
    </div>
  );

  return portalTarget ? createPortal(sheet, portalTarget) : sheet;
}
