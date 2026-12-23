// Random loans calculated by the app's engine, for tools/check-engine.py to recalculate.
// Usage: node tools/engine-cases.mjs cases.json && python tools/check-engine.py cases.json
import { writeFileSync } from 'node:fs'
const { calculateInterest, periodBoundary } = await import('../src/finance/engine.ts')
const { addDays } = await import('../src/finance/calendar.ts')
let s=20261223;const R=()=>((s=(s*1103515245+12345)%2147483648)/2147483648),I=(a,b)=>a+Math.floor(R()*(b-a+1)),P=a=>a[I(0,a.length-1)]
const out=[]
for(let n=0;n<6000;n++){
  const start=addDays('2023-01-01',I(0,2200)),unit=P(['per_day','per_week','per_month','per_year']),partial=P(['completed_only','pro_rata_days','full_period'])
  const policy={basis:P(['original_principal','outstanding_principal']),partialPeriod:partial,rounding:P(['nearest_paisa','nearest_rupee','rupee_up','rupee_down'])}
  const principal=I(100,90000000),events=[{date:start,delta:principal}];let left=principal
  for(let j=I(0,4);j>0&&left>1;j--){const d=I(1,left-1);left-=d;events.push({date:addDays(start,I(1,700)),delta:-d})}
  const asOf=addDays(start,I(0,800)),rate=()=>String(I(1,60000)/P([100,1000,10000]))
  const v1={id:'a',versionNo:1,effectiveFrom:start,effectiveTo:null,principal,method:'simple',rateValue:rate(),rateUnit:unit,policy},versions=[v1]
  if(R()<.4){const k=I(1,6);const cut=partial==='pro_rata_days'?addDays(start,I(1,500)):periodBoundary(start,unit,k);v1.effectiveTo=cut;versions.push({...v1,id:'b',versionNo:2,effectiveFrom:cut,effectiveTo:null,rateValue:rate()})}
  const chargedThrough=R()<.3?(partial==='pro_rata_days'?addDays(start,I(1,300)):periodBoundary(start,unit,1)):null
  if(!/^\d+(\.\d+)?$/.test(v1.rateValue)||!/^\d+(\.\d+)?$/.test(versions.at(-1).rateValue))continue
  out.push({versions,events,asOf,chargedThrough,engine:calculateInterest({versions,events,asOf,chargedThrough,chargedFixedVersionIds:new Set()}).amount})
}
writeFileSync(process.argv[2],JSON.stringify(out));console.log(out.length,'cases')
