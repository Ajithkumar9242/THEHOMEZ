import { describe, expect, it } from 'vitest';
import { formatUtcInIst, istLocalDateTimeToUtc, utcToIstLocalDateTime } from '../src/common/schedule-time.js';

describe('Phase 1 publication scheduling timezone', () => {
  it('converts IST Admin input into the exact UTC instant for persistence', () => {
    expect(istLocalDateTimeToUtc('2027-01-15T10:30').toISOString()).toBe('2027-01-15T05:00:00.000Z');
  });

  it('renders and rehydrates the schedule in Asia/Kolkata regardless of browser-local timezone', () => {
    const utc = '2027-01-15T05:00:00.000Z';
    expect(utcToIstLocalDateTime(utc)).toBe('2027-01-15T10:30');
    expect(formatUtcInIst(utc)).toContain('10:30');
  });

  it('rejects malformed and impossible calendar input', () => {
    expect(() => istLocalDateTimeToUtc('2027-02-30T10:30')).toThrow();
    expect(() => istLocalDateTimeToUtc('2027-01-15')).toThrow();
  });
});
