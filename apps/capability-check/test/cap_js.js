const SPC=require('../src/core.js'),fs=require('fs');
const d=SPC.column(SPC.parseCSV(fs.readFileSync(__dirname+'/sample_xbar.csv','utf8')),1);
const a=SPC.xbarR(d,5), i=SPC.imr(d.slice(0,30));
const f=c=>({mean:c.mean,sigmaOverall:c.sigmaOverall,Cp:c.Cp,Pp:c.Pp,Cpk:c.Cpk,Ppk:c.Ppk,Cpm:c.Cpm,ppmWbelow:c.ppmW.below,ppmWabove:c.ppmW.above,ppmObelow:c.ppmO.below,ppmOabove:c.ppmO.above,obsOut:c.observedOut});
console.log(JSON.stringify({
 xbar_two_sided_T25:f(SPC.capability(d,a.sigmaWithin,24.94,25.06,25.00)),
 'xbar_two_sided_T25.01':f(SPC.capability(d,a.sigmaWithin,24.94,25.06,25.01)),
 xbar_tight_spec:f(SPC.capability(d,a.sigmaWithin,24.97,25.03,null)),
 xbar_usl_only:f(SPC.capability(d,a.sigmaWithin,null,25.06,null)),
 imr_two_sided:f(SPC.capability(d.slice(0,30),i.sigmaWithin,24.95,25.05,25.0))}));
