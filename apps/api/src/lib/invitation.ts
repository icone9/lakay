/** Escape calendar text so titles/descriptions cannot inject extra ICS fields. */
function calendarText(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\r\n|\r|\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
}

/** RFC 5545 lines are folded at 75 UTF-8 octets, never inside a code point. */
function foldLine(line: string): string {
  const encoder = new TextEncoder();
  let out = "";
  let length = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (length + bytes > 75) { out += "\r\n "; length = 1; }
    out += char;
    length += bytes;
  }
  return out;
}

export function cleanupCalendar(cleanup: {
  id: string; title: string; description: string | null; startsAt: Date; lat: number; lng: number;
}, invitationUrl: string, now = new Date()): string {
  const date = (value: Date) => value.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Lakay//Netwayaj//HT", "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT", `UID:${calendarText(cleanup.id)}@lakay.app`, `DTSTAMP:${date(now)}`,
    `DTSTART:${date(cleanup.startsAt)}`, `SUMMARY:${calendarText(cleanup.title)}`,
    `DESCRIPTION:${calendarText([cleanup.description, invitationUrl].filter(Boolean).join("\n\n"))}`,
    `LOCATION:${calendarText(`${cleanup.lat}, ${cleanup.lng}`)}`, `GEO:${cleanup.lat};${cleanup.lng}`, `URL:${invitationUrl}`,
    "BEGIN:VALARM", "ACTION:DISPLAY", "TRIGGER:-PT1H", "DESCRIPTION:Netwayaj Lakay nan yon èdtan",
    "END:VALARM", "END:VEVENT", "END:VCALENDAR", "",
  ].map(foldLine).join("\r\n");
}
