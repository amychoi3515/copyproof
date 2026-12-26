import {test} from "node:test";
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {spawnSync} from "node:child_process";
import {setTimeout as delay} from "node:timers/promises";
import {audit,verify} from "../src/audit.js";
import {runBoundedWorker} from "../src/worker-runner.js";
import {parserLimits} from "../src/parser-limits.js";
import type {Check} from "../src/schema.js";

const url="https://fixture.example/";
const page={url,finalUrl:url,fetchedAt:"2026-12-25T00:00:00Z",html:`
  <html lang="fr-CA"><body><main id="copy"><section data-copy="Café &amp; thé">
    <p class="approved">Café &amp; thé</p><p class="other">Other copy</p>
    <a href="/register?locale=fr&amp;step=1">Register</a>
  </section></main></body></html>`};
const base={url,label:"Parser regression"};

test("DOM selector migration preserves compound, escaped, relational and positional selectors",async()=>{
  const selectors=['#copy > section > p.approved','section[data-copy="Café & thé"] p:first-child',
    'p:not(.other):is(.approved)','section:has(a[href]) p.approved','p:nth-child(1)','p:eq(0)','.\\61 pproved',
    'p:icontains("café")','p:matches(.approved)'];
  const checks:Check[]=selectors.map(selector=>({...base,label:selector,kind:"exact_text",selector,expected:"Café & thé"}));
  checks.push({...base,kind:"link",selector:'a[href*="locale=fr"]',expected:"/register?locale=fr&step=1"});
  const report=await audit({title:"Selector compatibility",checks},async()=>page);
  assert.ok(report.results.every(r=>r.status==="pass"),JSON.stringify(report.results));
  for(const selector of ["p:lang(fr)","p:focus","p:focus-within","p:read-only","p:read-write","p:placeholder-shown",":default",":indeterminate"]){
    const result=await verify({...base,kind:"text",selector,expected:"Café"},page,"unsupported");
    assert.equal(result.status,"unable");assert.equal(result.note,"Invalid or unsupported CSS selector.");
  }
});

test("HTML migration preserves malformed table/option repair and Unicode entities",async()=>{
  const html='<table><tr><td>Café &amp; thé</table><select><option>One<option>Two</select>';
  const report=await audit({title:"HTML compatibility",checks:[
    {...base,kind:"exact_text",selector:"table > tbody > tr > td",expected:"Café & thé"},
    {...base,kind:"exact_text",selector:"select > option:nth-child(2)",expected:"Two"},
  ]},async()=>({...page,html}));
  assert.deepEqual(report.results.map(r=>r.status),["pass","pass"]);
  const hidden=await audit({title:"Hidden document",checks:[
    {...base,kind:"language",expected:"en"},{...base,kind:"text",expected:"Approved"},
  ]},async()=>({...page,html:'<html hidden lang="en"><body>Approved</body></html>'}));
  assert.deepEqual(hidden.results.map(r=>r.status),["not_found","unable"]);
});

test("surrogates are inert and overlong or invalid selectors fail safely",async()=>{
  const actual=await verify({...base,kind:"text",expected:"OK"},{...page,html:'<p>\udc00\udc00 OK</p>'},"surrogate");
  assert.equal(actual.status,"pass");
  for(const selector of [':not('.repeat(10000)+'a'+')'.repeat(10000),'.scope }body{color:red}x']){
    assert.equal((await verify({...base,kind:"exact_text",selector,expected:"OK"},page,"selector")).status,"unable");
  }
});

test("parser never executes scripts/handlers or loads HTTP/file subresources",async()=>{
  let hits=0;
  const server=createServer((_req,res)=>{hits++;res.end('document.body.innerHTML="EXECUTED"');});
  await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve));
  const target=`http://127.0.0.1:${(server.address() as {port:number}).port}/resource`;
  const html=`<html lang="en"><head><link rel="stylesheet" href="${target}"><style>@import url('${target}');</style></head><body>
    <p id="value">Approved static text</p><p>Additional static text makes this source sufficiently readable for an HTML-only search.</p>
    <script>document.querySelector('#value').textContent='EXECUTED';while(true){}</script>
    <script src="${target}"></script><img src="${target}" onerror="document.body.textContent='EXECUTED'">
    <iframe src="${target}"></iframe><iframe src="file:///etc/passwd"></iframe>
    <script src="file:///etc/passwd"></script><svg onload="fetch('${target}')"></svg></body></html>`;
  try{
    const report=await audit({title:"Inert DOM",checks:[
      {...base,kind:"exact_text",selector:"#value",expected:"Approved static text"},
      {...base,kind:"text",expected:"EXECUTED"},
      {...base,kind:"text",expected:"root:x:"},
    ]},async()=>({...page,html}));
    assert.deepEqual(report.results.map(r=>r.status),["pass","not_found","not_found"]);
    await delay(50);assert.equal(hits,0);
  }finally{await new Promise<void>(resolve=>server.close(()=>resolve()));}
});

test("parser enforces byte, node, template-content and depth limits",async()=>{
  const cases=["x".repeat(parserLimits.htmlBytes+1),"<i></i>".repeat(parserLimits.nodes),
    "<template>"+"<i></i>".repeat(parserLimits.nodes)+"</template>","<div>".repeat(parserLimits.depth+1)+"Approved"+"</div>".repeat(parserLimits.depth+1)];
  for(const html of cases){
    const result=await verify({...base,kind:"text",expected:"Approved"},{...page,html},"bounded");
    assert.equal(result.status,"unable");assert.equal(result.observed,null);assert.equal(result.source,null);
    assert.match(result.note,/limit/);
  }
});

test("a stalled parser cannot block the parent event loop or leak worker capacity",async()=>{
  let ticks=0;const timer=setInterval(()=>ticks++,10);
  try{
    const pending=[0,1].map(()=>runBoundedWorker(new URL('./parser-test-worker.js',import.meta.url),'hang',200).catch(error=>error));
    await assert.rejects(()=>runBoundedWorker(new URL('./parser-test-worker.js',import.meta.url),'hang'),/capacity/);
    const errors=await Promise.all(pending);
    assert.ok(errors.every(e=>e instanceof Error&&/time limit/.test(e.message)));
    assert.ok(ticks>2,"parent event loop stayed responsive");
    assert.equal((await verify({...base,kind:"language",expected:"fr-CA"},page,"recovery")).status,"pass");
  }finally{clearInterval(timer);}
});

test("worker heap exhaustion and crash are contained and subsequent verification recovers",async()=>{
  await assert.rejects(()=>runBoundedWorker(new URL('./parser-test-worker.js',import.meta.url),'memory'),/memory|time limit/);
  await assert.rejects(()=>runBoundedWorker(new URL('./parser-test-worker.js',import.meta.url),'crash'),/failed|exited/);
  assert.equal((await verify({...base,kind:"language",expected:"fr-CA"},page,"recovery")).status,"pass");
});

test("host heap flags cannot silently override parser resource constraints",()=>{
  const child=spawnSync(process.execPath,['--max-old-space-size=256','--input-type=module','-e',`
    import assert from 'node:assert/strict';
    import {verify} from './dist/src/audit.js';
    const url='https://fixture.example/';
    const result=await verify({kind:'text',label:'Limit guard',url,expected:'Approved'},
      {url,finalUrl:url,html:'<p>Approved</p>',fetchedAt:'now'},'guard');
    assert.equal(result.status,'unable');assert.match(result.note,/heap-limit overrides/);
  `],{encoding:'utf8',timeout:3000});
  assert.equal(child.error,undefined);assert.equal(child.status,0,child.stderr);
});
