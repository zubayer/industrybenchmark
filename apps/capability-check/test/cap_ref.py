# Independent capability check: Python standard library only (math.erfc for the normal tails).
import csv, math, statistics as st, json, sys
def Phi(x): return 0.5*math.erfc(-x/math.sqrt(2))
def cap(d, sw, L, U, T):
    m=st.mean(d); so=st.stdev(d); out={}
    both=L is not None and U is not None
    if T is None and both: T=(L+U)/2
    out['mean']=m; out['sigmaOverall']=so
    out['Cp']=(U-L)/(6*sw) if both else None
    out['Pp']=(U-L)/(6*so) if both else None
    k=lambda s: min((U-m)/(3*s) if U is not None else math.inf,(m-L)/(3*s) if L is not None else math.inf)
    out['Cpk']=k(sw); out['Ppk']=k(so)
    out['Cpm']=(U-L)/(6*math.sqrt(so**2+(m-T)**2)) if both else None
    for nm,s in (('W',sw),('O',so)):
        b=1e6*Phi((L-m)/s) if L is not None else 0; a=1e6*(1-Phi((U-m)/s)) if U is not None else 0
        out['ppm'+nm+'below']=b; out['ppm'+nm+'above']=a
    out['obsOut']=sum(1 for x in d if (L is not None and x<L) or (U is not None and x>U))
    return out
d=[float(r['diameter_mm']) for r in csv.DictReader(open('sample_xbar.csv'))]
g=[d[i:i+5] for i in range(0,len(d),5)]; R=st.mean(max(x)-min(x) for x in g); sw=R/2.326
I=d[:30]; mrb=st.mean(abs(I[i]-I[i-1]) for i in range(1,30)); swi=mrb/1.128
cases={
 'xbar_two_sided_T25':cap(d,sw,24.94,25.06,25.00),
 'xbar_two_sided_T25.01':cap(d,sw,24.94,25.06,25.01),
 'xbar_tight_spec':cap(d,sw,24.97,25.03,None),
 'xbar_usl_only':cap(d,sw,None,25.06,None),
 'imr_two_sided':cap(I,swi,24.95,25.05,25.0),
}
print(json.dumps(cases))
