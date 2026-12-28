import { htmlLangOf } from "../locale-contract";
import { getLocale } from "../paraglide/runtime.js";

/** A moment as a day, formatted in the active console locale. */
export function formatDay(moment: string): string {
  return new Intl.DateTimeFormat(htmlLangOf(getLocale()), {
    dateStyle: "medium",
  }).format(new Date(moment));
}

/** A moment, to the minute, formatted in the active console locale. */
export function formatMoment(moment: string): string {
  return new Intl.DateTimeFormat(htmlLangOf(getLocale()), {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(moment));
}

/**
 * Compact timestamp for dense tables: omits the year for the current year and
 * keeps a concise date + time format; pair with `title={formatMoment(moment)}`.
 */
export function formatCompactMoment(
  moment: string,
  now: Date = new Date(),
): string {
  const date = new Date(moment);
  if (Number.isNaN(date.getTime())) return moment;
  const sameYear = date.getFullYear() === now.getFullYear();
  return new Intl.DateTimeFormat(htmlLangOf(getLocale()), {
    ...(sameYear ? {} : { year: "numeric" }),
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

/** How long something took, in the unit that reads best: milliseconds, seconds, or minutes. */
export function formatDuration(milliseconds: number): string {
  if (milliseconds < 1000) return `${Math.max(0, Math.round(milliseconds))} ms`;
  const seconds = Math.round(milliseconds / 100) / 10;
  if (seconds < 60) return `${seconds.toFixed(1)} s`;
  const whole = Math.round(milliseconds / 1000);
  return `${Math.floor(whole / 60)} min ${whole % 60} s`;
}
