import {test} from "node:test";
import assert from "node:assert/strict";
import { audit } from "../src/audit.js";
import { createBrowserFetcher } from "../src/browser.js";
import { createFetcher } from "../src/fetcher.js";
import { fixture,allowed } from "./fixture.js";

test("isolated Playwright executes external JavaScript, fetch and CSS; uses the existing verifier",{timeout:20000},async()=>{
  const f=await fixture();
  try{
    const fetchPage=createBrowserFetcher(allowed,f.makeEgress);
    const page=await fetchPage("https://fixture.example/redirect");
    assert.equal(page.source,"browser");
    assert.equal(page.finalUrl,"https://fixture.example/");
    const report=await audit({title:"JS fixture",rendering:"browser",checks:[
      {kind:"exact_text",label:"Heading",url:page.url,selector:"#title",expected:"Bonjour from JavaScript"},
      {kind:"language",label:"Locale",url:page.url,expected:"fr-CA"},
      {kind:"link",label:"Registration",url:page.url,expected:"/register"},
      {kind:"text",label:"Hidden",url:page.url,expected:"Hidden approval"},
    ]},async()=>page);
    assert.deepEqual(report.results.map(r=>r.status),["pass","pass","pass","not_found"]);
    assert.ok(report.results.every(r=>r.source==="browser"));
    assert.equal(report.rendering,"browser");
    assert.ok(f.calls.some(url=>url.endsWith('/data')));
    assert.equal(f.calls.length,f.pins.length);
    // The source fixture has no approved text until JavaScript runs.
    const source=await createFetcher(allowed,()=>f.makeEgress(undefined,false))("https://fixture.example/");
    assert.equal(source.source,"html");
    assert.doesNotMatch(source.html,/Bonjour/);
    const htmlReport=await audit({title:"HTML fixture",checks:[{kind:"text",label:"JS absent",url:source.url,expected:"Bonjour from JavaScript"}]},async()=>source);
    assert.equal(htmlReport.results[0].status,"unable");
    assert.equal(htmlReport.results[0].source,"html");
    assert.equal(htmlReport.rendering,"html");
  }finally{await f.close();}
});

test("authorized CDN subrequests render through the same relay",{timeout:15000},async()=>{
  const f=await fixture();
  try{
    const page=await createBrowserFetcher(allowed,f.makeEgress)("https://fixture.example/cdn-page");
    assert.match(page.html,/Bonjour from JavaScript/);
    assert.ok(f.calls.includes("https://assets.example/app.js"));
  }finally{await f.close();}
});

test("CDP relays and validates subresource redirect hops",{timeout:20000},async()=>{
  const f=await fixture();
  try{
    const page=await createBrowserFetcher(allowed,f.makeEgress)("https://fixture.example/script-page");
    assert.match(page.html,/Bonjour from JavaScript/);
    assert.ok(f.calls.includes("https://fixture.example/script-redirect"));
    assert.ok(f.calls.includes("https://fixture.example/app.js"));
  }finally{await f.close();}
});

test("private, unauthorized, redirected and write subrequests fail the entire browser page closed",{timeout:60000},async()=>{
  const f=await fixture();
  try{
    const fetchPage=createBrowserFetcher(allowed,f.makeEgress);
    for(const target of ["http://127.0.0.1/","http://169.254.169.254/","http://[::1]/","https://outside.example/","https://fixture.example/bad-redirect"]){
      const url="https://fixture.example/attack?to="+encodeURIComponent(target);
      const report=await audit({title:"Blocked",rendering:"browser",checks:[{kind:"text",label:"Never pass partial render",url,expected:"Approved"}]},fetchPage);
      assert.equal(report.results[0].status,"unable",target);
      assert.equal(report.results[0].source,null);
      assert.equal(report.results[0].observed,null);
    }
    assert.ok(f.calls.every(url=>new URL(url).hostname==="fixture.example"));
  }finally{await f.close();}
});

test("JS errors, request exhaustion and failed resources never fall back to source HTML",{timeout:30000},async()=>{
  const f=await fixture();
  try{
    for(const path of ["/error","/many","/missing","/post","/worker","/frame","/socket"]){
      await assert.rejects(()=>createBrowserFetcher(allowed,f.makeEgress)("https://fixture.example"+path),/Unable to verify browser-rendered page/);
    }
  }finally{await f.close();}
});
