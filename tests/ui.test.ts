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
  const count=()=>doc.querySelectorAll(".result").length;
  const click=(name:string)=>Array.from(doc.querySelectorAll("button")).find(b=>b.textContent===name)?.click();
  assert.equal(count(),9);
  click("Needs review");assert.equal(count(),4);
  click("Verified");assert.equal(count(),5);
  click("All checks");assert.equal(count(),9);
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
