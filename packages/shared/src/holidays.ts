import { AutopayFrequency } from './types';

/**
 * Fixed & sample Indian public/bank holidays (YYYY-MM-DD in Asia/Kolkata).
 * In production this is backed by RBI / state holiday calendar data.
 */
const INDIA_BANK_HOLIDAYS = new Set<string>([
  '2026-01-26', // Republic Day
  '2026-03-04', // Holi
  '2026-03-31', // Id-ul-Fitr (sample)
  '2026-04-03', // Good Friday
  '2026-05-01', // Maharashtra Day / Labour Day
  '2026-08-15', // Independence Day
  '2026-10-02', // Gandhi Jayanti
  '2026-10-20', // Dussehra
  '2026-11-08', // Diwali
  '2026-12-25', // Christmas
  '2027-01-26', // Republic Day
  '2027-08-15', // Independence Day
  '2027-10-02', // Gandhi Jayanti
  '2027-12-25', // Christmas
]);

export function formatYmd(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isBankHolidayOrWeekend(date: Date, extraHolidays?: Set<string>): boolean {
  const day = date.getUTCDay();
  if (day === 0) return true; // Sunday
  // 2nd and 4th Saturday are bank holidays in India
  if (day === 6) {
    const dom = date.getUTCDate();
    const weekOfMonth = Math.ceil(dom / 7);
    if (weekOfMonth === 2 || weekOfMonth === 4) return true;
  }
  const ymd = formatYmd(date);
  return INDIA_BANK_HOLIDAYS.has(ymd) || (extraHolidays?.has(ymd) ?? false);
}

/**
 * Computes both the nominal debit date and the shifted business-day date.
 * Per blueprint Section 5.3: if next_debit_date falls on a bank holiday,
 * compute both the nominal and likely shifted date, and remind for the earlier one.
 */
export function resolveHolidayAwareDebitDate(
  nominalDate: Date,
  extraHolidays?: Set<string>,
): { nominalDate: Date; shiftedDate: Date; effectiveRemindDate: Date; wasShifted: boolean } {
  const shifted = new Date(nominalDate.getTime());
  while (isBankHolidayOrWeekend(shifted, extraHolidays)) {
    shifted.setUTCDate(shifted.getUTCDate() + 1);
  }
  const wasShifted = shifted.getTime() !== nominalDate.getTime();
  // Nominal is always <= shifted (since banks shift forward to next business day)
  const effectiveRemindDate =
    nominalDate.getTime() <= shifted.getTime() ? nominalDate : shifted;
  return {
    nominalDate: new Date(nominalDate.getTime()),
    shiftedDate: shifted,
    effectiveRemindDate,
    wasShifted,
  };
}

/**
 * Adds months safely, clamping month-end days (e.g., Jan 31 -> Feb 28/29 -> Mar 31).
 */
export function addMonthsClamped(date: Date, months: number, anchorDay?: number): Date {
  const targetAnchor = anchorDay ?? date.getUTCDate();
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + months;
  const firstOfTarget = new Date(Date.UTC(year, month, 1, date.getUTCHours(), date.getUTCMinutes()));
  const lastDayOfTargetMonth = new Date(
    Date.UTC(firstOfTarget.getUTCFullYear(), firstOfTarget.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const clampedDay = Math.min(targetAnchor, lastDayOfTargetMonth);
  return new Date(
    Date.UTC(
      firstOfTarget.getUTCFullYear(),
      firstOfTarget.getUTCMonth(),
      clampedDay,
      date.getUTCHours(),
      date.getUTCMinutes(),
    ),
  );
}

export function advanceDebitDate(
  currentDebitDate: Date,
  frequency: AutopayFrequency,
  anchorDay?: number,
): Date {
  switch (frequency) {
    case AutopayFrequency.WEEKLY: {
      const next = new Date(currentDebitDate.getTime());
      next.setUTCDate(next.getUTCDate() + 7);
      return next;
    }
    case AutopayFrequency.MONTHLY:
      return addMonthsClamped(currentDebitDate, 1, anchorDay);
    case AutopayFrequency.QUARTERLY:
      return addMonthsClamped(currentDebitDate, 3, anchorDay);
    case AutopayFrequency.YEARLY:
      return addMonthsClamped(currentDebitDate, 12, anchorDay);
    default:
      return new Date(currentDebitDate.getTime());
  }
}

/**
 * Computes UTC fire_at timestamp for (effective_debit_date - leadDays) at timeOfDay ("HH:MM") in user's timezone.
 * Uses Intl.DateTimeFormat offset resolution so it works cleanly across Asia/Kolkata (+05:30) and any IANA timezone.
 */
export function computeFireAt(params: {
  debitDateYmd: string; // YYYY-MM-DD
  leadDays: number;
  timeOfDay?: string; // "HH:MM", default "10:00"
  timezone?: string; // IANA, default "Asia/Kolkata"
}): Date {
  const [y, m, d] = params.debitDateYmd.split('-').map(Number);
  const [hh, mm] = (params.timeOfDay || '10:00').split(':').map(Number);
  const tz = params.timezone || 'Asia/Kolkata';

  // Target calendar day in UTC
  const targetDayUtc = new Date(Date.UTC(y, m - 1, d - params.leadDays, hh, mm, 0, 0));

  // Determine timezone offset at that approximate instant
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(targetDayUtc);
  const getPart = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const tzAsUtc = Date.UTC(
    getPart('year'),
    getPart('month') - 1,
    getPart('day'),
    getPart('hour') === 24 ? 0 : getPart('hour'),
    getPart('minute'),
    getPart('second'),
  );
  const offsetMs = tzAsUtc - targetDayUtc.getTime();
  return new Date(targetDayUtc.getTime() - offsetMs);
}
