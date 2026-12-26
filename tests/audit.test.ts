import {test} from "node:test";
import assert from "node:assert/strict";
import {verify,audit,normalize} from "../src/audit.js";
import {demoAudit} from "../src/demo.js";
import {publicAddress,validateTarget} from "../src/fetcher.js";
import {auditInput,type Check,type Page} from "../src/schema.js";

const url="https://valid.example/page";
const page=(html:string):Page=>({url,finalUrl:url,html,fetchedAt:"2027-01-01T00:00:00Z"});
const base={url,label:"Check"};
test("demo fixture runs actual extraction and comparison; summary is correct",async()=>{
 const report=await demoAudit();
 assert.equal(report.mode,"demo");
 assert.deepEqual(report.summary,{total:9,pass:5,discrepancy:3,not_found:1,unable:0});
 assert.equal(report.results[1].observed,"April 8, 2027");
 assert.equal(report.results[3].observed,"https://northline.example/register/archive");
});
test("French text matches NFC and non-breaking whitespace but not missing accents",async()=>{
 assert.equal(normalize("  Cafe\u0301\u202f  test "), "Café test");
 const p=page("<html><main><p id='a'>Café&nbsp; test</p></main></html>");
 assert.equal((await verify({...base,kind:"exact_text",selector:"#a",expected:"Cafe\u0301 test"},p,"1")).status,"pass");
 assert.equal((await verify({...base,kind:"exact_text",selector:"#a",expected:"Cafe test"},p,"2")).status,"discrepancy");
});
test("text is case sensitive, token-aware; hidden and script content is excluded",async()=>{
 const p=page("<main><p>4500</p><p>register</p><p hidden>hidden</p><script>script token</script><p style='display:none'>invisible</p><p>Something sufficiently long to classify this source.</p></main>");
 for(const expected of ["450","Register","hidden","script token","invisible"]){
   assert.equal((await verify({...base,kind:"text",expected},p,"1")).status,"not_found",expected);
 }
});
test("exact text does not arbitrarily choose among duplicate selectors",async()=>{
 const p=page("<body><p id='duplicate'>First</p><p id='duplicate'>Second</p></body>");
 for(const selector of ["p","#duplicate","#missing","["]){
  assert.equal((await verify({...base,kind:"exact_text",expected:"First",selector},p,"1")).status,"unable");
 }
});
test("text extraction preserves inline words and block boundaries",async()=>{
 const p=page("<body><p>Design <strong>systems</strong></p><p>Next line</p></body>");
 assert.equal((await verify({...base,kind:"text",expected:"Design systems Next line"},p,"1")).status,"pass");
});
test("link resolution, distinct destinations and ambiguous duplicate labels",async()=>{
 const p=page("<body><a href='/old'>Register</a><a href='/different'>Register</a><a href='/current'>Apply</a><a href='javascript:void(0)'>JS</a></body>");
 assert.equal((await verify({...base,kind:"link",expected:"/current",linkLabel:"Apply"},p,"1")).status,"pass");
 assert.equal((await verify({...base,kind:"link",expected:"/current",linkLabel:"Register"},p,"1")).status,"not_found");
 assert.equal((await verify({...base,kind:"link",expected:"/expected",linkLabel:"Apply"},p,"1")).status,"discrepancy");
 assert.equal((await verify({...base,kind:"link",expected:"javascript:void(0)"},p,"1")).status,"unable");
});
test("language matches full locale and does not infer linguistic quality",async()=>{
 const p=page("<html lang='fr-CA'><body>Hello</body></html>");
 assert.equal((await verify({...base,kind:"language",expected:"fr-ca"},p,"1")).status,"pass");
 assert.equal((await verify({...base,kind:"language",expected:"fr-FR"},p,"1")).status,"discrepancy");
 assert.equal((await verify({...base,kind:"language",expected:"fr-CA"},page("<html><body>Bonjour</body></html>"),"1")).status,"not_found");
});
test("thin client-rendered app is unable, never a fabricated failure",async()=>{
 assert.equal((await verify({...base,kind:"text",expected:"Welcome"},page("<html><body><div id='root'></div><script src='app.js'></script></body></html>"),"1")).status,"unable");
});
test("fetch errors are represented as unable and duplicate URLs fetched once",async()=>{
 let calls=0;
 const checks:Check[]=[{...base,kind:"text",expected:"Hello"},{...base,kind:"text",expected:"World"}];
 const result=await audit({title:"Failure check",checks},async()=>{calls++;throw Error("Network unavailable");});
 assert.equal(calls,1);assert.equal(result.summary.unable,2);
 assert.equal(result.results[0].observed,null);
});
test("input bounds and scope validation",async()=>{
 assert.equal(auditInput.safeParse({title:"x",checks:[]}).success,false);
 assert.equal(auditInput.safeParse({title:"x",checks:[{...base,kind:"exact_text",expected:"x"}]}).success,false);
 const checks:Check[]=Array.from({length:6},(_,i)=>({...base,url:"https://valid.example/"+i,kind:"text",expected:"x"}));
 await assert.rejects(()=>audit({title:"too many",checks},async()=>page("")),/at most five/);
});
test("target allowlist and SSRF restrictions reject IPs, credentials, private addresses and alternate ports",async()=>{
 assert.equal(validateTarget("https://valid.example/page#x",["valid.example"]).href,url);
 for(const bad of ["https://evil.example/","http://localhost/","http://127.0.0.1/","http://[::1]/","http://2130706433","http://valid.example:8080","https://user:pw@valid.example/","ftp://valid.example/","https://valid.example./"]){
  assert.throws(()=>validateTarget(bad,["valid.example","localhost","127.0.0.1","[::1]","valid.example."]),bad);
 }
 for(const ip of ["127.0.0.1","10.0.0.2","192.168.1.1","172.16.1.1","169.254.169.254","100.64.0.2","0.0.0.0","::1","::ffff:127.0.0.1","fc00::1","fe80::1","fd00:ec2::254"]){
  assert.equal(publicAddress(ip),false,ip);
 }
 assert.equal(publicAddress("8.8.8.8"),true);
});
