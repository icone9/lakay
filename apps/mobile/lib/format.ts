// Haitian conventions for dates and numbers (there is no "ht" CLDR locale).
const INTL = "fr-HT";
const TZ = "America/Port-au-Prince";

export function formatWhen(date: Date | string | number): string {
  return new Intl.DateTimeFormat(INTL, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: TZ,
  }).format(new Date(date));
}

export function formatDay(date: Date | string | number): string {
  return new Intl.DateTimeFormat(INTL, { weekday: "short", day: "numeric", timeZone: TZ }).format(
    new Date(date),
  );
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat(INTL).format(n);
}

export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.max(10, Math.round(meters / 10) * 10)} m`;
  return `${(meters / 1000).toFixed(meters < 10_000 ? 1 : 0)} km`;
}
