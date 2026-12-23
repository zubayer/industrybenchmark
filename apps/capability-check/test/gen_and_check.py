import math, random
# 1) Derive d2, d3 from the normal distribution by numeric integration (independent of published tables)
Phi=lambda x:0.5*(1+math.erf(x/math.sqrt(2)))
phi=lambda x:math.exp(-x*x/2)/math.sqrt(2*math.pi)
def d2(n,a=-8,b=8,N=4000):
    h=(b-a)/N; s=0
    for i in range(N+1):
        x=a+i*h; w=1 if i in(0,N) else (4 if i%2 else 2)
        s+=w*(1-(1-Phi(x))**n-Phi(x)**n)
    return s*h/3
def ER2(n,a=-8,b=8,N=600):
    # E[R^2] = 2*∫∫_{x<y} [1-F(y)^n-(1-F(x))^n+(F(y)-F(x))^n] dx dy
    h=(b-a)/N; xs=[a+i*h for i in range(N+1)]; F=[Phi(x) for x in xs]; s=0
    for j in range(N+1):
        for i in range(j+1):
            w=0.5 if i==j else 1.0
            s+=w*(1-F[j]**n-(1-F[i])**n+(F[j]-F[i])**n)
    return 2*s*h*h
table={2:(1.880,0,3.267,1.128),3:(1.023,0,2.574,1.693),4:(0.729,0,2.282,2.059),5:(0.577,0,2.114,2.326),
6:(0.483,0,2.004,2.534),7:(0.419,0.076,1.924,2.704),8:(0.373,0.136,1.864,2.847),9:(0.337,0.184,1.816,2.970),10:(0.308,0.223,1.777,3.078)}
print("n  d2(calc) d2(tab) | A2(calc) A2(tab) | D3(calc) D3 | D4(calc) D4")
ok=True
for n,(A2,D3,D4,D2) in table.items():
    dd=d2(n); var=ER2(n)-dd*dd; d3=math.sqrt(var)
    a2=3/(dd*math.sqrt(n)); D3c=max(0,1-3*d3/dd); D4c=1+3*d3/dd
    print(f"{n:<2} {dd:.4f} {D2:.3f} | {a2:.4f} {A2:.3f} | {D3c:.4f} {D3:.3f} | {D4c:.4f} {D4:.3f}")
    ok&= abs(dd-D2)<0.0015 and abs(a2-A2)<0.0015 and abs(D3c-D3)<0.003 and abs(D4c-D4)<0.003
print("TABLE MATCHES DERIVATION:",ok)
# 2) Sample datasets (seeded, synthetic)
rnd=random.Random(2026)
rows=["subgroup,diameter_mm"]
for g in range(1,26):
    mu=25.000+(0.022 if g>=19 else 0)
    for _ in range(5): rows.append(f"{g},{mu+rnd.gauss(0,0.018):.3f}")
open("sample_xbar.csv","w").write("\n".join(rows)+"\n")
rows=["day,inspected,defective"]
for d in range(1,21):
    n=200; p=0.04 if d!=14 else 0.11
    k=sum(1 for _ in range(n) if rnd.random()<p); rows.append(f"{d},{n},{k}")
open("sample_p.csv","w").write("\n".join(rows)+"\n")
