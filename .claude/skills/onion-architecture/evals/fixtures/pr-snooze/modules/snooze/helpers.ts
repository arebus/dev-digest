import { DEFAULT_SNOOZE_HOURS, MAX_SNOOZE_DAYS } from './constants.js';

const HOUR_MS = 60 * 60 * 1000;

export function snoozeUntil(hours: number | undefined): Date {
  const h = Math.min(hours ?? DEFAULT_SNOOZE_HOURS, MAX_SNOOZE_DAYS * 24);
  return new Date(Date.now() + h * HOUR_MS);
}

export function isActive(snooze: { until: Date }): boolean {
  return snooze.until.getTime() > Date.now();
}
