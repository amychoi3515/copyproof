// Runs inside the final runtime image in CI, with no credentials or live traffic.
import assert from 'node:assert/strict';
const base='http://127.0.0.1:'+ (process.env.PORT??8787);
let ready=false;
for(let i=0;i<50;i++){
 try{if((await fetch(base+'/health',{signal:AbortSignal.timeout(1000)})).ok){ready=true;break;}}catch{}
 await new Promise(r=>setTimeout(r,100));
}
assert.ok(ready,'runtime starts and binds its configured port');
const health=await (await fetch(base+'/health')).json();
assert.equal(health.liveEnabled,false);assert.equal(health.browserEnabled,false);assert.equal(health.parser,'jsdom');
const {report}=await (await fetch(base+'/api/demo')).json();
assert.deepEqual(report.summary,{total:9,pass:5,discrepancy:3,not_found:1,unable:0});
assert.equal(report.rendering,'html');
const bundle=await fetch(base+'/account.js');assert.equal(bundle.status,200);assert.match(bundle.headers.get('content-type'),/javascript/);assert.ok((await bundle.text()).length>1000,'locally bundled account UI is present after production pruning');
assert.equal((await fetch(base+'/account')).status,503,'missing auth configuration stays fail closed');
console.log('PASS: final non-root runtime starts, live remains disabled, public demo matches all 9 checks, and bundled account JavaScript survives production pruning.');
