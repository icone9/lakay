import { expect,it } from 'vitest';
import { billingPeriodEnd,invoiceWindows } from './company-billing';
it('uses calendar months and clamps short/leap months',()=>{expect(billingPeriodEnd('2027-01-31')).toBe('2027-02-28');expect(billingPeriodEnd('2028-01-31')).toBe('2028-02-29');expect(()=>billingPeriodEnd('2027-02-30')).toThrow();});
it('allocates the advertised price and the 90% company share exactly in integer centimes',()=>{
 for(const priceMinor of [1,11,100001,100000000]) {const w=invoiceWindows('2027-03-01',{weekdays:[0,1,2,3,4,5,6],windowStart:'08:00',windowEnd:'12:00',priceMinor});expect(w).toHaveLength(31);expect(w.reduce((s,v)=>s+v.grossMinor,0)).toBe(priceMinor);expect(w.reduce((s,v)=>s+v.companyMinor,0)).toBe(priceMinor-Math.floor(priceMinor/10));expect(w.every(v=>v.companyMinor<=v.grossMinor&&Number.isInteger(v.companyMinor))).toBe(true);expect(w[0]!.periodEndsAt).toBeGreaterThan(w.at(-1)!.endsAt);}
});
