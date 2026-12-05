const ZONE = "America/Port-au-Prince";
const formatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function pickupFields(value: Date | string | number) {
  const parts = formatter.formatToParts(new Date(value));
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  return { date: `${part("day")}/${part("month")}/${part("year")}`, time: `${part("hour")}:${part("minute")}` };
}

/** Convert a Haitian wall-clock time; reject impossible calendar dates and DST gaps. */
export function parsePickupTime(date: string, time: string): number | null {
  const d = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(date.trim());
  const t = /^(\d{2}):(\d{2})$/.exec(time.trim());
  if (!d || !t) return null;
  const [, day, month, year] = d.map(Number);
  const [, hour, minute] = t.map(Number);
  if (year! < 2000 || month! < 1 || month! > 12 || day! < 1 || day! > 31 || hour! > 23 || minute! > 59) return null;
  const wall = Date.UTC(year!, month! - 1, day!, hour!, minute!);
  let epoch = wall;
  for (let attempt = 0; attempt < 3; attempt++) {
    const fields = pickupFields(epoch);
    const [localDay, localMonth, localYear] = fields.date.split("/").map(Number);
    const [localHour, localMinute] = fields.time.split(":").map(Number);
    epoch += wall - Date.UTC(localYear!, localMonth! - 1, localDay!, localHour!, localMinute!);
  }
  const roundTrip = pickupFields(epoch);
  return roundTrip.date === date.trim() && roundTrip.time === time.trim() ? epoch : null;
}
