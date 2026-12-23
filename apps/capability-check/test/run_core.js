const SPC=require('../src/core.js'),fs=require('fs');
const p=SPC.parseCSV(fs.readFileSync(__dirname+'/sample_xbar.csv','utf8'));const d=SPC.column(p,1);
const a=SPC.xbarR(d,5),c=SPC.capability(d,a.sigmaWithin,24.94,25.06);
const i=SPC.imr(d.slice(0,30));
const q=SPC.parseCSV(fs.readFileSync(__dirname+'/sample_p.csv','utf8'));const P=SPC.pChart(SPC.column(q,2),SPC.column(q,1));
const out={Xbarbar:a.X.cl,Rbar:a.R.cl,UCLx:a.X.ucl,LCLx:a.X.lcl,UCLr:a.R.ucl,sigmaWithin:a.sigmaWithin,sigmaOverall:c.sigmaOverall,Cp:c.Cp,Cpk:c.Cpk,Pp:c.Pp,Ppk:c.Ppk,
I_mean:i.X.cl,MRbar:i.R.cl,UCLi:i.X.ucl,UCLmr:i.R.ucl,pbar:P.pbar,UCLp:P.P.ucl[0],LCLp:P.P.lcl[0]};
console.log(JSON.stringify(out));
console.error('Xbar flags',JSON.stringify(a.X.flags),'R flags',JSON.stringify(a.R.flags),'p flags',JSON.stringify(P.P.flags),'ppm',c.ppm.toFixed(1),'out',c.observedOut);
// Western Electric unit tests
const we=SPC.westernElectric;
const t=(y,exp)=>{const f=we(y,0,1).map(x=>x.rule);console.error(exp.every(r=>f.includes(r))?'PASS':'FAIL',JSON.stringify(y),'->',JSON.stringify(we(y,0,1)))};
t([0,0,3.5],[1]);t([0,2.5,0.2,2.4],[2]);t([1.5,1.2,0.3,1.1,1.4],[3]);t([.1,.2,.3,.1,.2,.4,.1,.2],[4]);
console.error(we([0.5,-0.5,1.5,-1.5,0.2],0,1).length===0?'PASS no false flags':'FAIL false flags');
