# Independent calculator: exact fractions, one day at a time. Shares no code with the app.
import json,sys,calendar
from fractions import Fraction as F
from datetime import date,timedelta
from math import floor,ceil
D=date.fromisoformat
def edge(a,u,k):
    if u=='per_day': return a+timedelta(k)
    if u=='per_week': return a+timedelta(7*k)
    m=(a.month-1)+(k if u=='per_month' else 12*k); y=a.year+m//12; m=m%12+1
    return date(y,m,min(a.day,calendar.monthrange(y,m)[1]))
bad=0;nonzero=0
cases=json.load(open(sys.argv[1]))
for c in cases:
    ev=[(D(e['date']),e['delta']) for e in c['events']]; asof=D(c['asOf']); total=0
    for v in c['versions']:
        p=v['policy']; a=D(v['effectiveFrom']); end=min(asof,D(v['effectiveTo'])) if v['effectiveTo'] else asof
        start=max(a,D(c['chargedThrough'])) if c['chargedThrough'] else a
        prin=lambda d: v['principal'] if p['basis']=='original_principal' else sum(x for t,x in ev if t<=d)
        r=F(v['rateValue'])/100; s=F(0); k=0
        while edge(a,v['rateUnit'],k)<end:
            b,e=edge(a,v['rateUnit'],k),edge(a,v['rateUnit'],k+1); k+=1
            if p['partialPeriod']=='pro_rata_days':
                d=b
                while d<e:
                    if start<=d<end: s+=F(prin(d))*r/(e-b).days
                    d+=timedelta(1)
            elif b>=start and (e<=end or p['partialPeriod']=='full_period'): s+=prin(b)*r
        x=p['rounding']; q=s/100
        total+= floor(s+F(1,2)) if x=='nearest_paisa' else 100*(floor(q+F(1,2)) if x=='nearest_rupee' else ceil(q) if x=='rupee_up' else floor(q))
    got=round(float(c['engine'])*100) if len(c['engine'])<16 else int(c['engine'].replace('.',''))
    nonzero+=total>0
    if got!=total:
        bad+=1
        if bad<4: print('DIFF',c['engine'],total,json.dumps(c)[:700])
print(len(cases),'loans compared,',nonzero,'with interest, differences:',bad)
