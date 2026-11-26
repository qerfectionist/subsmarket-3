import { ServiceLogo } from "../branding";
import type { MyFamily } from "../../types";
import { calendarDateKey, getPaymentCalendarEvents, type PaymentCalendarEvent } from "./PaymentCalendar";

const WEEKDAYS = ["пн", "вт", "ср", "чт", "пт", "сб", "вс"] as const;

type PreviewDay = {
  year: number;
  month: number;
  day: number;
  isOutsideMonth: boolean;
};

function buildMonthWeeks(monthDate: Date): PreviewDay[][] {
  const year = monthDate.getFullYear();
  const month = monthDate.getMonth();
  const firstDay = new Date(year, month, 1);
  // Monday = 0 ... Sunday = 6
  const leadDays = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const totalCells = Math.ceil((leadDays + daysInMonth) / 7) * 7;

  const cells: PreviewDay[] = [];
  for (let i = 0; i < totalCells; i += 1) {
    const date = new Date(year, month, 1 - leadDays + i);
    cells.push({
      year: date.getFullYear(),
      month: date.getMonth(),
      day: date.getDate(),
      isOutsideMonth: date.getMonth() !== month
    });
  }

  const weeks: PreviewDay[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }
  return weeks;
}

/**
 * Lightweight visual twin of the HeroUI Calendar.Grid used for adjacent prev/next
 * months inside the horizontal swipe track so the incoming month is visible immediately.
 */
export function CalendarMonthPreview({
  monthDate,
  families
}: {
  monthDate: Date;
  families: MyFamily[];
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
    <table className="calendar__grid" role="presentation" aria-hidden="true">
      <thead className="calendar__grid-header">
        <tr>
          {WEEKDAYS.map((day) => (
            <th key={day} className="calendar__header-cell">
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
              const previewEvent =
                dayEvents.find((event) => {
                  const slug = event.family.family.service_slug?.toLowerCase() ?? "";
                  const name = event.family.family.service_name?.toLowerCase() ?? "";
                  return slug.includes("youtube") || name.includes("youtube");
                }) ?? dayEvents[0];
              const isToday = !cell.isOutsideMonth && dateKey === todayKey;

              return (
                <td key={dateKey}>
                  <div
                    className={`calendar__cell my-payment-calendar-hero-cell${dayEvents.length ? " has-event" : ""}`}
                    data-outside-month={cell.isOutsideMonth ? "true" : undefined}
                    data-today={isToday ? "true" : undefined}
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
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
