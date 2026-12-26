import { test } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { createApp } from "../src/app.js";
import { DomainAuthorization } from "../src/domains.js";
import { authFixture,config,userA,userB } from "./auth-fixture.js";
import { MemoryStore,proofFixture } from "./domain-fixture.js";
import { reportSchema } from "../src/schema.js";
const input={title:"Authenticated",checks:[{label:"Approved",url:"https://fixture.example/page",kind:"text",expected:"Approved"}]};

test("HTTP/MCP preserve public demo, publish canonical discovery, challenge login and enforce per-user live authorization",{timeout:30_000},async()=>{
 const auth=await authFixture(),store=new MemoryStore(),f=await proofFixture();
 const app=createApp({config,liveEnabled:true,allowed:["fixture.example"],authenticate:auth.authenticate,domains:new DomainAuthorization(store,["fixture.example"],f.factory)});
 await new Promise<void>(r=>app.listen(0,"127.0.0.1",r));const base="http://127.0.0.1:"+(app.address() as {port:number}).port;
 const clients:Client[]=[];
 const connect=async(token?:string)=>{const c=new Client({name:"domain-security-test",version:"1"});clients.push(c);await c.connect(new StreamableHTTPClientTransport(new URL(base+"/mcp"),token?{requestInit:{headers:{Authorization:"Bearer "+token}}}:{}));return c;};
 try{
 const metadata=await (await fetch(base+"/.well-known/oauth-protected-resource",{headers:{Host:"attacker.example"}})).json();assert.equal(metadata.resource,config.resource);assert.deepEqual(metadata.authorization_servers,[config.issuer]);
 assert.deepEqual(await (await fetch(base+"/.well-known/oauth-protected-resource/mcp")).json(),metadata);
 const publicConfig=await (await fetch(base+"/api/auth-config")).text();assert.ok(publicConfig.includes(config.publishableKey));assert.equal(publicConfig.includes(config.serviceKey),false);
 const account=await fetch(base+"/account");assert.match(account.headers.get("content-security-policy")!,/script-src 'self'/);assert.match(account.headers.get("content-security-policy")!,/frame-ancestors 'none'/);assert.equal(account.headers.get("referrer-policy"),"no-referrer");assert.match(await account.text(),/Domain authorization/);
 const anon=await connect();const tools=await anon.listTools();assert.deepEqual(tools.tools.find(t=>t.name==="audit_website")?._meta?.securitySchemes,[{type:"oauth2",scopes:[]}]);assert.deepEqual(tools.tools.find(t=>t.name==="run_demo_audit")?._meta?.securitySchemes,[{type:"noauth"}]);
 const demo=await anon.callTool({name:"run_demo_audit",arguments:{}});assert.equal(reportSchema.parse((demo.structuredContent as {report:unknown}).report).summary.pass,5);
 const challenge=await anon.callTool({name:"audit_website",arguments:input});assert.equal(challenge.isError,true);assert.deepEqual(challenge._meta?.["mcp/www_authenticate"],[`Bearer resource_metadata="${config.publicUrl}/.well-known/oauth-protected-resource"`]);assert.equal(f.calls.length,0);
 const mcp=await auth.token(),web=await auth.token("web");
 for(const token of [web,await auth.token("mcp",{aud:"authenticated"}),mcp.slice(0,-8)+"tampered"]){
  const r=await fetch(base+"/mcp",{headers:{Authorization:"Bearer "+token}});assert.equal(r.status,401);assert.match(r.headers.get("www-authenticate")!,/resource_metadata=/);
 }
 assert.equal((await fetch(base+"/mcp?access_token="+mcp)).status,401);
 assert.equal((await fetch(base+"/api/domains",{headers:{Authorization:"Bearer "+mcp}})).status,401,"MCP cannot manage domains");
 assert.equal((await fetch(base+"/api/domains")).status,401);
 const headers={Authorization:"Bearer "+web,"Content-Type":"application/json",Origin:config.publicUrl};
 assert.equal((await fetch(base+"/api/domains/challenges",{method:"POST",headers:{...headers,Origin:"https://attacker.example"},body:JSON.stringify({hostname:"fixture.example"})})).status,403);
 assert.equal((await fetch(base+"/api/domains/challenges",{method:"POST",headers,body:JSON.stringify({hostname:"fixture.example",userId:userB})})).status,400);
 const cRes=await fetch(base+"/api/domains/challenges",{method:"POST",headers,body:JSON.stringify({hostname:"fixture.example"})});assert.equal(cRes.status,201);const c=await cRes.json();assert.equal(store.records.get(c.id)?.userId,userA);
 const live=await connect(mcp);let result=await live.callTool({name:"audit_website",arguments:input});let report=reportSchema.parse((result.structuredContent as {report:unknown}).report);assert.equal(report.summary.unable,1);assert.equal(f.calls.length,0);
 f.files.set(c.path,{body:c.content});assert.equal((await fetch(base+"/api/domains/verify",{method:"POST",headers,body:JSON.stringify({challengeId:c.id})})).status,200);
 f.files.set("/page",{body:"<p>Approved</p>",headers:{"content-type":"text/html"}});
 result=await live.callTool({name:"audit_website",arguments:input});report=reportSchema.parse((result.structuredContent as {report:unknown}).report);assert.equal(report.summary.pass,1,JSON.stringify(report.results));assert.equal(report.rendering,"html");
 const other=await connect(await auth.token("mcp",{sub:userB}));result=await other.callTool({name:"audit_website",arguments:input});assert.equal(reportSchema.parse((result.structuredContent as {report:unknown}).report).summary.unable,1);
 const before=f.calls.length;
 assert.equal((await fetch(base+"/api/domains/"+c.domainId+"/revoke",{method:"POST",headers,body:"{}"})).status,200);
 result=await live.callTool({name:"audit_website",arguments:input});assert.equal(reportSchema.parse((result.structuredContent as {report:unknown}).report).summary.unable,1);assert.equal(f.calls.length,before);
 // Revocation after download but before report delivery returns no report/evidence.
 store.records.get(c.id)!.verified=true;let calls=0;store.onHosts=()=>{if(++calls===5)store.records.get(c.id)!.verified=false;};
 result=await live.callTool({name:"audit_website",arguments:input});assert.equal(result.isError,true);assert.equal(result.structuredContent,undefined);
 }finally{for(const c of clients)await c.close();app.closeAllConnections();await new Promise<void>(r=>app.close(()=>r()));await f.close();}
});

test("IP request budgets still reject excess traffic without trusting spoofed forwarding headers",async()=>{
 const app=createApp();await new Promise<void>(r=>app.listen(0,"127.0.0.1",r));const base="http://127.0.0.1:"+(app.address() as {port:number}).port;
 try{for(let i=0;i<90;i++)assert.equal((await fetch(base+"/unknown",{headers:{"X-Forwarded-For":"203.0.113."+i}})).status,404);assert.equal((await fetch(base+"/api/demo")).status,429);assert.equal((await fetch(base+"/health")).status,200);}finally{app.closeAllConnections();await new Promise<void>(r=>app.close(()=>r()));}
});

test("Proof endpoint bounds simultaneous outbound work and releases capacity after completion",async()=>{
 const auth=await authFixture(),domains=new DomainAuthorization(new MemoryStore());
 let started=0,release!:()=>void;
 const gate=new Promise<void>(r=>{release=r;});
 domains.verify=async()=>{started++;await gate;};
 const app=createApp({config,authenticate:auth.authenticate,domains});
 await new Promise<void>(r=>app.listen(0,"127.0.0.1",r));const url="http://127.0.0.1:"+(app.address() as {port:number}).port+"/api/domains/verify";
 const headers={Authorization:"Bearer "+await auth.token("web"),"Content-Type":"application/json"};
 const send=()=>fetch(url,{method:"POST",headers,body:JSON.stringify({challengeId:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"})});
 try{
 const first=send(),second=send();
 for(let i=0;i<100&&started<2;i++)await new Promise(r=>setTimeout(r,10));
 assert.equal(started,2);assert.equal((await send()).status,429);assert.equal(started,2);
 release();assert.equal((await first).status,200);assert.equal((await second).status,200);assert.equal((await send()).status,200);
 }finally{release();app.closeAllConnections();await new Promise<void>(r=>app.close(()=>r()));}
});
