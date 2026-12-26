import { test } from "node:test";
import assert from "node:assert/strict";
import { DomainAuthorization,canonicalHost,proofPath,SupabaseDomainStore } from "../src/domains.js";
import { MemoryStore,proofFixture } from "./domain-fixture.js";
import { principal,userA,userB,config } from "./auth-fixture.js";
import { Egress } from "../src/egress.js";

test("Domain normalization accepts exact IDNs and rejects URL, IP, wildcard and ambiguous forms",()=>{
 assert.equal(canonicalHost("WWW.Example.com"),"www.example.com");assert.equal(canonicalHost("bücher.example"),"xn--bcher-kva.example");
 for(const s of ["localhost","127.0.0.1","2130706433","0x7f000001","169.254.169.254","[::1]","https://example.com","example.com:443","example.com/","example.com.","*.example.com","a..example.com"," example.com","user@example.com","ex%61mple.com","a\\b.example","-a.example","a_1.example","a".repeat(64)+".example"])assert.throws(()=>canonicalHost(s),s);
});
test("HTTPS fixed-path proof is hashed, single-use, owner-bound and cannot be verified by an OAuth client",async()=>{
 const store=new MemoryStore(),f=await proofFixture(),domains=new DomainAuthorization(store,[],f.factory),u=principal();
 try{
 const c=await domains.challenge(u,"fixture.example");assert.ok(c.content.includes(c.id));assert.equal(c.content.includes(userA),false);assert.notEqual(store.records.get(c.id)?.hash,c.content);
 await assert.rejects(domains.verify(principal(userB),c.id));assert.equal(f.calls.length,0);
 await assert.rejects(domains.challenge(principal(userA,"mcp"),"fixture.example"));await assert.rejects(domains.verify(principal(userA,"mcp"),c.id));
 f.files.set(c.path,{body:c.content+"\r\n"});await domains.verify(u,c.id);
 assert.deepEqual(f.calls,["https://fixture.example"+proofPath(c.id)]);assert.equal(f.pins[0],"93.184.215.14");assert.deepEqual(await store.hosts(u),["fixture.example"]);
 await assert.rejects(domains.verify(u,c.id));assert.equal(f.calls.length,1);
 }finally{await f.close();}
});
test("Proof refuses redirects, HTML, compression, invalid UTF-8, large and incorrect content",async()=>{
 const store=new MemoryStore(),f=await proofFixture(),domains=new DomainAuthorization(store,[],f.factory),u=principal();
 try{
 for(const file of ([{body:"",status:302,headers:{location:"/elsewhere"}},{body:"",headers:{"content-type":"text/html"}},{body:"",headers:{"content-encoding":"gzip"}},{body:Buffer.from([255])},{body:"x".repeat(4097)},{body:"wrong"},{body:"",status:404}] as {body:string|Buffer;status?:number;headers?:Record<string,string>}[])){
   const c=await domains.challenge(u,"fixture.example");f.files.set(c.path,file);await assert.rejects(domains.verify(u,c.id));assert.deepEqual(await store.hosts(u),[]);
 }
 assert.equal(f.calls.length,7,"no redirect was followed");
 }finally{await f.close();}
});
test("Proof uses DNS-pinned public egress; mixed/private/rebinding answers never reach a socket",async()=>{
 const store=new MemoryStore(),f=await proofFixture(),u=principal();
 try{
 for(const address of ["127.0.0.1","10.0.0.1","169.254.169.254","::1","::ffff:127.0.0.1","fc00::1"]){
  const domains=new DomainAuthorization(store,[],(hosts,opts)=>f.factory(hosts,opts,async()=>[{address:"93.184.215.14",family:4},{address,family:address.includes(":")?6:4}]));
  const c=await domains.challenge(u,"fixture.example");await assert.rejects(domains.verify(u,c.id));
 }
 assert.equal(f.calls.length,0);
 let lookups=0;
 const domains=new DomainAuthorization(store,[],(hosts,opts)=>f.factory(hosts,opts,async()=>[{address:++lookups===1?"93.184.215.14":"127.0.0.1",family:4}]));
 const c=await domains.challenge(u,"fixture.example");f.files.set(c.path,{body:c.content});await domains.verify(u,c.id);assert.equal(lookups,1,"no second OS lookup at connection time");
 }finally{await f.close();}
});
test("Live audits enforce tenant ownership, exact hosts, operator ceiling and revocation before DNS/after DNS/after download/final evidence",async()=>{
 const store=new MemoryStore(),f=await proofFixture(),u=principal(userA,"mcp"),domains=new DomainAuthorization(store,[],f.factory);
 const id="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
 const authorize=()=>{store.records.set(id,{id,userId:userA,hostname:"fixture.example",hash:"",active:false,verified:true});store.hostReads=0;store.onHosts=undefined;};
 f.files.set("/page",{body:"<p>Approved</p>",headers:{"content-type":"text/html"}});
 try{
 authorize();let session=await domains.fetcher(principal(userB,"mcp"));await assert.rejects(session.fetchPage("https://fixture.example/page"));assert.equal(f.calls.length,0);
 session=await new DomainAuthorization(store,["other.example"],f.factory).fetcher(u);await assert.rejects(session.fetchPage("https://fixture.example/page"));
 session=await domains.fetcher(u);await assert.rejects(session.fetchPage("https://sub.fixture.example/page"));assert.equal(f.calls.length,0);
 authorize();session=await domains.fetcher(u);store.records.get(id)!.verified=false;await assert.rejects(session.fetchPage("https://fixture.example/page"));assert.equal(f.calls.length,0);
 authorize();const dnsRevoke=new DomainAuthorization(store,[],(hosts,opts)=>f.factory(hosts,opts,async()=>{store.records.get(id)!.verified=false;return [{address:"93.184.215.14",family:4}];}));session=await dnsRevoke.fetcher(u);await assert.rejects(session.fetchPage("https://fixture.example/page"));assert.equal(f.calls.length,0);
 authorize();session=await domains.fetcher(u);f.onRequest=()=>{store.records.get(id)!.verified=false;};await assert.rejects(session.fetchPage("https://fixture.example/page"));await assert.rejects(session.assertCurrent());
 f.onRequest=undefined;authorize();session=await domains.fetcher(u);assert.match((await session.fetchPage("https://fixture.example/page")).html,/Approved/);store.records.get(id)!.verified=false;await assert.rejects(session.assertCurrent());
 authorize();const expiring={...u};session=await domains.fetcher(expiring);store.onHosts=()=>{expiring.expiresAt=Date.now()-1;};await assert.rejects(session.fetchPage("https://fixture.example/page"));
 authorize();session=await domains.fetcher({...u,expiresAt:Date.now()-1});await assert.rejects(session.fetchPage("https://fixture.example/page"));await assert.rejects(session.assertCurrent());
 }finally{await f.close();}
});
test("Live redirects require the destination to remain verified before any destination socket",async()=>{
 const store=new MemoryStore(),f=await proofFixture(),u=principal(userA,"mcp"),domains=new DomainAuthorization(store,[],f.factory);
 store.records.set("one",{id:"one",userId:userA,hostname:"fixture.example",hash:"",active:false,verified:true});store.records.set("two",{id:"two",userId:userA,hostname:"assets.example",hash:"",active:false,verified:true});
 f.files.set("/redirect",{body:"",status:302,headers:{location:"https://assets.example/page"}});f.onRequest=()=>{store.records.get("two")!.verified=false;};
 try{const session=await domains.fetcher(u);await assert.rejects(session.fetchPage("https://fixture.example/redirect"));assert.equal(f.calls.length,1);assert.equal(f.calls[0],"https://fixture.example/redirect");}finally{await f.close();}
});
test("Database calls use direct-user RLS tokens for management and only server credentials for subject-bound audit RPCs",async()=>{
 const seen:{url:string;headers:Headers;body:any}[]=[];
 const store=new SupabaseDomainStore(config,(async(url,opts)=>{seen.push({url:String(url),headers:new Headers(opts?.headers),body:opts?.body?JSON.parse(String(opts.body)):undefined});return Response.json(String(url).includes("authorized_hosts")?["fixture.example"]:[]);}) as typeof fetch);
 const u=principal();u.token="user-jwt";await store.list(u);assert.equal(seen[0].headers.get("Authorization"),"Bearer user-jwt");assert.equal(seen[0].headers.get("apikey"),config.publishableKey);assert.ok(seen[0].url.includes("user_id=eq."+userA));
 await store.hosts({...u,kind:"mcp",token:"resource-bound-token"});assert.equal(seen[1].headers.get("apikey"),config.serviceKey);assert.equal(seen[1].headers.get("Authorization"),null);assert.deepEqual(seen[1].body,{p_user:userA});
 const down=new SupabaseDomainStore(config,(async()=>new Response("error",{status:500})) as typeof fetch);await assert.rejects(down.hosts(u));
 const huge=new SupabaseDomainStore(config,(async()=>new Response("x".repeat(32769))) as typeof fetch);await assert.rejects(huge.hosts(u));
});
test("Authorization and proof byte limits cannot outlive the egress deadline",async()=>{
 const e=new Egress(["fixture.example"],false,undefined,undefined,undefined,{guard:()=>new Promise(()=>{})});
 try{Object.defineProperty(e,"deadline",{value:Date.now()+30});await assert.rejects(e.get("https://fixture.example/"),/timed out/);}finally{e.close();}
 assert.throws(()=>new Egress([],false,undefined,undefined,undefined,{responseBytes:1_000_001}));
});
