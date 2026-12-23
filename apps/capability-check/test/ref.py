import csv, statistics as st, math, json
d=[float(r['diameter_mm']) for r in csv.DictReader(open('sample_xbar.csv'))]
n=5; g=[d[i:i+n] for i in range(0,len(d),n)]
xb=[sum(x)/n for x in g]; r=[max(x)-min(x) for x in g]
X=sum(xb)/len(xb); R=sum(r)/len(r)
sw=R/2.326; so=st.stdev(d); L,U=24.94,25.06
out=dict(Xbarbar=X,Rbar=R,UCLx=X+0.577*R,LCLx=X-0.577*R,UCLr=2.114*R,sigmaWithin=sw,sigmaOverall=so,
 Cp=(U-L)/(6*sw),Cpk=min(U-X,X-L)/(3*sw),Pp=(U-L)/(6*so),Ppk=min(U-X,X-L)/(3*so))
# I-MR on first 30 values
I=d[:30]; mr=[abs(I[i]-I[i-1]) for i in range(1,30)]; mrb=sum(mr)/29
out.update(I_mean=sum(I)/30, MRbar=mrb, UCLi=sum(I)/30+3*mrb/1.128, UCLmr=3.267*mrb)
rows=list(csv.DictReader(open('sample_p.csv'))); D=[int(x['defective']) for x in rows]; N=[int(x['inspected']) for x in rows]
pb=sum(D)/sum(N); out.update(pbar=pb, UCLp=pb+3*math.sqrt(pb*(1-pb)/200), LCLp=max(0,pb-3*math.sqrt(pb*(1-pb)/200)))
print(json.dumps(out))
