import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { Calendar, I18nProvider } from "@heroui/react";
import { CalendarDate } from "@internationalized/date";

import { ServiceLogo } from "../branding";
import { SystemSymbol } from "../SystemSymbol";
import { familyTitle } from "../../format";
import { useCalendarSwipe } from "../../hooks/useCalendarSwipe";
import { peekTransformTrack, useSwipePeekSchedule } from "../../hooks/useSwipePeekHint";
import { triggerTelegramImpact } from "../../telegram";
import type { MyFamily } from "../../types";
import { CalendarMonthPreview } from "./CalendarMonthPreview";

export type PaymentCalendarEvent = {
  dateKey: string;
  family: MyFamily;
};

export function parseCalendarDate(value: string) {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  return { year, month: month - 1, day };
}

export function calendarMonthKey(year: number, month: number) {
  return year * 12 + month;
}

export function calendarDateKey(year: number, month: number, day: number) {
  return [year, String(month + 1).padStart(2, "0"), String(day).padStart(2, "0")].join("-");
}

export function calendarMonthStart(value: Date) {
  return new Date(value.getFullYear(), value.getMonth(), 1);
}

export function calendarDateValue(value: string | null) {
  if (!value) return null;
  const { year, month, day } = parseCalendarDate(value);
  return new CalendarDate(year, month + 1, day);
}

export function calendarDateKeyFromValue(value: CalendarDate) {
  return calendarDateKey(value.year, value.month - 1, value.day);
}

export function calendarDayLabel(value: string) {
  const { year, month, day } = parseCalendarDate(value);
  return new Intl.DateTimeFormat("ru-KZ", {
    day: "numeric",
    month: "long"
  }).format(new Date(year, month, day));
}

export function getCalendarInitialMonth(families: MyFamily[]) {
  const nextPayment = [...families]
    .filter((item) => !["closed"].includes(item.family.status))
    .sort((left, right) => left.family.next_payment_date.localeCompare(right.family.next_payment_date))[0]
    ?.family.next_payment_date;
  if (!nextPayment) return calendarMonthStart(new Date());
  const { year, month } = parseCalendarDate(nextPayment);
  return new Date(year, month, 1);
}

export function getPaymentCalendarEvents(families: MyFamily[], visibleMonth: Date): PaymentCalendarEvent[] {
  const year = visibleMonth.getFullYear();
  const month = visibleMonth.getMonth();
  const visibleKey = calendarMonthKey(year, month);
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  return families.flatMap((item) => {
    const family = item.family;
    if (!["active", "full", "closing"].includes(family.status)) return [];

    const nextPayment = parseCalendarDate(family.next_payment_date);
    const nextPaymentKey = calendarMonthKey(nextPayment.year, nextPayment.month);
    if (visibleKey < nextPaymentKey) return [];
    if (family.period === "yearly" && month !== nextPayment.month) return [];

    const day = Math.min(nextPayment.day, daysInMonth);
    return [{
      dateKey: calendarDateKey(year, month, day),
      family: item
    }];
  });
}

export function PaymentCalendar({
  families,
  isOpen = true,
  jumpToNearestNonce = 0,
  onSummaryChange
}: {
  families: MyFamily[];
  isOpen?: boolean;
  jumpToNearestNonce?: number;
  onSummaryChange?: (summary: { eventCount: number; isAwayFromNearest: boolean }) => void;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const activePaneRef = useRef<HTMLDivElement>(null);
  const motionRef = useRef<Animation | null>(null);
  const swipedCommitRef = useRef(false);
  const [visibleMonth, setVisibleMonth] = useState(() => getCalendarInitialMonth(families));
  const [viewportHeight, setViewportHeight] = useState<number | null>(null);
  const previousMonthRef = useRef(visibleMonth.getTime());

  useLayoutEffect(() => {
    const previous = previousMonthRef.current;
    previousMonthRef.current = visibleMonth.getTime();
    const track = trackRef.current;
    if (!track || previous === visibleMonth.getTime()) return;
    motionRef.current?.cancel();
    motionRef.current = null;
    // Always re-center the 3-pane track onto the newly rendered current month before paint.
    track.style.transform = "";
    if (swipedCommitRef.current) {
      swipedCommitRef.current = false;
      return;
    }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;
    const step = (viewportRef.current?.clientWidth ?? 320) + 12;
    const direction = visibleMonth.getTime() > previous ? 1 : -1;
    motionRef.current = track.animate(
      [
        { transform: `translate3d(${-step + direction * step}px, 0, 0)` },
        { transform: `translate3d(${-step}px, 0, 0)` }
      ],
      { duration: 260, easing: "cubic-bezier(.22, 1, .36, 1)" }
    );
    return () => motionRef.current?.cancel();
  }, [visibleMonth]);

  const [focusedValue, setFocusedValue] = useState(() => {
    const initialMonth = getCalendarInitialMonth(families);
    return new CalendarDate(initialMonth.getFullYear(), initialMonth.getMonth() + 1, 1);
  });
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [isSelectionOpen, setIsSelectionOpen] = useState(false);
  const [displayEvents, setDisplayEvents] = useState<PaymentCalendarEvent[]>([]);
  const selectionListRef = useRef<HTMLDivElement | null>(null);

  const isDraggingRef = useRef<() => boolean>(() => false);
  const { cancelPeek, markUsed } = useSwipePeekSchedule({
    key: "payment-calendar",
    enabled: isOpen && !isSelectionOpen,
    elementRef: viewportRef,
    delayMs: 2800,
    onPeek: () => {
      const track = trackRef.current;
      if (!track || isDraggingRef.current()) return false;
      const step = (viewportRef.current?.clientWidth ?? 320) + 12;
      motionRef.current?.cancel();
      const anim = peekTransformTrack(
        track,
        `translate3d(${-step}px, 0, 0)`,
        `translate3d(${-step - 24}px, 0, 0)`
      );
      motionRef.current = anim;
      return () => anim.cancel();
    }
  });
  const events = getPaymentCalendarEvents(families, visibleMonth);
  const eventsByDate = new Map<string, PaymentCalendarEvent[]>();

  for (const event of events) {
    const current = eventsByDate.get(event.dateKey) ?? [];
    current.push(event);
    eventsByDate.set(event.dateKey, current);
  }

  useEffect(() => {
    setSelectedDateKey(null);
    setIsSelectionOpen(false);
  }, [visibleMonth]);

  useLayoutEffect(() => {
    const pane = activePaneRef.current;
    if (!pane) return;
    const measure = () => {
      const next = Math.ceil(pane.getBoundingClientRect().height);
      if (next > 0) setViewportHeight(next);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(pane);
    return () => observer.disconnect();
  }, [visibleMonth, isSelectionOpen, isOpen]);

  const year = visibleMonth.getFullYear();
  const month = visibleMonth.getMonth();
  const total = events.reduce((sum, event) => sum + event.family.family.member_share_kzt, 0);
  const today = new Date();
  const isCurrentMonth = today.getFullYear() === year && today.getMonth() === month;
  const nearestMonth = getCalendarInitialMonth(families);
  const isAwayFromNearest =
    calendarMonthKey(year, month) !==
    calendarMonthKey(nearestMonth.getFullYear(), nearestMonth.getMonth());

  const prevJumpNonceRef = useRef(jumpToNearestNonce);
  useEffect(() => {
    if (prevJumpNonceRef.current === jumpToNearestNonce) return;
    prevJumpNonceRef.current = jumpToNearestNonce;
    const target = getCalendarInitialMonth(families);
    setFocusedValue(new CalendarDate(target.getFullYear(), target.getMonth() + 1, 1));
    setVisibleMonth(target);
    setIsSelectionOpen(false);
    setSelectedDateKey(null);
  }, [families, jumpToNearestNonce]);

  useEffect(() => {
    onSummaryChange?.({
      eventCount: events.length,
      isAwayFromNearest
    });
  }, [events.length, isAwayFromNearest, onSummaryChange]);

  useEffect(() => {
    if (!displayEvents.length || !isSelectionOpen) return;
    const el = selectionListRef.current;
    if (!el) return;
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReducedMotion) return;

    const items = el.querySelectorAll(".cal-week-event-card");
    if (items.length) {
      gsap.fromTo(
        items,
        { opacity: 0, y: 10, scale: 0.98 },
        { opacity: 1, y: 0, scale: 1, duration: 0.28, stagger: 0.04, ease: "power2.out", overwrite: "auto" }
      );
    }
  }, [selectedDateKey, isSelectionOpen, displayEvents.length]);

  function handleCalendarFocusChange(value: CalendarDate) {
    setFocusedValue(value);
    const nextMonth = new Date(value.year, value.month - 1, 1);
    if (calendarMonthKey(nextMonth.getFullYear(), nextMonth.getMonth()) !== calendarMonthKey(year, month)) {
      setVisibleMonth(nextMonth);
    }
  }

  function handleCalendarDayClick(value: CalendarDate) {
    const dateKey = calendarDateKeyFromValue(value);
    const dayEvents = eventsByDate.get(dateKey);
    if (!dayEvents || dayEvents.length === 0) return;
    triggerTelegramImpact("light");
    if (selectedDateKey === dateKey && isSelectionOpen) {
      setIsSelectionOpen(false);
      setSelectedDateKey(null);
      return;
    }
    setDisplayEvents(dayEvents);
    setSelectedDateKey(dateKey);
    setIsSelectionOpen(true);
  }

  function handleToday() {
    const current = new Date();
    setFocusedValue(new CalendarDate(current.getFullYear(), current.getMonth() + 1, current.getDate()));
    setVisibleMonth(calendarMonthStart(current));
    setIsSelectionOpen(false);
    setSelectedDateKey(null);
  }

  const prevMonthDate = new Date(year, month - 1, 1);
  const nextMonthDate = new Date(year, month + 1, 1);

  const calendarSwipe = useCalendarSwipe({
    viewportRef,
    trackRef,
    motionRef,
    onCancelPeek: cancelPeek,
    onSwipeMonth: (direction) => {
      markUsed();
      swipedCommitRef.current = true;
      handleCalendarFocusChange(
        new CalendarDate(year, month + 1, 1).add({ months: direction })
      );
    }
  });
  isDraggingRef.current = calendarSwipe.isDragging;

  return (
    <section
      className={`my-payment-calendar${isSelectionOpen ? " is-week-mode" : ""}`}
      data-testid="my-payment-calendar"
      aria-label="Календарь платежей"
      onPointerDownCapture={calendarSwipe.onPointerDownCapture}
      onClickCapture={calendarSwipe.onClickCapture}
    >
      <I18nProvider locale="ru-KZ">
        <Calendar
          className="my-payment-calendar-hero"
          aria-label="Платежи по семьям"
          firstDayOfWeek="mon"
          focusedValue={focusedValue}
          onFocusChange={handleCalendarFocusChange}
          value={calendarDateValue(selectedDateKey)}
          onChange={() => undefined}
        >
          <Calendar.Header className="my-payment-calendar-calendar-header">
            <div className="my-payment-calendar-month-heading">
              <button
                type="button"
                className="my-payment-calendar-month-button"
                aria-label={`${visibleMonth.toLocaleDateString("ru-KZ", { month: "long", year: "numeric" })}. ${isCurrentMonth ? "Текущий месяц" : "Вернуться к текущему месяцу"}`}
                onClick={handleToday}
              >
                <span className="my-payment-calendar-month-name">{visibleMonth.toLocaleDateString("ru-KZ", { month: "long" })}</span>
                <span className="my-payment-calendar-year">{year}</span>
              </button>
            </div>
            <div className={`my-payment-calendar-total${events.length ? "" : " is-empty"}`}>
              <span>Итого</span>
              <strong>{events.length ? `${total.toLocaleString("ru-KZ")} ₸` : "Нет платежей"}</strong>
            </div>
            <Calendar.NavButton slot="previous" aria-label="Предыдущий месяц" />
            <Calendar.NavButton slot="next" aria-label="Следующий месяц" />
          </Calendar.Header>
          <div
            ref={viewportRef}
            className="my-calendar-month-viewport"
            style={viewportHeight ? { height: `${viewportHeight}px` } : undefined}
          >
            <div ref={trackRef} className="my-calendar-month-track">
              <div className="my-calendar-month-pane" aria-hidden="true">
                <CalendarMonthPreview monthDate={prevMonthDate} families={families} />
              </div>
              <div ref={activePaneRef} className="my-calendar-month-pane">
              <Calendar.Grid weekdayStyle="short">
                <Calendar.GridHeader>
                  {(day) => <Calendar.HeaderCell>{day}</Calendar.HeaderCell>}
                </Calendar.GridHeader>
                <Calendar.GridBody>
                  {(date) => {
                    const dateKey = calendarDateKeyFromValue(date);
                    const dayEvents = eventsByDate.get(dateKey) ?? [];
                    const previewEvent = dayEvents.find((event) => {
                      const serviceSlug = event.family.family.service_slug?.toLowerCase() ?? "";
                      const serviceName = event.family.family.service_name?.toLowerCase() ?? "";
                      return serviceSlug.includes("youtube") || serviceName.includes("youtube");
                    }) ?? dayEvents[0];
                    const dayLabel = dayEvents.length
                      ? `${calendarDayLabel(dateKey)}: ${dayEvents.map((event) => familyTitle(event.family.family)).join(", ")}`
                      : calendarDayLabel(dateKey);
                    const eventDescriptionId = `my-payment-calendar-date-${dateKey}`;

                    const isSelected = selectedDateKey === dateKey;
                    return (
                      <Calendar.Cell
                        date={date}
                        className={`my-payment-calendar-hero-cell${dayEvents.length ? " has-event" : ""}${isSelected ? " is-active-day" : ""}`}
                        aria-label={dayLabel}
                        aria-describedby={dayEvents.length ? eventDescriptionId : undefined}
                        onClick={() => handleCalendarDayClick(date)}
                      >
                        {({ formattedDate, isOutsideMonth }) => (
                          <>
                            <span className="my-payment-calendar-event-logos">
                              {previewEvent ? (
                                <ServiceLogo
                                  key={previewEvent.family.family.id}
                                  serviceSlug={previewEvent.family.family.service_slug}
                                  serviceName={previewEvent.family.family.service_name}
                                  familyType={previewEvent.family.family.family_type}
                                  size={32}
                                />
                              ) : null}
                            </span>
                            {dayEvents.length > 1 ? <small className="my-payment-calendar-extra-count">{dayEvents.length - 1}</small> : null}
                            <span className="my-payment-calendar-day-number">
                              {isOutsideMonth ? "" : formattedDate}
                            </span>
                            {dayEvents.length ? (
                              <span id={eventDescriptionId} className="sr-only">
                                {dayEvents.map((event) => familyTitle(event.family.family)).join(", ")}
                              </span>
                            ) : null}
                          </>
                        )}
                      </Calendar.Cell>
                    );
                  }}
                </Calendar.GridBody>
              </Calendar.Grid>
              </div>
              <div className="my-calendar-month-pane" aria-hidden="true">
                <CalendarMonthPreview monthDate={nextMonthDate} families={families} />
              </div>
            </div>
          </div>
        </Calendar>
      </I18nProvider>

      <div
        className={`cal-week-events-wrap${isSelectionOpen && displayEvents.length > 0 ? " is-open" : ""}`}
        aria-hidden={!isSelectionOpen || displayEvents.length === 0}
      >
        <div className="cal-week-events-inner" ref={selectionListRef}>
          {displayEvents.map((event) => (
            <div className="cal-week-event-card" key={event.family.family.id}>
              <ServiceLogo
                serviceSlug={event.family.family.service_slug}
                serviceName={event.family.family.service_name}
                familyType={event.family.family.family_type}
                size={36}
              />
              <div className="cal-week-event-info">
                <div className="cal-week-event-title">{familyTitle(event.family.family)}</div>
                <div className="cal-week-event-kind">
                  {event.family.family.family_type === "tariff" ? "Семейный тариф" : "Семейная подписка"}
                </div>
              </div>
              <div className="cal-week-event-price">
                <strong>{event.family.family.member_share_kzt.toLocaleString("ru-KZ")} ₸</strong>
                <span>в месяц</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
