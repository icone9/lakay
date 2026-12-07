import { haitiInstant, validDate } from './recurrence';
import type { ServiceWindow } from './schema';
/** The agreed pilot fee is 10% of the advertised price, never an extra customer charge. */
export const COMPANY_FEE_BPS = 1000;
export function billingPeriodEnd(start: string): string {
  if (!validDate(start)) throw Error('billing_date');
  const [year, month, day] = start.split('-').map(Number) as [number,number,number];
  const next = new Date(Date.UTC(year,month,1));
  const last = new Date(Date.UTC(next.getUTCFullYear(),next.getUTCMonth()+1,0)).getUTCDate();
  next.setUTCDate(Math.min(day,last)); return next.toISOString().slice(0,10);
}
export function invoiceWindows(start: string, plan: { weekdays: number[]; windowStart: string; windowEnd: string; priceMinor: number }): ServiceWindow[] {
  const end=billingPeriodEnd(start), windows: ServiceWindow[]=[],periodEndsAt=haitiInstant(end,'00:00');
  if(periodEndsAt===null)throw Error('billing_date');
  if (!plan.weekdays.length || plan.weekdays.some(d=>!Number.isInteger(d)||d<0||d>6) || plan.windowStart>=plan.windowEnd || !Number.isInteger(plan.priceMinor)||plan.priceMinor<1) throw Error('billing_date');
  for (let d=Date.parse(`${start}T12:00:00Z`);new Date(d).toISOString().slice(0,10)<end;d+=86400000) {
    const day=new Date(d),date=day.toISOString().slice(0,10);
    if(!plan.weekdays.includes(day.getUTCDay()))continue;
    const startsAt=haitiInstant(date,plan.windowStart),endsAt=haitiInstant(date,plan.windowEnd);
    if(startsAt!==null&&endsAt!==null&&endsAt>startsAt)windows.push({date,startsAt,endsAt,periodEndsAt,grossMinor:0,companyMinor:0});
  }
  if(!windows.length)throw Error('billing_date');
  const company=plan.priceMinor-Math.floor(plan.priceMinor*COMPANY_FEE_BPS/10000),n=windows.length;
  return windows.map((w,i)=>({...w,grossMinor:Math.floor(plan.priceMinor/n)+(i<plan.priceMinor%n?1:0),companyMinor:Math.floor(company/n)+(i<company%n?1:0)}));
}
