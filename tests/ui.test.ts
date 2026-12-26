import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {JSDOM,VirtualConsole} from "jsdom";
import {demoAudit} from "../src/demo.js";
import {setTimeout as delay} from "node:timers/promises";

test("report UI renders fixture result and supports filters, search, export and repeat",async()=>{
 const report=await demoAudit();
 const html=await readFile("public/report.html","utf8");
 const errors:unknown[]=[];
 const vc=new VirtualConsole();vc.on("jsdomError",error=>errors.push(error));
 const dom=new JSDOM(html.replace('<script type="module">','<script>'),{
  url:"http://localhost:8787/",runScripts:"dangerously",virtualConsole:vc,
  beforeParse(window){
   Object.defineProperty(window,"fetch",{value:async()=>({ok:true,json:async()=>({report})})});
  }
 });
 try{
  await delay(100);
  const doc=dom.window.document;
  assert.equal(doc.querySelector("#title")?.textContent,report.title);
  assert.match(doc.querySelector("#mode")!.textContent!,/HTML-only/);
  const count=()=>doc.querySelectorAll(".result").length;
  const click=(name:string)=>Array.from(doc.querySelectorAll("button")).find(b=>b.textContent===name)?.click();
  assert.equal(count(),9);
  assert.equal(doc.querySelector("#verified-total")?.textContent,"05");
  assert.equal(doc.querySelector("#review-total")?.textContent,"4 to review");
  assert.equal(doc.querySelectorAll(".result h3").length,9);
  const evidence=doc.querySelector<HTMLDetailsElement>(".evidence")!;
  evidence.open=true;await delay(20);
  click("Needs review");assert.equal(count(),4);
  click("Verified");assert.equal(count(),5);
  click("All checks");assert.equal(count(),9);
  assert.equal(doc.querySelector<HTMLDetailsElement>(".evidence")?.open,true,"Evidence expansion survives filtering");
  const search=doc.querySelector<HTMLInputElement>("#search")!;
  search.value="French";search.dispatchEvent(new dom.window.Event("input"));assert.equal(count(),2);
  search.value="";search.dispatchEvent(new dom.window.Event("input"));assert.equal(count(),9);
  click("Copy CSV");await delay(25);
  assert.match(doc.querySelector<HTMLTextAreaElement>("#csv")!.value,/Northline|Approved date/);
  click("Run again");await delay(50);
  assert.equal(count(),9);
  assert.equal(doc.querySelector<HTMLButtonElement>("#rerun")?.disabled,false);
  assert.deepEqual(errors,[]);
 }finally{dom.window.close();}
});

test("report and CSV clearly label browser-rendered evidence in the monochrome UI",async()=>{
 const report=await demoAudit();
 report.mode="live";report.rendering="browser";
 report.results.forEach(r=>{r.source="browser";});
 const dom=await renderResponses([{report}]);
 try{
  const doc=dom.window.document;
  assert.match(doc.querySelector("#mode")!.textContent!,/Browser-rendered/);
  assert.match(doc.querySelector(".note")!.textContent!,/Browser-rendered DOM/);
  doc.querySelector<HTMLButtonElement>("#export")!.click();await delay(20);
  assert.match(doc.querySelector<HTMLTextAreaElement>("#csv")!.value,/"source"/);
  assert.match(doc.querySelector<HTMLTextAreaElement>("#csv")!.value,/"browser"/);
 }finally{dom.window.close();}
});

async function renderResponses(responses:unknown[]){
 const html=await readFile("public/report.html","utf8");
 let calls=0;
 const dom=new JSDOM(html.replace('<script type="module">','<script>'),{
  url:"http://localhost:8787/",runScripts:"dangerously",
  beforeParse(window){Object.defineProperty(window,"fetch",{value:async()=>({ok:true,json:async()=>responses[Math.min(calls++,responses.length-1)]})});}
 });
 await delay(80);
 return dom;
}

test("malformed initial results show a recoverable error instead of waiting forever",async()=>{
 const dom=await renderResponses([{report:{results:[]}}]);
 try{
  assert.match(dom.window.document.querySelector("#loading")!.textContent!,/Unable to read audit results/);
  assert.equal(dom.window.document.querySelector<HTMLElement>("#app")!.hidden,true);
 }finally{dom.window.close();}
});

test("failed rerun retains evidence and re-enables the run button",async()=>{
 const report=await demoAudit();
 const dom=await renderResponses([{report},{report:{...report,summary:{...report.summary,pass:99}}}]);
 try{
  const doc=dom.window.document;
  const run=doc.querySelector<HTMLButtonElement>("#rerun")!;
  run.click();await delay(25);
  assert.match(doc.querySelector("#run-status")!.textContent!,/No valid audit returned/);
  assert.equal(run.disabled,false);
  assert.equal(doc.querySelectorAll(".result").length,9);
  assert.equal(doc.querySelector("#verified-total")!.textContent,"05");
 }finally{dom.window.close();}
});

test("CSV export neutralizes leading whitespace formulas and HTML stays inert",async()=>{
 const report=await demoAudit();
 report.results[0].label=' =HYPERLINK("https://example.com")';
 report.results[0].expected='<img src=x onerror="alert(1)">';
 const dom=await renderResponses([{report}]);
 try{
  const doc=dom.window.document;
  assert.equal(doc.querySelectorAll(".result img").length,0);
  assert.match(doc.querySelector(".value")!.textContent!,/<img/);
  doc.querySelector<HTMLButtonElement>("#export")!.click();await delay(20);
  const csv=doc.querySelector<HTMLTextAreaElement>("#csv")!;
  assert.equal(csv.hidden,false);
  assert.ok(csv.value.includes('"\' =HYPERLINK(""https://example.com"")"'));
 }finally{dom.window.close();}
});

test("embedded report initializes, receives host results, reruns and displays host errors",async()=>{
 const report=await demoAudit();
 const html=await readFile("public/report.html","utf8");
 const messages:{method:string;id?:number;params?:{name?:string}}[]=[];
 let send:(data:unknown)=>void=()=>{};
 const dom=new JSDOM(html.replace('<script type="module">','<script>'),{
  url:"http://localhost:8787/",runScripts:"dangerously",
  beforeParse(window){
   const parent={postMessage(message:{method:string;id?:number;params?:{name?:string}}){
    messages.push(message);
    if(message.id)setTimeout(()=>send({jsonrpc:"2.0",id:message.id,result:message.method==="tools/call"?{structuredContent:{report}}:{}}),0);
   }};
   Object.defineProperty(window,"parent",{value:parent});
   send=data=>window.dispatchEvent(new window.MessageEvent("message",{source:parent as unknown as Window,data}));
  }
 });
 try{
  await delay(25);
  assert.equal(messages[0].method,"ui/initialize");
  assert.ok(messages.some(m=>m.method==="ui/notifications/initialized"));
  send({jsonrpc:"2.0",method:"ui/notifications/tool-result",params:{isError:true,content:[{type:"text",text:"Audit capacity is busy."}]}});
  assert.equal(dom.window.document.querySelector("#loading")!.textContent,"Audit capacity is busy.");
  send({jsonrpc:"2.0",method:"ui/notifications/tool-result",params:{structuredContent:{report}}});
  assert.equal(dom.window.document.querySelectorAll(".result").length,9);
  dom.window.document.querySelector<HTMLButtonElement>("#rerun")!.click();await delay(30);
  assert.ok(messages.some(m=>m.method==="tools/call"&&m.params?.name==="run_demo_audit"));
  assert.equal(dom.window.document.querySelector<HTMLButtonElement>("#rerun")!.disabled,false);
 }finally{dom.window.close();}
});
