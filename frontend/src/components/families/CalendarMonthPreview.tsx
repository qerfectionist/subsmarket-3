import { ServiceLogo } from "../branding";
import { familyTitle } from "../../format";
import type { MyFamily } from "../../types";
import {
  calendarDateKey,
  calendarDayLabel,
  getPaymentCalendarEvents,
  type PaymentCalendarEvent
} from "./PaymentCalendar";

const WEEKDAYS = ["пн", "вт", "ср", "чт", "пт", "сб", "вс"] as const;

type CalendarCellDay = {
  year: number;
  month: number;
  day: number;
  isOutsideMonth: boolean;
};

function buildMonthWeeks(monthDate: Date): CalendarCellDay[][] {
  const year = monthDate.getFullYear();
  const month = monthDate.getMonth();
  const firstDay = new Date(year, month, 1);
  // Monday = 0 ... Sunday = 6
  const leadDays = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const totalCells = Math.ceil((leadDays + daysInMonth) / 7) * 7;

  const cells: CalendarCellDay[] = [];
  for (let i = 0; i < totalCells; i += 1) {
    const date = new Date(year, month, 1 - leadDays + i);
    cells.push({
      year: date.getFullYear(),
      month: date.getMonth(),
      day: date.getDate(),
      isOutsideMonth: date.getMonth() !== month
    });
  }

  const weeks: CalendarCellDay[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }
  return weeks;
}

function pickPreviewEvent(dayEvents: PaymentCalendarEvent[]) {
  return (
    dayEvents.find((event) => {
      const slug = event.family.family.service_slug?.toLowerCase() ?? "";
      const name = event.family.family.service_name?.toLowerCase() ?? "";
      return slug.includes("youtube") || name.includes("youtube");
    }) ?? dayEvents[0]
  );
}

/**
 * Native zero-dependency month grid shared between the active interactive pane
 * and the adjacent prev/next swipe panes.
 */
export function CalendarMonthGrid({
  monthDate,
  families,
  interactive = false,
  selectedDateKey = null,
  onSelectDay
}: {
  monthDate: Date;
  families: MyFamily[];
  interactive?: boolean;
  selectedDateKey?: string | null;
  onSelectDay?: (dateKey: string) => void;
}) {
  const events = getPaymentCalendarEvents(families, monthDate);
  const eventsByDate = new Map<string, PaymentCalendarEvent[]>();
  for (const event of events) {
    const list = eventsByDate.get(event.dateKey) ?? [];
    list.push(event);
    eventsByDate.set(event.dateKey, list);
  }

  const weeks = buildMonthWeeks(monthDate);
  const now = new Date();
  const todayKey = calendarDateKey(now.getFullYear(), now.getMonth(), now.getDate());

  return (
    <table
      className="calendar__grid"
      role={interactive ? "grid" : "presentation"}
      aria-hidden={interactive ? undefined : true}
    >
      <thead className="calendar__grid-header">
        <tr>
          {WEEKDAYS.map((day) => (
            <th key={day} scope="col" className="calendar__header-cell">
              {day}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="calendar__grid-body">
        {weeks.map((week, weekIndex) => (
          <tr key={weekIndex}>
            {week.map((cell) => {
              const dateKey = calendarDateKey(cell.year, cell.month, cell.day);
              const dayEvents = cell.isOutsideMonth ? [] : (eventsByDate.get(dateKey) ?? []);
              const previewEvent = pickPreviewEvent(dayEvents);
              const isToday = !cell.isOutsideMonth && dateKey === todayKey;
              const isSelected = interactive && !cell.isOutsideMonth && selectedDateKey === dateKey;
              const cellClassName = `calendar__cell my-payment-calendar-hero-cell${dayEvents.length ? " has-event" : ""}${isSelected ? " is-active-day" : ""}`;

              if (!interactive || cell.isOutsideMonth) {
                return (
                  <td key={dateKey}>
                    <div
                      className={cellClassName}
                      data-outside-month={cell.isOutsideMonth ? "true" : undefined}
                      data-today={isToday ? "true" : undefined}
                      aria-hidden={cell.isOutsideMonth ? true : undefined}
                    >
                      <span className="my-payment-calendar-event-logos">
                        {previewEvent ? (
                          <ServiceLogo
                            serviceSlug={previewEvent.family.family.service_slug}
                            serviceName={previewEvent.family.family.service_name}
                            familyType={previewEvent.family.family.family_type}
                            size={32}
                          />
                        ) : null}
                      </span>
                      {dayEvents.length > 1 ? (
                        <small className="my-payment-calendar-extra-count">{dayEvents.length - 1}</small>
                      ) : null}
                      <span className="my-payment-calendar-day-number">
                        {cell.isOutsideMonth ? "" : cell.day}
                      </span>
                    </div>
                  </td>
                );
              }

              const dayLabel = dayEvents.length
                ? `${calendarDayLabel(dateKey)}: ${dayEvents.map((event) => familyTitle(event.family.family)).join(", ")}`
                : calendarDayLabel(dateKey);
              const eventDescriptionId = `my-payment-calendar-date-${dateKey}`;

              return (
                <td key={dateKey} role="gridcell" aria-selected={isSelected}>
                  <button
                    type="button"
                    className={cellClassName}
                    data-today={isToday ? "true" : undefined}
                    data-selected={isSelected ? "true" : undefined}
                    aria-label={dayLabel}
                    aria-pressed={dayEvents.length ? isSelected : undefined}
                    aria-describedby={dayEvents.length ? eventDescriptionId : undefined}
                    onClick={() => onSelectDay?.(dateKey)}
                  >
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
                    {dayEvents.length > 1 ? (
                      <small className="my-payment-calendar-extra-count">{dayEvents.length - 1}</small>
                    ) : null}
                    <span className="my-payment-calendar-day-number">{cell.day}</span>
                    {dayEvents.length ? (
                      <span id={eventDescriptionId} className="sr-only">
                        {dayEvents.map((event) => familyTitle(event.family.family)).join(", ")}
                      </span>
                    ) : null}
                  </button>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function CalendarMonthPreview({
  monthDate,
  families
}: {
  monthDate: Date;
  families: MyFamily[];
}) {
  return <CalendarMonthGrid monthDate={monthDate} families={families} interactive={false} />;
}
