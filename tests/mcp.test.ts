import {test} from "node:test";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {setTimeout as delay} from "node:timers/promises";
import {Client} from "@modelcontextprotocol/sdk/client/index.js";
import {StreamableHTTPClientTransport} from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {reportSchema} from "../src/schema.js";

test("MCP streamable HTTP negotiates, discovers tools, reads widget and executes fixture", {timeout:20000}, async()=>{
 const port=18879;
 const child=spawn(process.execPath,["dist/src/server.js"],{env:{...process.env,PORT:String(port),HOST:"127.0.0.1",COPYPROOF_ALLOWED_HOSTS:""},stdio:"pipe"});
 const base="http://127.0.0.1:"+port;
 const client=new Client({name:"copyproof-smoke-test",version:"0.1.0"});
 try{
  let ready=false;
  for(let i=0;i<50;i++){try{const r=await fetch(base+"/health");if(r.ok){ready=true;break;}}catch{} await delay(100);}
  assert.equal(ready,true,"HTTP server started");
  await client.connect(new StreamableHTTPClientTransport(new URL(base+"/mcp")));
  const tools=await client.listTools();
  assert.ok(tools.tools.find(t=>t.name==="audit_website")?.inputSchema.properties?.rendering);
  assert.deepEqual(tools.tools.map(t=>t.name).sort(),["audit_website","run_demo_audit"]);
  const resource=await client.readResource({uri:"ui://widget/copyproof-report.html"});
  assert.ok("text" in resource.contents[0]);
  assert.match(String(resource.contents[0].text),/Copyproof audit results/);
  assert.match(String(resource.contents[0].mimeType),/text\/html/);
  const result=await client.callTool({name:"run_demo_audit",arguments:{}});
  assert.equal(result.isError,undefined);
  const report=reportSchema.parse((result.structuredContent as {report?:unknown})?.report);
  assert.equal(report.summary.total,9);
  assert.equal(report.summary.pass,5);
  assert.equal(report.rendering,"html");
  assert.ok(report.results.every(r=>r.source==="html"));
  assert.equal((await (await fetch(base+"/health")).json()).version,"0.2.1-experimental.1");
  const live=await client.callTool({name:"audit_website",arguments:{title:"Disabled",checks:[{label:"Check",url:"https://example.com",kind:"text",expected:"Example Domain"}]}});
  assert.equal(live.isError,true);
  const rejected=await fetch(base+"/mcp",{method:"POST",headers:{"Content-Type":"application/json",Origin:"https://untrusted.example"},body:"{}"});
  assert.equal(rejected.status,403);
 }finally{await client.close();child.kill();}
});

test("MCP browser opt-in disabled returns unable with no HTML fallback",{timeout:20000},async()=>{
 const child=spawn(process.execPath,["dist/src/server.js"],{env:{...process.env,PORT:"18880",HOST:"127.0.0.1",COPYPROOF_ALLOWED_HOSTS:"fixture.example",COPYPROOF_BROWSER_ENABLED:"false"},stdio:"pipe"});
 const client=new Client({name:"copyproof-browser-gate",version:"0.2.1-experimental.1"});
 try{
  let ready=false;
  for(let i=0;i<50;i++){try{if((await fetch("http://127.0.0.1:18880/health")).ok){ready=true;break;}}catch{}await delay(100);}
  assert.equal(ready,true);
  await client.connect(new StreamableHTTPClientTransport(new URL("http://127.0.0.1:18880/mcp")));
  const result=await client.callTool({name:"audit_website",arguments:{title:"Browser gate",rendering:"browser",checks:[{kind:"text",label:"Unavailable",url:"https://fixture.example/",expected:"Approved"}]}});
  const report=reportSchema.parse((result.structuredContent as {report?:unknown}).report);
  assert.equal(report.rendering,"browser");
  assert.equal(report.results[0].status,"unable");
  assert.equal(report.results[0].source,null);
  assert.match(report.results[0].note,/Browser rendering is disabled/);
 }finally{await client.close();child.kill();}
});
