/** Phase 1 product publication timezone approved in Decision 52. */
export const PRODUCT_SCHEDULING_TIME_ZONE = 'Asia/Kolkata';

const dateTimeParts = new Intl.DateTimeFormat('en-GB', {
  timeZone: PRODUCT_SCHEDULING_TIME_ZONE,
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

function partsAsUtc(date: Date): number {
  const parts = Object.fromEntries(dateTimeParts.formatToParts(date).map(({ type, value }) => [type, value]));
  return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
}

/** Interpret an HTML datetime-local value in Asia/Kolkata and return its UTC instant. */
export function istLocalDateTimeToUtc(value: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) throw new Error('Enter a valid date and time in Asia/Kolkata.');
  const [year, month, day, hour, minute] = match.slice(1).map(Number) as [number, number, number, number, number];
  const localAsUtc = Date.UTC(year, month - 1, day, hour, minute);
  const check = new Date(localAsUtc);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day || check.getUTCHours() !== hour || check.getUTCMinutes() !== minute) {
    throw new Error('Enter a valid date and time in Asia/Kolkata.');
  }
  let instant = localAsUtc;
  for (let attempt = 0; attempt < 3; attempt++) instant = localAsUtc - (partsAsUtc(new Date(instant)) - instant);
  const result = new Date(instant);
  if (partsAsUtc(result) !== localAsUtc) throw new Error('This local date and time cannot be represented in Asia/Kolkata.');
  return result;
}

/** Format a UTC instant as the value expected by HTML datetime-local in Asia/Kolkata. */
export function utcToIstLocalDateTime(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const parts = Object.fromEntries(dateTimeParts.formatToParts(date).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

export function formatUtcInIst(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: PRODUCT_SCHEDULING_TIME_ZONE }).format(date)
    : '—';
}
